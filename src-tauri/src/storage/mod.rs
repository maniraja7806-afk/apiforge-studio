pub mod seed;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::models::{
    AuthConfig, Collection, DocumentationGroup, Environment, Folder, HistoryEntry, KeyValueItem,
    MockRoute, MockServerConfig, RequestBodyConfig, RequestSettings, SavedRequest, TestRunRecord,
    Variable, Workspace, WorkspaceBundle,
};
use crate::security::{variable_secret_key, SharedVault, SECRET_PLACEHOLDER};

const MIGRATION_001: &str = include_str!("../../migrations/001_initial.sql");

struct Migration {
    version: i64,
    name: &'static str,
    sql: &'static str,
}

const MIGRATIONS: &[Migration] = &[Migration {
    version: 1,
    name: "001_initial",
    sql: MIGRATION_001,
}];

pub struct Database {
    conn: Mutex<Connection>,
    db_path: Option<PathBuf>,
    backup_dir: Option<PathBuf>,
    vault: SharedVault,
}

impl Database {
    pub fn open_file(db_path: PathBuf, vault: SharedVault) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let backup_dir = db_path.parent().map(|p| p.join("backups"));
        if let Some(ref bdir) = backup_dir {
            fs::create_dir_all(bdir).map_err(|e| e.to_string())?;
        }
        let conn = Connection::open(&db_path).map_err(|e| e.to_string())?;
        let db = Self {
            conn: Mutex::new(conn),
            db_path: Some(db_path),
            backup_dir,
            vault,
        };
        db.run_migrations()?;
        db.ensure_default_workspace()?;
        db.create_startup_backup()?;
        Ok(db)
    }

    pub fn open_in_memory(vault: SharedVault) -> Result<Self, String> {
        let conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
        let db = Self {
            conn: Mutex::new(conn),
            db_path: None,
            backup_dir: None,
            vault,
        };
        db.run_migrations()?;
        db.ensure_default_workspace()?;
        Ok(db)
    }

    pub fn run_migrations(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             CREATE TABLE IF NOT EXISTS schema_migrations (
               version INTEGER PRIMARY KEY,
               name TEXT NOT NULL,
               applied_at TEXT NOT NULL
             );",
        )
        .map_err(|e| e.to_string())?;

        for m in MIGRATIONS {
            let exists: Option<i64> = conn
                .query_row(
                    "SELECT version FROM schema_migrations WHERE version = ?1",
                    params![m.version],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            if exists.is_none() {
                conn.execute_batch(m.sql).map_err(|e| e.to_string())?;
                conn.execute(
                    "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?1, ?2, ?3)",
                    params![m.version, m.name, Utc::now().to_rfc3339()],
                )
                .map_err(|e| e.to_string())?;
            }
        }
        Ok(())
    }

    fn create_startup_backup(&self) -> Result<(), String> {
        let (Some(db_path), Some(backup_dir)) = (&self.db_path, &self.backup_dir) else {
            return Ok(());
        };
        if !db_path.exists() {
            return Ok(());
        }
        let stamp = Utc::now().format("%Y%m%d-%H%M%S").to_string();
        let target = backup_dir.join(format!("apiforge-backup-{}.sqlite", stamp));
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        // Use SQLite VACUUM INTO for a consistent hot backup
        let escaped = target.to_string_lossy().replace('\'', "''");
        let _ = conn.execute_batch(&format!("VACUUM INTO '{}';", escaped));
        drop(conn);
        // Keep only the 5 most recent backups
        if let Ok(entries) = fs::read_dir(backup_dir) {
            let mut files: Vec<PathBuf> = entries
                .filter_map(|e| e.ok().map(|x| x.path()))
                .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("sqlite"))
                .collect();
            files.sort();
            if files.len() > 5 {
                for old in &files[..files.len() - 5] {
                    let _ = fs::remove_file(old);
                }
            }
        }
        Ok(())
    }

    pub fn list_backups(&self) -> Result<Vec<String>, String> {
        let Some(ref backup_dir) = self.backup_dir else {
            return Ok(vec![]);
        };
        let mut files: Vec<String> = fs::read_dir(backup_dir)
            .map_err(|e| e.to_string())?
            .filter_map(|e| e.ok().map(|x| x.path()))
            .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("sqlite"))
            .map(|p| p.to_string_lossy().to_string())
            .collect();
        files.sort();
        files.reverse();
        Ok(files)
    }

    pub fn create_manual_backup(&self) -> Result<String, String> {
        let Some(ref backup_dir) = self.backup_dir else {
            return Err("Backups are only available for file-backed databases".to_string());
        };
        let stamp = Utc::now().format("%Y%m%d-%H%M%S").to_string();
        let target = backup_dir.join(format!("apiforge-manual-{}.sqlite", stamp));
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let escaped = target.to_string_lossy().replace('\'', "''");
        conn.execute_batch(&format!("VACUUM INTO '{}';", escaped))
            .map_err(|e| e.to_string())?;
        Ok(target.to_string_lossy().to_string())
    }

    pub fn restore_backup(&self, backup_file: &str) -> Result<(), String> {
        let Some(ref db_path) = self.db_path else {
            return Err("Cannot restore in-memory database".to_string());
        };
        let src = Path::new(backup_file);
        if !src.exists() {
            return Err(format!("Backup file not found: {}", backup_file));
        }
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        // Replace current connection after copying backup over db_path
        let temp_conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
        *conn = temp_conn;
        fs::copy(src, db_path).map_err(|e| e.to_string())?;
        *conn = Connection::open(db_path).map_err(|e| e.to_string())?;
        drop(conn);
        self.run_migrations()?;
        Ok(())
    }

    fn ensure_default_workspace(&self) -> Result<(), String> {
        let count: i64 = {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            conn.query_row("SELECT COUNT(*) FROM workspaces", [], |r| r.get(0))
                .map_err(|e| e.to_string())?
        };
        if count > 0 {
            return Ok(());
        }
        let now = seed::now_iso();
        let (ws, col, folders, reqs, envs, vars) = seed::build_starter_workspace_data(&now);
        self.upsert_workspace(&ws)?;
        self.upsert_collection(&col)?;
        for f in folders {
            self.upsert_folder(&f)?;
        }
        for r in reqs {
            self.upsert_request(&r)?;
        }
        for e in envs {
            self.upsert_environment(&e)?;
        }
        for v in vars {
            self.upsert_variable(&v)?;
        }
        // Seed default mock server matching the starter collection!
        let mock_server = MockServerConfig {
            id: Uuid::new_v4().to_string(),
            workspace_id: ws.id.clone(),
            name: "Starter Local Mock API".to_string(),
            port: 4010,
            is_running: false,
            created_at: now.clone(),
            updated_at: now,
        };
        self.upsert_mock_server(&mock_server)?;
        let routes = vec![
            MockRoute {
                id: Uuid::new_v4().to_string(),
                server_id: mock_server.id.clone(),
                method: "GET".to_string(),
                path: "/health".to_string(),
                status_code: 200,
                headers: vec![],
                body: r#"{"status":"ok","service":"APIForge Local Mock"}"#.to_string(),
                content_type: "application/json".to_string(),
                delay_ms: 15,
                enabled: true,
                sort_order: 0,
            },
            MockRoute {
                id: Uuid::new_v4().to_string(),
                server_id: mock_server.id.clone(),
                method: "GET".to_string(),
                path: "/api/users".to_string(),
                status_code: 200,
                headers: vec![],
                body: r#"{"users":[{"id":1,"name":"Ada Lovelace","role":"architect"},{"id":2,"name":"Grace Hopper","role":"compiler-lead"}],"total":2}"#.to_string(),
                content_type: "application/json".to_string(),
                delay_ms: 25,
                enabled: true,
                sort_order: 1,
            },
            MockRoute {
                id: Uuid::new_v4().to_string(),
                server_id: mock_server.id,
                method: "POST".to_string(),
                path: "/api/users".to_string(),
                status_code: 201,
                headers: vec![],
                body: r#"{"id":3,"created":true,"message":"User created by local mock server"}"#.to_string(),
                content_type: "application/json".to_string(),
                delay_ms: 30,
                enabled: true,
                sort_order: 2,
            },
        ];
        for rt in routes {
            self.upsert_mock_route(&rt)?;
        }
        Ok(())
    }

    pub fn load_bundle(&self) -> Result<WorkspaceBundle, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let workspaces = Self::query_workspaces(&conn)?;
        let collections = Self::query_collections(&conn)?;
        let folders = Self::query_folders(&conn)?;
        let requests = Self::query_requests(&conn)?;
        let environments = Self::query_environments(&conn)?;
        let mut variables = Self::query_variables(&conn)?;
        for v in &mut variables {
            if v.is_secret && v.value == SECRET_PLACEHOLDER {
                let skey = variable_secret_key(&v.workspace_id, &v.id);
                if let Ok(Some(real)) = self.vault.get_secret(&skey) {
                    v.value = real;
                } else {
                    v.value = String::new();
                }
            }
        }
        let history = Self::query_history(&conn, 500)?;
        let test_runs = Self::query_test_runs(&conn)?;
        let mock_servers = Self::query_mock_servers(&conn)?;
        let mock_routes = Self::query_mock_routes(&conn)?;
        let documentation_groups = Self::query_documentation_groups(&conn)?;
        let app_state = Self::query_kv_json(&conn, "app_state", "key", "value")?;
        let app_settings = Self::query_settings(&conn)?;

        Ok(WorkspaceBundle {
            workspaces,
            collections,
            folders,
            requests,
            environments,
            variables,
            history,
            test_runs,
            mock_servers,
            mock_routes,
            documentation_groups,
            app_state,
            app_settings,
        })
    }

    fn query_workspaces(conn: &Connection) -> Result<Vec<Workspace>, String> {
        let mut stmt = conn
            .prepare("SELECT id, name, description, created_at, updated_at FROM workspaces ORDER BY created_at ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Workspace {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    description: r.get(2)?,
                    created_at: r.get(3)?,
                    updated_at: r.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn query_collections(conn: &Connection) -> Result<Vec<Collection>, String> {
        let mut stmt = conn
            .prepare("SELECT id, workspace_id, name, description, auth_json, headers_json, variables_json, sort_order, is_sample, created_at, updated_at FROM collections ORDER BY sort_order ASC, created_at ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                let auth_str: String = r.get(4)?;
                let headers_str: String = r.get(5)?;
                let vars_str: String = r.get(6)?;
                let is_sample_i: i64 = r.get(8)?;
                Ok(Collection {
                    id: r.get(0)?,
                    workspace_id: r.get(1)?,
                    name: r.get(2)?,
                    description: r.get(3)?,
                    auth: serde_json::from_str(&auth_str).unwrap_or_default(),
                    headers: serde_json::from_str(&headers_str).unwrap_or_default(),
                    variables: serde_json::from_str(&vars_str).unwrap_or_default(),
                    sort_order: r.get(7)?,
                    is_sample: is_sample_i != 0,
                    created_at: r.get(9)?,
                    updated_at: r.get(10)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn query_folders(conn: &Connection) -> Result<Vec<Folder>, String> {
        let mut stmt = conn
            .prepare("SELECT id, collection_id, parent_id, name, description, auth_json, sort_order, created_at, updated_at FROM folders ORDER BY sort_order ASC, created_at ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                let auth_str: String = r.get(5)?;
                Ok(Folder {
                    id: r.get(0)?,
                    collection_id: r.get(1)?,
                    parent_id: r.get(2)?,
                    name: r.get(3)?,
                    description: r.get(4)?,
                    auth: serde_json::from_str(&auth_str).unwrap_or_default(),
                    sort_order: r.get(6)?,
                    created_at: r.get(7)?,
                    updated_at: r.get(8)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn query_requests(conn: &Connection) -> Result<Vec<SavedRequest>, String> {
        let mut stmt = conn
            .prepare("SELECT id, collection_id, folder_id, name, description, method, url, params_json, headers_json, body_json, auth_json, settings_json, pre_request_script, test_script, sort_order, created_at, updated_at FROM requests ORDER BY sort_order ASC, created_at ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                let params_str: String = r.get(7)?;
                let headers_str: String = r.get(8)?;
                let body_str: String = r.get(9)?;
                let auth_str: String = r.get(10)?;
                let settings_str: String = r.get(11)?;
                Ok(SavedRequest {
                    id: r.get(0)?,
                    collection_id: r.get(1)?,
                    folder_id: r.get(2)?,
                    name: r.get(3)?,
                    description: r.get(4)?,
                    method: r.get(5)?,
                    url: r.get(6)?,
                    params: serde_json::from_str::<Vec<KeyValueItem>>(&params_str).unwrap_or_default(),
                    headers: serde_json::from_str::<Vec<KeyValueItem>>(&headers_str).unwrap_or_default(),
                    body: serde_json::from_str::<RequestBodyConfig>(&body_str).unwrap_or_default(),
                    auth: serde_json::from_str::<AuthConfig>(&auth_str).unwrap_or_default(),
                    settings: serde_json::from_str::<RequestSettings>(&settings_str).unwrap_or_default(),
                    pre_request_script: r.get(12)?,
                    test_script: r.get(13)?,
                    sort_order: r.get(14)?,
                    created_at: r.get(15)?,
                    updated_at: r.get(16)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn query_environments(conn: &Connection) -> Result<Vec<Environment>, String> {
        let mut stmt = conn
            .prepare("SELECT id, workspace_id, name, is_active, created_at, updated_at FROM environments ORDER BY created_at ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                let active: i64 = r.get(3)?;
                Ok(Environment {
                    id: r.get(0)?,
                    workspace_id: r.get(1)?,
                    name: r.get(2)?,
                    is_active: active != 0,
                    created_at: r.get(4)?,
                    updated_at: r.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn query_variables(conn: &Connection) -> Result<Vec<Variable>, String> {
        let mut stmt = conn
            .prepare("SELECT id, workspace_id, scope, scope_id, key, value, is_secret, enabled, description, created_at, updated_at FROM variables ORDER BY created_at ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                let sec: i64 = r.get(6)?;
                let en: i64 = r.get(7)?;
                Ok(Variable {
                    id: r.get(0)?,
                    workspace_id: r.get(1)?,
                    scope: r.get(2)?,
                    scope_id: r.get(3)?,
                    key: r.get(4)?,
                    value: r.get(5)?,
                    is_secret: sec != 0,
                    enabled: en != 0,
                    description: r.get(8)?,
                    created_at: r.get(9)?,
                    updated_at: r.get(10)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn query_history(conn: &Connection, limit: i64) -> Result<Vec<HistoryEntry>, String> {
        let mut stmt = conn
            .prepare("SELECT id, workspace_id, method, url, request_snapshot_json, status_code, status_text, duration_ms, size_bytes, collection_name, environment_name, error_message, created_at FROM history_entries ORDER BY created_at DESC LIMIT ?1")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![limit], |r| {
                Ok(HistoryEntry {
                    id: r.get(0)?,
                    workspace_id: r.get(1)?,
                    method: r.get(2)?,
                    url: r.get(3)?,
                    request_snapshot_json: r.get(4)?,
                    status_code: r.get(5)?,
                    status_text: r.get(6)?,
                    duration_ms: r.get(7)?,
                    size_bytes: r.get(8)?,
                    collection_name: r.get(9)?,
                    environment_name: r.get(10)?,
                    error_message: r.get(11)?,
                    created_at: r.get(12)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn query_test_runs(conn: &Connection) -> Result<Vec<TestRunRecord>, String> {
        let mut stmt = conn
            .prepare("SELECT id, workspace_id, target_type, target_id, target_name, iterations, total_requests, passed_assertions, failed_assertions, duration_ms, results_json, created_at FROM test_runs ORDER BY created_at DESC LIMIT 100")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(TestRunRecord {
                    id: r.get(0)?,
                    workspace_id: r.get(1)?,
                    target_type: r.get(2)?,
                    target_id: r.get(3)?,
                    target_name: r.get(4)?,
                    iterations: r.get(5)?,
                    total_requests: r.get(6)?,
                    passed_assertions: r.get(7)?,
                    failed_assertions: r.get(8)?,
                    duration_ms: r.get(9)?,
                    results_json: r.get(10)?,
                    created_at: r.get(11)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn query_mock_servers(conn: &Connection) -> Result<Vec<MockServerConfig>, String> {
        let mut stmt = conn
            .prepare("SELECT id, workspace_id, name, port, is_running, created_at, updated_at FROM mock_servers ORDER BY created_at ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                let port_i: i64 = r.get(3)?;
                let running_i: i64 = r.get(4)?;
                Ok(MockServerConfig {
                    id: r.get(0)?,
                    workspace_id: r.get(1)?,
                    name: r.get(2)?,
                    port: port_i as u16,
                    is_running: running_i != 0,
                    created_at: r.get(5)?,
                    updated_at: r.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn query_mock_routes(conn: &Connection) -> Result<Vec<MockRoute>, String> {
        let mut stmt = conn
            .prepare("SELECT id, server_id, method, path, status_code, headers_json, body, content_type, delay_ms, enabled, sort_order FROM mock_routes ORDER BY sort_order ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                let status_i: i64 = r.get(4)?;
                let headers_s: String = r.get(5)?;
                let delay_i: i64 = r.get(8)?;
                let enabled_i: i64 = r.get(9)?;
                Ok(MockRoute {
                    id: r.get(0)?,
                    server_id: r.get(1)?,
                    method: r.get(2)?,
                    path: r.get(3)?,
                    status_code: status_i as u16,
                    headers: serde_json::from_str(&headers_s).unwrap_or_default(),
                    body: r.get(6)?,
                    content_type: r.get(7)?,
                    delay_ms: delay_i as u64,
                    enabled: enabled_i != 0,
                    sort_order: r.get(10)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn query_documentation_groups(conn: &Connection) -> Result<Vec<DocumentationGroup>, String> {
        let mut stmt = conn
            .prepare("SELECT id, workspace_id, collection_id, name, description, version, base_url, auth_notes, spec_json, created_at, updated_at FROM documentation_groups ORDER BY created_at ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(DocumentationGroup {
                    id: r.get(0)?,
                    workspace_id: r.get(1)?,
                    collection_id: r.get(2)?,
                    name: r.get(3)?,
                    description: r.get(4)?,
                    version: r.get(5)?,
                    base_url: r.get(6)?,
                    auth_notes: r.get(7)?,
                    spec_json: r.get(8)?,
                    created_at: r.get(9)?,
                    updated_at: r.get(10)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn query_kv_json(
        conn: &Connection,
        table: &str,
        key_col: &str,
        val_col: &str,
    ) -> Result<serde_json::Value, String> {
        let sql = format!("SELECT {}, {} FROM {}", key_col, val_col, table);
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let mut map = serde_json::Map::new();
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (k, v) = row.map_err(|e| e.to_string())?;
            let parsed = serde_json::from_str(&v).unwrap_or(serde_json::Value::String(v));
            map.insert(k, parsed);
        }
        Ok(serde_json::Value::Object(map))
    }

    fn query_settings(conn: &Connection) -> Result<serde_json::Value, String> {
        let raw: Option<String> = conn
            .query_row(
                "SELECT settings_json FROM app_settings WHERE id = 'default'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        Ok(raw
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_else(|| serde_json::json!({})))
    }

    pub fn upsert_workspace(&self, w: &Workspace) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO workspaces (id, name, description, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, updated_at=excluded.updated_at",
            params![w.id, w.name, w.description, w.created_at, w.updated_at],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_workspace(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM workspaces WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn upsert_collection(&self, c: &Collection) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let auth_json = serde_json::to_string(&c.auth).map_err(|e| e.to_string())?;
        let headers_json = serde_json::to_string(&c.headers).map_err(|e| e.to_string())?;
        let vars_json = serde_json::to_string(&c.variables).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO collections (id, workspace_id, name, description, auth_json, headers_json, variables_json, sort_order, is_sample, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
             ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, auth_json=excluded.auth_json, headers_json=excluded.headers_json, variables_json=excluded.variables_json, sort_order=excluded.sort_order, updated_at=excluded.updated_at",
            params![c.id, c.workspace_id, c.name, c.description, auth_json, headers_json, vars_json, c.sort_order, if c.is_sample { 1 } else { 0 }, c.created_at, c.updated_at],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_collection(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM collections WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn upsert_folder(&self, f: &Folder) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let auth_json = serde_json::to_string(&f.auth).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO folders (id, collection_id, parent_id, name, description, auth_json, sort_order, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(id) DO UPDATE SET parent_id=excluded.parent_id, name=excluded.name, description=excluded.description, auth_json=excluded.auth_json, sort_order=excluded.sort_order, updated_at=excluded.updated_at",
            params![f.id, f.collection_id, f.parent_id, f.name, f.description, auth_json, f.sort_order, f.created_at, f.updated_at],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_folder(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        // Reparent or delete child requests/folders cleanly
        conn.execute("DELETE FROM requests WHERE folder_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM folders WHERE parent_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM folders WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn upsert_request(&self, r: &SavedRequest) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let params_json = serde_json::to_string(&r.params).map_err(|e| e.to_string())?;
        let headers_json = serde_json::to_string(&r.headers).map_err(|e| e.to_string())?;
        let body_json = serde_json::to_string(&r.body).map_err(|e| e.to_string())?;
        let auth_json = serde_json::to_string(&r.auth).map_err(|e| e.to_string())?;
        let settings_json = serde_json::to_string(&r.settings).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO requests (id, collection_id, folder_id, name, description, method, url, params_json, headers_json, body_json, auth_json, settings_json, pre_request_script, test_script, sort_order, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)
             ON CONFLICT(id) DO UPDATE SET collection_id=excluded.collection_id, folder_id=excluded.folder_id, name=excluded.name, description=excluded.description, method=excluded.method, url=excluded.url, params_json=excluded.params_json, headers_json=excluded.headers_json, body_json=excluded.body_json, auth_json=excluded.auth_json, settings_json=excluded.settings_json, pre_request_script=excluded.pre_request_script, test_script=excluded.test_script, sort_order=excluded.sort_order, updated_at=excluded.updated_at",
            params![r.id, r.collection_id, r.folder_id, r.name, r.description, r.method, r.url, params_json, headers_json, body_json, auth_json, settings_json, r.pre_request_script, r.test_script, r.sort_order, r.created_at, r.updated_at],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_request(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM requests WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn upsert_environment(&self, e: &Environment) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|err| err.to_string())?;
        if e.is_active {
            conn.execute(
                "UPDATE environments SET is_active = 0 WHERE workspace_id = ?1",
                params![e.workspace_id],
            )
            .map_err(|err| err.to_string())?;
        }
        conn.execute(
            "INSERT INTO environments (id, workspace_id, name, is_active, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(id) DO UPDATE SET name=excluded.name, is_active=excluded.is_active, updated_at=excluded.updated_at",
            params![e.id, e.workspace_id, e.name, if e.is_active { 1 } else { 0 }, e.created_at, e.updated_at],
        )
        .map_err(|err| err.to_string())?;
        Ok(())
    }

    pub fn delete_environment(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM variables WHERE scope = 'environment' AND scope_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM environments WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn upsert_variable(&self, v: &Variable) -> Result<(), String> {
        let stored_value = if v.is_secret {
            let skey = variable_secret_key(&v.workspace_id, &v.id);
            self.vault.set_secret(&skey, &v.value)?;
            SECRET_PLACEHOLDER.to_string()
        } else {
            let skey = variable_secret_key(&v.workspace_id, &v.id);
            let _ = self.vault.delete_secret(&skey);
            v.value.clone()
        };

        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO variables (id, workspace_id, scope, scope_id, key, value, is_secret, enabled, description, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
             ON CONFLICT(id) DO UPDATE SET scope=excluded.scope, scope_id=excluded.scope_id, key=excluded.key, value=excluded.value, is_secret=excluded.is_secret, enabled=excluded.enabled, description=excluded.description, updated_at=excluded.updated_at",
            params![
                v.id,
                v.workspace_id,
                v.scope,
                v.scope_id,
                v.key,
                stored_value,
                if v.is_secret { 1 } else { 0 },
                if v.enabled { 1 } else { 0 },
                v.description,
                v.created_at,
                v.updated_at
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_variable(&self, workspace_id: &str, id: &str) -> Result<(), String> {
        let skey = variable_secret_key(workspace_id, id);
        let _ = self.vault.delete_secret(&skey);
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM variables WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn insert_history(&self, h: &HistoryEntry, max_entries: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO history_entries (id, workspace_id, method, url, request_snapshot_json, status_code, status_text, duration_ms, size_bytes, collection_name, environment_name, error_message, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![
                h.id,
                h.workspace_id,
                h.method,
                h.url,
                h.request_snapshot_json,
                h.status_code,
                h.status_text,
                h.duration_ms,
                h.size_bytes,
                h.collection_name,
                h.environment_name,
                h.error_message,
                h.created_at
            ],
        )
        .map_err(|e| e.to_string())?;

        if max_entries > 0 {
            conn.execute(
                "DELETE FROM history_entries WHERE workspace_id = ?1 AND id NOT IN (
                    SELECT id FROM history_entries WHERE workspace_id = ?1 ORDER BY created_at DESC LIMIT ?2
                )",
                params![h.workspace_id, max_entries],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn delete_history_entry(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM history_entries WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_history(&self, workspace_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM history_entries WHERE workspace_id = ?1",
            params![workspace_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn insert_test_run(&self, run: &TestRunRecord) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO test_runs (id, workspace_id, target_type, target_id, target_name, iterations, total_requests, passed_assertions, failed_assertions, duration_ms, results_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                run.id,
                run.workspace_id,
                run.target_type,
                run.target_id,
                run.target_name,
                run.iterations,
                run.total_requests,
                run.passed_assertions,
                run.failed_assertions,
                run.duration_ms,
                run.results_json,
                run.created_at
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn upsert_mock_server(&self, s: &MockServerConfig) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO mock_servers (id, workspace_id, name, port, is_running, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(id) DO UPDATE SET name=excluded.name, port=excluded.port, is_running=excluded.is_running, updated_at=excluded.updated_at",
            params![s.id, s.workspace_id, s.name, s.port as i64, if s.is_running { 1 } else { 0 }, s.created_at, s.updated_at],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_mock_server(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM mock_servers WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn upsert_mock_route(&self, r: &MockRoute) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let headers_json = serde_json::to_string(&r.headers).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO mock_routes (id, server_id, method, path, status_code, headers_json, body, content_type, delay_ms, enabled, sort_order)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
             ON CONFLICT(id) DO UPDATE SET method=excluded.method, path=excluded.path, status_code=excluded.status_code, headers_json=excluded.headers_json, body=excluded.body, content_type=excluded.content_type, delay_ms=excluded.delay_ms, enabled=excluded.enabled, sort_order=excluded.sort_order",
            params![r.id, r.server_id, r.method, r.path, r.status_code as i64, headers_json, r.body, r.content_type, r.delay_ms as i64, if r.enabled { 1 } else { 0 }, r.sort_order],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_mock_route(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM mock_routes WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn upsert_documentation_group(&self, d: &DocumentationGroup) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO documentation_groups (id, workspace_id, collection_id, name, description, version, base_url, auth_notes, spec_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
             ON CONFLICT(id) DO UPDATE SET collection_id=excluded.collection_id, name=excluded.name, description=excluded.description, version=excluded.version, base_url=excluded.base_url, auth_notes=excluded.auth_notes, spec_json=excluded.spec_json, updated_at=excluded.updated_at",
            params![d.id, d.workspace_id, d.collection_id, d.name, d.description, d.version, d.base_url, d.auth_notes, d.spec_json, d.created_at, d.updated_at],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_documentation_group(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM documentation_groups WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn save_app_state(&self, key: &str, value: serde_json::Value) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw = serde_json::to_string(&value).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO app_state (key, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
            params![key, raw, Utc::now().to_rfc3339()],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn save_app_settings(&self, settings: serde_json::Value) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw = serde_json::to_string(&settings).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO app_settings (id, settings_json, updated_at) VALUES ('default', ?1, ?2)
             ON CONFLICT(id) DO UPDATE SET settings_json=excluded.settings_json, updated_at=excluded.updated_at",
            params![raw, Utc::now().to_rfc3339()],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }
}
