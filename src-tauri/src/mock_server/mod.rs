use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use axum::body::Bytes;
use axum::extract::State;
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use axum::Router;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::net::TcpListener;
use tokio::sync::{oneshot, RwLock};
use tower_http::cors::CorsLayer;

use crate::models::MockRoute;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MockIncomingLog {
    pub id: String,
    pub server_id: String,
    pub method: String,
    pub path: String,
    pub query: String,
    pub headers: HashMap<String, String>,
    pub body: String,
    pub matched_route_id: Option<String>,
    pub status_code: u16,
    pub timestamp: String,
}

struct RunningServer {
    shutdown_tx: oneshot::Sender<()>,
    routes: Arc<RwLock<Vec<MockRoute>>>,
}

#[derive(Clone)]
struct MockAppState {
    server_id: String,
    routes: Arc<RwLock<Vec<MockRoute>>>,
    logs: Arc<Mutex<Vec<MockIncomingLog>>>,
    app: Option<AppHandle>,
}

pub struct MockServerManager {
    servers: Mutex<HashMap<String, RunningServer>>,
    logs: Arc<Mutex<Vec<MockIncomingLog>>>,
}

impl Default for MockServerManager {
    fn default() -> Self {
        Self {
            servers: Mutex::new(HashMap::new()),
            logs: Arc::new(Mutex::new(Vec::new())),
        }
    }
}

impl MockServerManager {
    pub async fn start_server(
        &self,
        app: Option<AppHandle>,
        server_id: String,
        port: u16,
        routes: Vec<MockRoute>,
    ) -> Result<u16, String> {
        self.stop_server(&server_id);

        let listener = TcpListener::bind(("127.0.0.1", port))
            .await
            .map_err(|e| format!("Failed to bind mock server port {}: {}", port, e))?;
        let bound_port = listener.local_addr().map_err(|e| e.to_string())?.port();

        let shared_routes = Arc::new(RwLock::new(routes));
        let state = MockAppState {
            server_id: server_id.clone(),
            routes: Arc::clone(&shared_routes),
            logs: Arc::clone(&self.logs),
            app,
        };

        let router = Router::new()
            .fallback(handle_mock_request)
            .layer(CorsLayer::permissive())
            .with_state(state);

        let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();

        tokio::spawn(async move {
            let server = axum::serve(listener, router).with_graceful_shutdown(async move {
                let _ = shutdown_rx.await;
            });
            let _ = server.await;
        });

        let mut map = self.servers.lock().map_err(|e| e.to_string())?;
        map.insert(
            server_id,
            RunningServer {
                shutdown_tx,
                routes: shared_routes,
            },
        );
        Ok(bound_port)
    }

    pub async fn update_routes(&self, server_id: &str, routes: Vec<MockRoute>) -> Result<(), String> {
        let routes_arc = {
            let map = self.servers.lock().map_err(|e| e.to_string())?;
            map.get(server_id).map(|s| Arc::clone(&s.routes))
        };
        if let Some(arc) = routes_arc {
            let mut guard = arc.write().await;
            *guard = routes;
        }
        Ok(())
    }

    pub fn stop_server(&self, server_id: &str) -> bool {
        if let Ok(mut map) = self.servers.lock() {
            if let Some(srv) = map.remove(server_id) {
                let _ = srv.shutdown_tx.send(());
                return true;
            }
        }
        false
    }

    pub fn is_running(&self, server_id: &str) -> bool {
        self.servers
            .lock()
            .map(|m| m.contains_key(server_id))
            .unwrap_or(false)
    }

