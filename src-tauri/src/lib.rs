pub mod commands;
pub mod http;
pub mod mock_server;
pub mod models;
pub mod scripting;
pub mod security;
pub mod storage;
pub mod websocket;

use tauri::Manager;

use crate::commands::AppState;
use crate::http::streaming::StreamManager;
use crate::http::HttpEngine;
use crate::mock_server::MockServerManager;
use crate::security::default_vault;
use crate::storage::Database;
use crate::websocket::WebSocketManager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Failed to resolve app data dir: {}", e))?;
            let db_path = app_data.join("apiforge.sqlite");
            let db = Database::open_file(db_path, default_vault())
                .map_err(|e| format!("Failed to initialize SQLite database: {}", e))?;

            app.manage(AppState {
                db,
                http: HttpEngine::default(),
                ws: WebSocketManager::default(),
                streams: StreamManager::default(),
                mock: MockServerManager::default(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::load_workspace_bundle,
            commands::upsert_workspace,
            commands::delete_workspace,
            commands::upsert_collection,
            commands::delete_collection,
            commands::upsert_folder,
            commands::delete_folder,
            commands::upsert_request,
            commands::delete_request,
            commands::upsert_environment,
            commands::delete_environment,
            commands::upsert_variable,
            commands::delete_variable,
            commands::insert_history,
            commands::delete_history_entry,
            commands::clear_history,
            commands::insert_test_run,
            commands::upsert_mock_server,
            commands::delete_mock_server,
            commands::upsert_mock_route,
            commands::delete_mock_route,
            commands::start_mock_server,
            commands::stop_mock_server,
            commands::get_mock_logs,
            commands::clear_mock_logs,
            commands::upsert_documentation_group,
            commands::delete_documentation_group,
            commands::save_app_state,
            commands::save_app_settings,
            commands::execute_http_request,
            commands::cancel_http_request,
            commands::execute_script,
            commands::oauth_client_credentials,
            commands::oauth_pkce_authorize,
            commands::oauth_refresh_token,
            commands::ws_connect,
            commands::ws_send,
            commands::ws_disconnect,
            commands::start_stream,
            commands::stop_stream,
            commands::list_backups,
            commands::create_backup,
            commands::restore_backup,
            commands::read_text_file,
            commands::write_text_file,
            commands::write_binary_base64_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running APIForge Studio");
}
