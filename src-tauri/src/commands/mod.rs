use std::fs;
use std::path::Path;

use tauri::{AppHandle, State};

use crate::http::oauth::{
    fetch_client_credentials_token, refresh_oauth_token, start_pkce_flow, OAuthTokenResult,
};
use crate::http::streaming::StreamManager;
use crate::http::HttpEngine;
use crate::mock_server::{MockIncomingLog, MockServerManager};
use crate::models::{
    Collection, DocumentationGroup, Environment, Folder, HistoryEntry, HttpExecutionRequest,
    HttpExecutionResponse, KeyValueItem, MockRoute, MockServerConfig, SavedRequest, TestRunRecord,
    Variable, Workspace, WorkspaceBundle,
};
use crate::scripting::{execute_sandboxed_script, ScriptExecutionResult, ScriptInput};
use crate::storage::Database;
use crate::websocket::WebSocketManager;

pub struct AppState {
    pub db: Database,
    pub http: HttpEngine,
    pub ws: WebSocketManager,
    pub streams: StreamManager,
    pub mock: MockServerManager,
}

#[tauri::command]
pub fn load_workspace_bundle(state: State<'_, AppState>) -> Result<WorkspaceBundle, String> {
    let mut bundle = state.db.load_bundle()?;
    for srv in &mut bundle.mock_servers {
        srv.is_running = state.mock.is_running(&srv.id);
    }
    Ok(bundle)
}

#[tauri::command]
pub fn upsert_workspace(state: State<'_, AppState>, workspace: Workspace) -> Result<(), String> {
    state.db.upsert_workspace(&workspace)
}

#[tauri::command]
pub fn delete_workspace(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_workspace(&id)
}

#[tauri::command]
pub fn upsert_collection(state: State<'_, AppState>, collection: Collection) -> Result<(), String> {
    state.db.upsert_collection(&collection)
}

#[tauri::command]
pub fn delete_collection(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_collection(&id)
}

#[tauri::command]
pub fn upsert_folder(state: State<'_, AppState>, folder: Folder) -> Result<(), String> {
    state.db.upsert_folder(&folder)
}

#[tauri::command]
pub fn delete_folder(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_folder(&id)
}

#[tauri::command]
pub fn upsert_request(state: State<'_, AppState>, request: SavedRequest) -> Result<(), String> {
    state.db.upsert_request(&request)
}

#[tauri::command]
pub fn delete_request(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_request(&id)
}

#[tauri::command]
pub fn upsert_environment(
    state: State<'_, AppState>,
    environment: Environment,
) -> Result<(), String> {
    state.db.upsert_environment(&environment)
}

#[tauri::command]
pub fn delete_environment(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_environment(&id)
}

#[tauri::command]
pub fn upsert_variable(state: State<'_, AppState>, variable: Variable) -> Result<(), String> {
    state.db.upsert_variable(&variable)
}

#[tauri::command]
pub fn delete_variable(
    state: State<'_, AppState>,
    workspace_id: String,
    id: String,
) -> Result<(), String> {
    state.db.delete_variable(&workspace_id, &id)
}

#[tauri::command]
pub fn insert_history(
    state: State<'_, AppState>,
    entry: HistoryEntry,
    max_entries: i64,
) -> Result<(), String> {
    state.db.insert_history(&entry, max_entries)
}

#[tauri::command]
pub fn delete_history_entry(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_history_entry(&id)
}

#[tauri::command]
pub fn clear_history(state: State<'_, AppState>, workspace_id: String) -> Result<(), String> {
    state.db.clear_history(&workspace_id)
}

#[tauri::command]
pub fn insert_test_run(state: State<'_, AppState>, run: TestRunRecord) -> Result<(), String> {
    state.db.insert_test_run(&run)
}

#[tauri::command]
pub fn upsert_mock_server(
    state: State<'_, AppState>,
    server: MockServerConfig,
) -> Result<(), String> {
    state.db.upsert_mock_server(&server)
}

