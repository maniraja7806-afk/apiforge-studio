use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyValueItem {
    pub id: String,
    pub key: String,
    pub value: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub is_secret: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FormDataItem {
    pub id: String,
    pub key: String,
    pub value: String,
    /// "text" | "file"
    #[serde(default = "default_text_kind")]
    pub field_type: String,
    #[serde(default)]
    pub file_path: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

fn default_text_kind() -> String {
    "text".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RequestBodyConfig {
    /// "none" | "json" | "text" | "xml" | "html" | "urlencoded" | "formdata" | "binary"
    #[serde(default = "default_none")]
    pub mode: String,
    #[serde(default)]
    pub raw: String,
    #[serde(default)]
    pub url_encoded: Vec<KeyValueItem>,
    #[serde(default)]
    pub form_data: Vec<FormDataItem>,
    #[serde(default)]
    pub binary_file_path: String,
}

fn default_none() -> String {
    "none".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthConfig {
    /// "inherit" | "none" | "basic" | "bearer" | "apikey" | "oauth2" | "digest"
    #[serde(default = "default_none")]
    pub auth_type: String,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub token: String,
    #[serde(default)]
    pub api_key_name: String,
    #[serde(default)]
    pub api_key_value: String,
    /// "header" | "query"
    #[serde(default = "default_header_loc")]
    pub api_key_in: String,
    #[serde(default)]
    pub oauth2: OAuth2Config,
}

fn default_header_loc() -> String {
    "header".to_string()
}

impl Default for AuthConfig {
    fn default() -> Self {
        Self {
            auth_type: "none".to_string(),
            username: String::new(),
            password: String::new(),
            token: String::new(),
            api_key_name: String::new(),
            api_key_value: String::new(),
            api_key_in: "header".to_string(),
            oauth2: OAuth2Config::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct OAuth2Config {
    /// "client_credentials" | "authorization_code_pkce" | "manual"
    #[serde(default)]
    pub grant_type: String,
    #[serde(default)]
    pub auth_url: String,
    #[serde(default)]
    pub token_url: String,
    #[serde(default)]
    pub client_id: String,
    #[serde(default)]
    pub client_secret: String,
    #[serde(default)]
    pub scope: String,
    #[serde(default)]
    pub redirect_uri: String,
    #[serde(default)]
    pub access_token: String,
    #[serde(default)]
    pub refresh_token: String,
    #[serde(default)]
    pub token_type: String,
    #[serde(default)]
    pub expires_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestSettings {
    #[serde(default = "default_timeout")]
    pub timeout_ms: u64,
    #[serde(default = "default_true")]
    pub follow_redirects: bool,
    #[serde(default = "default_max_redirects")]
    pub max_redirects: usize,
    #[serde(default = "default_true")]
    pub verify_ssl: bool,
    #[serde(default)]
    pub proxy_url: String,
}

fn default_timeout() -> u64 {
    30000
}
fn default_max_redirects() -> usize {
    10
}

impl Default for RequestSettings {
    fn default() -> Self {
        Self {
            timeout_ms: 30000,
            follow_redirects: true,
            max_redirects: 10,
            verify_ssl: true,
            proxy_url: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpExecutionRequest {
    pub request_id: String,
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub params: Vec<KeyValueItem>,
    #[serde(default)]
    pub headers: Vec<KeyValueItem>,
    #[serde(default)]
    pub cookies: Vec<KeyValueItem>,
    #[serde(default)]
    pub body: RequestBodyConfig,
    #[serde(default)]
    pub auth: AuthConfig,
    #[serde(default)]
    pub settings: RequestSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedirectHop {
    pub url: String,
    pub status: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimingBreakdown {
    pub dns_ms: u64,
    pub tcp_ms: u64,
    pub ttfb_ms: u64,
    pub download_ms: u64,
    pub total_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResponseCookie {
    pub name: String,
    pub value: String,
    pub domain: Option<String>,
    pub path: Option<String>,
    pub expires: Option<String>,
    pub http_only: bool,
    pub secure: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpExecutionResponse {
    pub ok: bool,
    pub status: u16,
    pub status_text: String,
    pub headers: Vec<KeyValueItem>,
    pub cookies: Vec<ResponseCookie>,
    pub body_text: String,
    pub body_base64: Option<String>,
    pub is_binary: bool,
    pub content_type: String,
    pub size_bytes: usize,
    pub timing: TimingBreakdown,
    pub redirects: Vec<RedirectHop>,
    pub resolved_url: String,
    pub remote_addr: Option<String>,
    pub tls_info: Option<String>,
    pub error: Option<String>,
    pub error_kind: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub id: String,
    pub name: String,
    pub description: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Collection {
    pub id: String,
    pub workspace_id: String,
    pub name: String,
    pub description: String,
    pub auth: AuthConfig,
    pub headers: Vec<KeyValueItem>,
    pub variables: Vec<KeyValueItem>,
    pub sort_order: i64,
    pub is_sample: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: String,
    pub collection_id: String,
    pub parent_id: Option<String>,
    pub name: String,
    pub description: String,
    pub auth: AuthConfig,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedRequest {
    pub id: String,
    pub collection_id: String,
    pub folder_id: Option<String>,
    pub name: String,
    pub description: String,
    pub method: String,
    pub url: String,
    pub params: Vec<KeyValueItem>,
    pub headers: Vec<KeyValueItem>,
    pub body: RequestBodyConfig,
    pub auth: AuthConfig,
    pub settings: RequestSettings,
    pub pre_request_script: String,
    pub test_script: String,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Environment {
    pub id: String,
    pub workspace_id: String,
    pub name: String,
    pub is_active: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Variable {
    pub id: String,
    pub workspace_id: String,
    /// "global" | "environment" | "collection" | "local"
    pub scope: String,
    pub scope_id: String,
    pub key: String,
    pub value: String,
    pub is_secret: bool,
    pub enabled: bool,
    pub description: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub workspace_id: String,
    pub method: String,
    pub url: String,
    pub request_snapshot_json: String,
    pub status_code: Option<i64>,
    pub status_text: String,
    pub duration_ms: i64,
    pub size_bytes: i64,
    pub collection_name: String,
    pub environment_name: String,
    pub error_message: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestRunRecord {
    pub id: String,
    pub workspace_id: String,
    pub target_type: String,
    pub target_id: String,
    pub target_name: String,
    pub iterations: i64,
    pub total_requests: i64,
    pub passed_assertions: i64,
    pub failed_assertions: i64,
    pub duration_ms: i64,
    pub results_json: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MockServerConfig {
    pub id: String,
    pub workspace_id: String,
    pub name: String,
    pub port: u16,
    pub is_running: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MockRoute {
    pub id: String,
    pub server_id: String,
    pub method: String,
    pub path: String,
    pub status_code: u16,
    pub headers: Vec<KeyValueItem>,
    pub body: String,
    pub content_type: String,
    pub delay_ms: u64,
    pub enabled: bool,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentationGroup {
    pub id: String,
    pub workspace_id: String,
    pub collection_id: Option<String>,
    pub name: String,
    pub description: String,
    pub version: String,
    pub base_url: String,
    pub auth_notes: String,
    pub spec_json: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceBundle {
    pub workspaces: Vec<Workspace>,
    pub collections: Vec<Collection>,
    pub folders: Vec<Folder>,
    pub requests: Vec<SavedRequest>,
    pub environments: Vec<Environment>,
    pub variables: Vec<Variable>,
    pub history: Vec<HistoryEntry>,
    pub test_runs: Vec<TestRunRecord>,
    pub mock_servers: Vec<MockServerConfig>,
    pub mock_routes: Vec<MockRoute>,
    pub documentation_groups: Vec<DocumentationGroup>,
    pub app_state: serde_json::Value,
    pub app_settings: serde_json::Value,
}
