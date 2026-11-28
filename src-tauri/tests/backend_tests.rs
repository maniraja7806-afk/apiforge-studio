use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use axum::body::Bytes;
use axum::extract::ws::{Message as AxumWsMsg, WebSocket, WebSocketUpgrade};
use axum::extract::Query;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, get};
use axum::{Json, Router};
use futures_util::{SinkExt, StreamExt};
use serde_json::json;
use tokio::net::TcpListener;

use apiforge_studio_lib::http::{build_digest_header, HttpEngine};
use apiforge_studio_lib::mock_server::{match_mock_path, MockServerManager};
use apiforge_studio_lib::models::{
    AuthConfig, FormDataItem, HttpExecutionRequest, KeyValueItem, MockRoute, RequestBodyConfig,
    RequestSettings, Variable,
};
use apiforge_studio_lib::scripting::{execute_sandboxed_script, ScriptInput};
use apiforge_studio_lib::security::{memory_vault, redact_text, SECRET_PLACEHOLDER};
use apiforge_studio_lib::storage::Database;

async fn spawn_test_http_server() -> (u16, tokio::task::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let app = Router::new()
        .route(
            "/echo",
            any(
                |method: axum::http::Method,
                 Query(q): Query<HashMap<String, String>>,
                 headers: HeaderMap,
                 body: Bytes| async move {
                    let hdr_map: HashMap<String, String> = headers
                        .iter()
                        .map(|(k, v)| (k.to_string(), v.to_str().unwrap_or("").to_string()))
                        .collect();
                    let body_str = String::from_utf8_lossy(&body).to_string();
                    Json(json!({
                        "method": method.as_str(),
                        "query": q,
                        "headers": hdr_map,
                        "body": body_str,
                    }))
                },
            ),
        )
        .route(
            "/redirect-start",
            get(|| async {
                Response::builder()
                    .status(StatusCode::FOUND)
                    .header("Location", "/echo?redirected=1")
                    .body(axum::body::Body::empty())
                    .unwrap()
            }),
        )
        .route(
            "/auth/basic",
            get(|headers: HeaderMap| async move {
                let auth = headers
                    .get("authorization")
                    .and_then(|v| v.to_str().ok())
                    .unwrap_or("");
                if auth == "Basic dXNlcjpzZWNyZXQ=" {
                    (StatusCode::OK, Json(json!({"authenticated": true}))).into_response()
                } else {
                    (StatusCode::UNAUTHORIZED, Json(json!({"authenticated": false}))).into_response()
                }
            }),
        )
        .route(
            "/auth/digest",
            get(|headers: HeaderMap| async move {
                let auth = headers
                    .get("authorization")
                    .and_then(|v| v.to_str().ok())
                    .unwrap_or("");
                if auth.starts_with("Digest ") && auth.contains("username=\"alice\"") {
                    (StatusCode::OK, Json(json!({"digest": "ok"}))).into_response()
                } else {
                    Response::builder()
                        .status(StatusCode::UNAUTHORIZED)
                        .header(
                            "WWW-Authenticate",
                            "Digest realm=\"apiforge\", qop=\"auth\", nonce=\"abc123\", opaque=\"xyz\"",
                        )
                        .body(axum::body::Body::empty())
                        .unwrap()
                }
            }),
        )
        .route(
            "/upload",
            axum::routing::post(|headers: HeaderMap, body: Bytes| async move {
                let ct = headers
                    .get("content-type")
                    .and_then(|v| v.to_str().ok())
                    .unwrap_or("")
                    .to_string();
                let text = String::from_utf8_lossy(&body).to_string();
                Json(json!({
                    "contentType": ct,
                    "hasFilename": text.contains("hello.txt"),
                    "hasContent": text.contains("multipart-body-test"),
                }))
            }),
        )
        .route(
            "/ws",
            get(|ws: WebSocketUpgrade| async move {
                ws.on_upgrade(|mut socket: WebSocket| async move {
                    while let Some(Ok(msg)) = socket.next().await {
                        if let AxumWsMsg::Text(t) = msg {
                            let _ = socket.send(AxumWsMsg::Text(format!("echo:{}", t))).await;
                        }
                    }
                })
            }),
        );

    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    (port, handle)
}

fn base_req(method: &str, url: String) -> HttpExecutionRequest {
    HttpExecutionRequest {
        request_id: uuid::Uuid::new_v4().to_string(),
        method: method.to_string(),
        url,
        params: vec![],
        headers: vec![],
        cookies: vec![],
        body: RequestBodyConfig::default(),
        auth: AuthConfig::default(),
        settings: RequestSettings::default(),
    }
}