#[tauri::command]
pub fn delete_mock_server(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.mock.stop_server(&id);
    state.db.delete_mock_server(&id)
}

#[tauri::command]
pub async fn upsert_mock_route(
    state: State<'_, AppState>,
    route: MockRoute,
) -> Result<(), String> {
    state.db.upsert_mock_route(&route)?;
    let bundle = state.db.load_bundle()?;
    let server_routes: Vec<MockRoute> = bundle
        .mock_routes
        .into_iter()
        .filter(|r| r.server_id == route.server_id)
        .collect();
    state
        .mock
        .update_routes(&route.server_id, server_routes)
        .await
}

#[tauri::command]
pub async fn delete_mock_route(
    state: State<'_, AppState>,
    server_id: String,
    id: String,
) -> Result<(), String> {
    state.db.delete_mock_route(&id)?;
    let bundle = state.db.load_bundle()?;
    let server_routes: Vec<MockRoute> = bundle
        .mock_routes
        .into_iter()
        .filter(|r| r.server_id == server_id)
        .collect();
    state.mock.update_routes(&server_id, server_routes).await
}

#[tauri::command]
pub async fn start_mock_server(
    app: AppHandle,
    state: State<'_, AppState>,
    server_id: String,
) -> Result<u16, String> {
    let bundle = state.db.load_bundle()?;
    let mut srv = bundle
        .mock_servers
        .into_iter()
        .find(|s| s.id == server_id)
        .ok_or_else(|| "Mock server not found".to_string())?;
    let routes: Vec<MockRoute> = bundle
        .mock_routes
        .into_iter()
        .filter(|r| r.server_id == server_id)
        .collect();
    let port = state
        .mock
        .start_server(Some(app), server_id.clone(), srv.port, routes)
        .await?;
    srv.port = port;
    srv.is_running = true;
    state.db.upsert_mock_server(&srv)?;
    Ok(port)
}

#[tauri::command]
pub fn stop_mock_server(state: State<'_, AppState>, server_id: String) -> Result<(), String> {
    state.mock.stop_server(&server_id);
    let bundle = state.db.load_bundle()?;
    if let Some(mut srv) = bundle.mock_servers.into_iter().find(|s| s.id == server_id) {
        srv.is_running = false;
        state.db.upsert_mock_server(&srv)?;
    }
    Ok(())
}

#[tauri::command]
pub fn get_mock_logs(
    state: State<'_, AppState>,
    server_id: String,
) -> Result<Vec<MockIncomingLog>, String> {
    Ok(state.mock.get_logs(&server_id))
}

#[tauri::command]
pub fn clear_mock_logs(state: State<'_, AppState>, server_id: String) -> Result<(), String> {
    state.mock.clear_logs(&server_id);
    Ok(())
}

#[tauri::command]
pub fn upsert_documentation_group(
    state: State<'_, AppState>,
    group: DocumentationGroup,
) -> Result<(), String> {
    state.db.upsert_documentation_group(&group)
}

#[tauri::command]
pub fn delete_documentation_group(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_documentation_group(&id)
}

#[tauri::command]
pub fn save_app_state(
    state: State<'_, AppState>,
    key: String,
    value: serde_json::Value,
) -> Result<(), String> {
    state.db.save_app_state(&key, value)
}

#[tauri::command]
pub fn save_app_settings(
    state: State<'_, AppState>,
    settings: serde_json::Value,
) -> Result<(), String> {
    if let Some(max_c) = settings.get("maxConcurrentRequests").and_then(|v| v.as_u64()) {
        let _ = state.http.set_max_concurrent(max_c as usize);
    }
    state.db.save_app_settings(settings)
}

#[tauri::command]
pub async fn execute_http_request(
    state: State<'_, AppState>,
    request: HttpExecutionRequest,
) -> Result<HttpExecutionResponse, String> {
    Ok(state.http.execute(request).await)
}

#[tauri::command]
pub fn cancel_http_request(state: State<'_, AppState>, request_id: String) -> Result<bool, String> {
    Ok(state.http.cancel_request(&request_id))
}