    pub fn get_logs(&self, server_id: &str) -> Vec<MockIncomingLog> {
        self.logs
            .lock()
            .map(|list| {
                list.iter()
                    .filter(|l| l.server_id == server_id)
                    .cloned()
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn clear_logs(&self, server_id: &str) {
        if let Ok(mut list) = self.logs.lock() {
            list.retain(|l| l.server_id != server_id);
        }
    }
}

async fn handle_mock_request(
    State(state): State<MockAppState>,
    method: Method,
    uri: Uri,
    req_headers: HeaderMap,
    body: Bytes,
) -> Response {
    let path = uri.path().to_string();
    let query = uri.query().unwrap_or("").to_string();
    let method_str = method.as_str().to_ascii_uppercase();

    let routes = state.routes.read().await.clone();
    let matched = routes.into_iter().find(|r| {
        r.enabled
            && (r.method.eq_ignore_ascii_case(&method_str) || r.method == "*")
            && match_mock_path(&r.path, &path)
    });

    let mut header_map_log = HashMap::new();
    for (k, v) in req_headers.iter() {
        header_map_log.insert(k.to_string(), v.to_str().unwrap_or("").to_string());
    }
    let body_str = String::from_utf8_lossy(&body).to_string();

    if let Some(route) = matched {
        if route.delay_ms > 0 {
            tokio::time::sleep(std::time::Duration::from_millis(route.delay_ms)).await;
        }
        let status = StatusCode::from_u16(route.status_code).unwrap_or(StatusCode::OK);

        let log_entry = MockIncomingLog {
            id: uuid::Uuid::new_v4().to_string(),
            server_id: state.server_id.clone(),
            method: method_str,
            path,
            query,
            headers: header_map_log,
            body: body_str,
            matched_route_id: Some(route.id.clone()),
            status_code: status.as_u16(),
            timestamp: Utc::now().to_rfc3339(),
        };
        record_log(&state, log_entry);

        let mut resp_headers = HeaderMap::new();
        if let Ok(hv) = HeaderValue::from_str(&route.content_type) {
            resp_headers.insert(axum::http::header::CONTENT_TYPE, hv);
        }
        for h in route.headers {
            if h.enabled && !h.key.trim().is_empty() {
                if let (Ok(hn), Ok(hv)) = (
                    HeaderName::from_bytes(h.key.trim().as_bytes()),
                    HeaderValue::from_str(&h.value),
                ) {
                    resp_headers.insert(hn, hv);
                }
            }
        }
        (status, resp_headers, route.body).into_response()
    } else {
        let log_entry = MockIncomingLog {
            id: uuid::Uuid::new_v4().to_string(),
            server_id: state.server_id.clone(),
            method: method_str.clone(),
            path: path.clone(),
            query,
            headers: header_map_log,
            body: body_str,
            matched_route_id: None,
            status_code: 404,
            timestamp: Utc::now().to_rfc3339(),
        };
        record_log(&state, log_entry);

        let err_json = serde_json::json!({
            "error": "No matching mock route configured",
            "method": method_str,
            "path": path
        })
        .to_string();
        (
            StatusCode::NOT_FOUND,
            [(axum::http::header::CONTENT_TYPE, "application/json")],
            err_json,
        )
            .into_response()
    }
}

fn record_log(state: &MockAppState, entry: MockIncomingLog) {
    if let Ok(mut list) = state.logs.lock() {
        list.insert(0, entry.clone());
        if list.len() > 200 {
            list.truncate(200);
        }
    }
    if let Some(ref app) = state.app {
        let _ = app.emit("mock:request", entry);
    }
}

pub fn match_mock_path(pattern: &str, actual: &str) -> bool {
    let p_norm = pattern.trim_matches('/');
    let a_norm = actual.trim_matches('/');
    if p_norm == a_norm {
        return true;
    }
    let p_segs: Vec<&str> = if p_norm.is_empty() { vec![] } else { p_norm.split('/').collect() };
    let a_segs: Vec<&str> = if a_norm.is_empty() { vec![] } else { a_norm.split('/').collect() };
    if p_segs.len() != a_segs.len() {
        return false;
    }
    p_segs
        .iter()
        .zip(a_segs.iter())
        .all(|(p, a)| p.starts_with(':') || *p == "*" || p == a)
}