#[tokio::test]
async fn test_http_methods_params_headers_and_json_body() {
    let (port, handle) = spawn_test_http_server().await;
    let engine = HttpEngine::default();

    // GET with query params and headers
    let mut get_req = base_req("GET", format!("http://127.0.0.1:{}/echo", port));
    get_req.params.push(KeyValueItem {
        id: "1".into(),
        key: "filter".into(),
        value: "active".into(),
        description: "".into(),
        enabled: true,
        is_secret: false,
    });
    get_req.params.push(KeyValueItem {
        id: "2".into(),
        key: "ignored".into(),
        value: "no".into(),
        description: "".into(),
        enabled: false,
        is_secret: false,
    });
    get_req.headers.push(KeyValueItem {
        id: "3".into(),
        key: "X-Custom-Header".into(),
        value: "forge-42".into(),
        description: "".into(),
        enabled: true,
        is_secret: false,
    });
    let resp = engine.execute(get_req).await;
    assert_eq!(resp.status, 200);
    let parsed: serde_json::Value = serde_json::from_str(&resp.body_text).unwrap();
    assert_eq!(parsed["method"], "GET");
    assert_eq!(parsed["query"]["filter"], "active");
    assert!(parsed["query"].get("ignored").is_none());
    assert_eq!(parsed["headers"]["x-custom-header"], "forge-42");

    // POST, PUT, PATCH, DELETE
    for m in ["POST", "PUT", "PATCH", "DELETE"] {
        let mut r = base_req(m, format!("http://127.0.0.1:{}/echo", port));
        r.body = RequestBodyConfig {
            mode: "json".into(),
            raw: r#"{"item":"widget"}"#.into(),
            ..Default::default()
        };
        let res = engine.execute(r).await;
        assert_eq!(res.status, 200);
        let j: serde_json::Value = serde_json::from_str(&res.body_text).unwrap();
        assert_eq!(j["method"], m);
        assert_eq!(j["body"], r#"{"item":"widget"}"#);
    }

    handle.abort();
}

#[tokio::test]
async fn test_multipart_upload_and_redirect_tracking() {
    let (port, handle) = spawn_test_http_server().await;
    let engine = HttpEngine::default();

    let tmp_dir = std::env::temp_dir();
    let tmp_file = tmp_dir.join("hello.txt");
    std::fs::write(&tmp_file, "multipart-body-test").unwrap();

    let mut upload_req = base_req("POST", format!("http://127.0.0.1:{}/upload", port));
    upload_req.body = RequestBodyConfig {
        mode: "formdata".into(),
        form_data: vec![FormDataItem {
            id: "f1".into(),
            key: "file".into(),
            value: "".into(),
            field_type: "file".into(),
            file_path: tmp_file.to_string_lossy().to_string(),
            enabled: true,
        }],
        ..Default::default()
    };
    let res = engine.execute(upload_req).await;
    assert_eq!(res.status, 200);
    let j: serde_json::Value = serde_json::from_str(&res.body_text).unwrap();
    assert_eq!(j["hasFilename"], true);
    assert_eq!(j["hasContent"], true);

    let _ = std::fs::remove_file(&tmp_file);

    // Redirect tracking
    let redir_req = base_req("GET", format!("http://127.0.0.1:{}/redirect-start", port));
    let redir_res = engine.execute(redir_req).await;
    assert_eq!(redir_res.status, 200);
    assert_eq!(redir_res.redirects.len(), 1);
    assert_eq!(redir_res.redirects[0].status, 302);

    handle.abort();
}

#[tokio::test]
async fn test_basic_and_digest_authentication() {
    let (port, handle) = spawn_test_http_server().await;
    let engine = HttpEngine::default();

    let mut basic_req = base_req("GET", format!("http://127.0.0.1:{}/auth/basic", port));
    basic_req.auth = AuthConfig {
        auth_type: "basic".into(),
        username: "user".into(),
        password: "secret".into(),
        ..Default::default()
    };
    let basic_res = engine.execute(basic_req).await;
    assert_eq!(basic_res.status, 200);

    let mut digest_req = base_req("GET", format!("http://127.0.0.1:{}/auth/digest", port));
    digest_req.auth = AuthConfig {
        auth_type: "digest".into(),
        username: "alice".into(),
        password: "wonderland".into(),
        ..Default::default()
    };
    let digest_res = engine.execute(digest_req).await;
    assert_eq!(digest_res.status, 200);

    // Direct helper check
    let hdr = build_digest_header(
        "Digest realm=\"apiforge\", qop=\"auth\", nonce=\"abc123\"",
        "GET",
        "/auth/digest",
        None,
        "alice",
        "wonderland",
    );
    assert!(hdr.unwrap().contains("response=\""));

    handle.abort();
}

#[test]
fn test_sqlite_migrations_persistence_and_secret_vault() {
    let vault = memory_vault();
    let db = Database::open_in_memory(vault.clone()).unwrap();
    let bundle = db.load_bundle().unwrap();
    assert!(!bundle.workspaces.is_empty());
    assert!(!bundle.collections.is_empty());
    assert!(bundle.collections[0].is_sample);

    let ws_id = bundle.workspaces[0].id.clone();
    let secret_var = Variable {
        id: "var-sec-1".into(),
        workspace_id: ws_id.clone(),
        scope: "environment".into(),
        scope_id: bundle.environments[0].id.clone(),
        key: "apiToken".into(),
        value: "super-secret-token-value".into(),
        is_secret: true,
        enabled: true,
        description: "Test secret".into(),
        created_at: "2026-01-01T00:00:00Z".into(),
        updated_at: "2026-01-01T00:00:00Z".into(),
    };
    db.upsert_variable(&secret_var).unwrap();

    // Reload bundle: secret value comes from vault, while SQLite stores only placeholder
    let reloaded = db.load_bundle().unwrap();
    let found = reloaded
        .variables
        .iter()
        .find(|v| v.id == "var-sec-1")
        .unwrap();
    assert_eq!(found.value, "super-secret-token-value");
    assert_ne!(SECRET_PLACEHOLDER, found.value);

    let scrubbed = redact_text(
        "Authorization: Bearer super-secret-token-value",
        &["super-secret-token-value".to_string()],
    );
    assert!(!scrubbed.contains("super-secret-token-value"));
}

#[test]
fn test_script_sandbox_assertions_mutation_and_security() {
    let req = base_req("GET", "http://127.0.0.1:4010/api/users".into());
    let pre_res = execute_sandboxed_script(ScriptInput {
        script: r#"
            console.log("Setting header");
            pm.environment.set("dynamicId", "99");
            pm.request.headers.upsert({ key: "X-Trace", value: "trace-123" });
        "#
        .into(),
        phase: "pre_request".into(),
        env_vars: HashMap::new(),
        global_vars: HashMap::new(),
        collection_vars: HashMap::new(),
        local_vars: HashMap::new(),
        request: req.clone(),
        response: None,
    });
    assert!(pre_res.ok);
    assert_eq!(
        pre_res.updated_env_vars.get("dynamicId").cloned().flatten(),
        Some("99".to_string())
    );
    assert_eq!(
        pre_res
            .modified_request
            .as_ref()
            .unwrap()
            .add_headers
            .get("X-Trace"),
        Some(&"trace-123".to_string())
    );

    // Loop limit protection against infinite loops
    let inf_res = execute_sandboxed_script(ScriptInput {
        script: "while(true) {}".into(),
        phase: "test".into(),
        env_vars: HashMap::new(),
        global_vars: HashMap::new(),
        collection_vars: HashMap::new(),
        local_vars: HashMap::new(),
        request: req.clone(),
        response: None,
    });
    assert!(!inf_res.ok);
    assert!(inf_res.error.is_some());

    // No filesystem / process access
    let fs_res = execute_sandboxed_script(ScriptInput {
        script: "const fs = require('fs');".into(),
        phase: "test".into(),
        env_vars: HashMap::new(),
        global_vars: HashMap::new(),
        collection_vars: HashMap::new(),
        local_vars: HashMap::new(),
        request: req,
        response: None,
    });
    assert!(!fs_res.ok);
}

#[tokio::test]
async fn test_mock_server_routing_and_incoming_logs() {
    let mgr = Arc::new(MockServerManager::default());
    let routes = vec![MockRoute {
        id: "r1".into(),
        server_id: "srv1".into(),
        method: "GET".into(),
        path: "/users/:id".into(),
        status_code: 200,
        headers: vec![KeyValueItem {
            id: "h1".into(),
            key: "X-Mock".into(),
            value: "true".into(),
            description: "".into(),
            enabled: true,
            is_secret: false,
        }],
        body: r#"{"ok":true}"#.into(),
        content_type: "application/json".into(),
        delay_ms: 0,
        enabled: true,
        sort_order: 0,
    }];
    assert!(match_mock_path("/users/:id", "/users/42"));
    assert!(!match_mock_path("/users/:id", "/posts/42"));

    let port = mgr
        .start_server(None, "srv1".into(), 0, routes)
        .await
        .unwrap();
    assert!(mgr.is_running("srv1"));

    let engine = HttpEngine::default();
    let res = engine
        .execute(base_req(
            "GET",
            format!("http://127.0.0.1:{}/users/42", port),
        ))
        .await;
    assert_eq!(res.status, 200);
    assert_eq!(res.body_text, r#"{"ok":true}"#);

    let logs = mgr.get_logs("srv1");
    assert_eq!(logs.len(), 1);
    assert_eq!(logs[0].path, "/users/42");

    assert!(mgr.stop_server("srv1"));
    assert!(!mgr.is_running("srv1"));
}

#[tokio::test]
async fn test_websocket_roundtrip() {
    let (port, handle) = spawn_test_http_server().await;
    let url = format!("ws://127.0.0.1:{}/ws", port);
    let (mut ws_stream, _) = tokio_tungstenite::connect_async(&url).await.unwrap();
    ws_stream
        .send(tokio_tungstenite::tungstenite::Message::Text("ping".into()))
        .await
        .unwrap();
    let reply = ws_stream.next().await.unwrap().unwrap();
    assert_eq!(reply.to_text().unwrap(), "echo:ping");
    let _ = ws_stream.close(None).await;
    handle.abort();
    let _ = Mutex::new(()); // keep import used cleanly if needed
}