#[tauri::command]
pub fn execute_script(input: ScriptInput) -> Result<ScriptExecutionResult, String> {
    Ok(execute_sandboxed_script(input))
}

#[tauri::command]
pub async fn oauth_client_credentials(
    token_url: String,
    client_id: String,
    client_secret: String,
    scope: String,
    verify_ssl: bool,
) -> Result<OAuthTokenResult, String> {
    fetch_client_credentials_token(&token_url, &client_id, &client_secret, &scope, verify_ssl).await
}

#[tauri::command]
pub async fn oauth_pkce_authorize(
    auth_url: String,
    token_url: String,
    client_id: String,
    client_secret: String,
    scope: String,
    verify_ssl: bool,
) -> Result<OAuthTokenResult, String> {
    start_pkce_flow(
        &auth_url,
        &token_url,
        &client_id,
        &client_secret,
        &scope,
        verify_ssl,
    )
    .await
}

#[tauri::command]
pub async fn oauth_refresh_token(
    token_url: String,
    client_id: String,
    client_secret: String,
    refresh_token: String,
    verify_ssl: bool,
) -> Result<OAuthTokenResult, String> {
    refresh_oauth_token(
        &token_url,
        &client_id,
        &client_secret,
        &refresh_token,
        verify_ssl,
    )
    .await
}

#[tauri::command]
pub async fn ws_connect(
    app: AppHandle,
    state: State<'_, AppState>,
    connection_id: String,
    url: String,
    headers: Vec<KeyValueItem>,
) -> Result<(), String> {
    state.ws.connect(app, connection_id, url, headers).await
}

#[tauri::command]
pub fn ws_send(
    state: State<'_, AppState>,
    connection_id: String,
    message: String,
) -> Result<(), String> {
    state.ws.send(&connection_id, message)
}

#[tauri::command]
pub fn ws_disconnect(state: State<'_, AppState>, connection_id: String) -> Result<bool, String> {
    Ok(state.ws.disconnect(&connection_id))
}

#[tauri::command]
pub fn start_stream(
    app: AppHandle,
    state: State<'_, AppState>,
    stream_id: String,
    url: String,
    method: String,
    headers: Vec<KeyValueItem>,
    body: Option<String>,
    mode: String,
    verify_ssl: bool,
) -> Result<(), String> {
    state
        .streams
        .start_stream(app, stream_id, url, method, headers, body, mode, verify_ssl)
}

#[tauri::command]
pub fn stop_stream(state: State<'_, AppState>, stream_id: String) -> Result<bool, String> {
    Ok(state.streams.stop_stream(&stream_id))
}

#[tauri::command]
pub fn list_backups(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    state.db.list_backups()
}

#[tauri::command]
pub fn create_backup(state: State<'_, AppState>) -> Result<String, String> {
    state.db.create_manual_backup()
}

#[tauri::command]
pub fn restore_backup(state: State<'_, AppState>, backup_file: String) -> Result<(), String> {
    state.db.restore_backup(&backup_file)
}

#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err(format!("File does not exist: {}", path));
    }
    let meta = fs::metadata(p).map_err(|e| e.to_string())?;
    if meta.len() > 50 * 1024 * 1024 {
        return Err("File exceeds 50 MB safety limit".to_string());
    }
    fs::read_to_string(p).map_err(|e| format!("Failed to read file: {}", e))
}

#[tauri::command]
pub fn write_text_file(path: String, content: String) -> Result<(), String> {
    let p = Path::new(&path);
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(p, content).map_err(|e| format!("Failed to write file: {}", e))
}

#[tauri::command]
pub fn write_binary_base64_file(path: String, base64_data: String) -> Result<(), String> {
    use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
    let bytes = B64
        .decode(base64_data.trim())
        .map_err(|e| format!("Invalid base64 payload: {}", e))?;
    let p = Path::new(&path);
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(p, bytes).map_err(|e| format!("Failed to write binary file: {}", e))
}
