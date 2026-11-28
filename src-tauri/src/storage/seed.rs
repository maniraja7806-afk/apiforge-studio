use chrono::Utc;
use uuid::Uuid;

use crate::models::{
    AuthConfig, Collection, Environment, Folder, KeyValueItem, RequestBodyConfig, RequestSettings,
    SavedRequest, Variable, Workspace,
};

pub fn build_starter_workspace_data(now: &str) -> (
    Workspace,
    Collection,
    Vec<Folder>,
    Vec<SavedRequest>,
    Vec<Environment>,
    Vec<Variable>,
) {
    let ws_id = Uuid::new_v4().to_string();
    let col_id = Uuid::new_v4().to_string();
    let folder_users_id = Uuid::new_v4().to_string();
    let folder_posts_id = Uuid::new_v4().to_string();
    let env_dev_id = Uuid::new_v4().to_string();
    let env_staging_id = Uuid::new_v4().to_string();

    let workspace = Workspace {
        id: ws_id.clone(),
        name: "Default Workspace".to_string(),
        description: "Primary APIForge Studio development workspace".to_string(),
        created_at: now.to_string(),
        updated_at: now.to_string(),
    };

    let collection = Collection {
        id: col_id.clone(),
        workspace_id: ws_id.clone(),
        name: "Sample REST API (Starter)".to_string(),
        description: "Sample demonstration collection showing REST requests, path/query params, JSON bodies, and test assertions. Point {{baseUrl}} to a local Mock Server or any live API.".to_string(),
        auth: AuthConfig::default(),
        headers: vec![KeyValueItem {
            id: Uuid::new_v4().to_string(),
            key: "Accept".to_string(),
            value: "application/json".to_string(),
            description: "Collection-level Accept header".to_string(),
            enabled: true,
            is_secret: false,
        }],
        variables: vec![KeyValueItem {
            id: Uuid::new_v4().to_string(),
            key: "resourcePath".to_string(),
            value: "users".to_string(),
            description: "Sample collection variable".to_string(),
            enabled: true,
            is_secret: false,
        }],
        sort_order: 0,
        is_sample: true,
        created_at: now.to_string(),
        updated_at: now.to_string(),
    };

    let folders = vec![
        Folder {
            id: folder_users_id.clone(),
            collection_id: col_id.clone(),
            parent_id: None,
            name: "Users".to_string(),
            description: "Sample user resource endpoints".to_string(),
            auth: AuthConfig {
                auth_type: "inherit".to_string(),
                ..Default::default()
            },
            sort_order: 0,
            created_at: now.to_string(),
            updated_at: now.to_string(),
        },
        Folder {
            id: folder_posts_id.clone(),
            collection_id: col_id.clone(),
            parent_id: None,
            name: "Posts".to_string(),
            description: "Sample post resource endpoints".to_string(),
            auth: AuthConfig {
                auth_type: "inherit".to_string(),
                ..Default::default()
            },
            sort_order: 1,
            created_at: now.to_string(),
            updated_at: now.to_string(),
        },
    ];

    let requests = vec![
        SavedRequest {
            id: Uuid::new_v4().to_string(),
            collection_id: col_id.clone(),
            folder_id: Some(folder_users_id.clone()),
            name: "List Users (Sample)".to_string(),
            description: "Fetch a paginated list of sample users".to_string(),
            method: "GET".to_string(),
            url: "{{baseUrl}}/api/users".to_string(),
            params: vec![KeyValueItem {
                id: Uuid::new_v4().to_string(),
                key: "page".to_string(),
                value: "1".to_string(),
                description: "Page index".to_string(),
                enabled: true,
                is_secret: false,
            }],
            headers: vec![],
            body: RequestBodyConfig::default(),
            auth: AuthConfig {
                auth_type: "inherit".to_string(),
                ..Default::default()
            },
            settings: RequestSettings::default(),
            pre_request_script: "console.log('Preparing List Users request to', pm.variables.get('baseUrl'));".to_string(),
            test_script: "pm.test('Status code is 200', function () {\n  pm.expect(pm.response.code).to.equal(200);\n});\npm.test('Response time below 1500ms', function () {\n  pm.expect(pm.response.responseTime).to.be.below(1500);\n});".to_string(),
            sort_order: 0,
            created_at: now.to_string(),
            updated_at: now.to_string(),
        },
        SavedRequest {
            id: Uuid::new_v4().to_string(),
            collection_id: col_id.clone(),
            folder_id: Some(folder_users_id),
            name: "Create User (Sample)".to_string(),
            description: "Create a user with a JSON payload".to_string(),
            method: "POST".to_string(),
            url: "{{baseUrl}}/api/users".to_string(),
            params: vec![],
            headers: vec![KeyValueItem {
                id: Uuid::new_v4().to_string(),
                key: "Content-Type".to_string(),
                value: "application/json".to_string(),
                description: String::new(),
                enabled: true,
                is_secret: false,
            }],
            body: RequestBodyConfig {
                mode: "json".to_string(),
                raw: "{\n  \"name\": \"Ada Lovelace\",\n  \"role\": \"architect\",\n  \"active\": true\n}".to_string(),
                ..Default::default()
            },
            auth: AuthConfig {
                auth_type: "inherit".to_string(),
                ..Default::default()
            },
            settings: RequestSettings::default(),
            pre_request_script: String::new(),
            test_script: "pm.test('Created or OK status', function () {\n  pm.expect(pm.response.code).to.be.above(199);\n  pm.expect(pm.response.code).to.be.below(300);\n});".to_string(),
            sort_order: 1,
            created_at: now.to_string(),
            updated_at: now.to_string(),
        },
        SavedRequest {
            id: Uuid::new_v4().to_string(),
            collection_id: col_id,
            folder_id: Some(folder_posts_id),
            name: "Health Check (Sample)".to_string(),
            description: "Verify local mock server or API health endpoint".to_string(),
            method: "GET".to_string(),
            url: "{{baseUrl}}/health".to_string(),
            params: vec![],
            headers: vec![],
            body: RequestBodyConfig::default(),
            auth: AuthConfig {
                auth_type: "inherit".to_string(),
                ..Default::default()
            },
            settings: RequestSettings::default(),
            pre_request_script: String::new(),
            test_script: "pm.test('Health check returns 200', function () {\n  pm.expect(pm.response.code).to.equal(200);\n});".to_string(),
            sort_order: 0,
            created_at: now.to_string(),
            updated_at: now.to_string(),
        },
    ];

    let environments = vec![
        Environment {
            id: env_dev_id.clone(),
            workspace_id: ws_id.clone(),
            name: "Development".to_string(),
            is_active: true,
            created_at: now.to_string(),
            updated_at: now.to_string(),
        },
        Environment {
            id: env_staging_id.clone(),
            workspace_id: ws_id.clone(),
            name: "Staging".to_string(),
            is_active: false,
            created_at: now.to_string(),
            updated_at: now.to_string(),
        },
    ];

    let variables = vec![
        Variable {
            id: Uuid::new_v4().to_string(),
            workspace_id: ws_id.clone(),
            scope: "environment".to_string(),
            scope_id: env_dev_id,
            key: "baseUrl".to_string(),
            value: "http://127.0.0.1:4010".to_string(),
            is_secret: false,
            enabled: true,
            description: "Local mock server base URL".to_string(),
            created_at: now.to_string(),
            updated_at: now.to_string(),
        },
        Variable {
            id: Uuid::new_v4().to_string(),
            workspace_id: ws_id.clone(),
            scope: "environment".to_string(),
            scope_id: env_staging_id,
            key: "baseUrl".to_string(),
            value: "https://staging.example.internal".to_string(),
            is_secret: false,
            enabled: true,
            description: "Staging base URL".to_string(),
            created_at: now.to_string(),
            updated_at: now.to_string(),
        },
        Variable {
            id: Uuid::new_v4().to_string(),
            workspace_id: ws_id,
            scope: "global".to_string(),
            scope_id: String::new(),
            key: "appName".to_string(),
            value: "APIForge Studio".to_string(),
            is_secret: false,
            enabled: true,
            description: "Global application identifier".to_string(),
            created_at: now.to_string(),
            updated_at: now.to_string(),
        },
    ];

    (workspace, collection, folders, requests, environments, variables)
}

pub fn now_iso() -> String {
    Utc::now().to_rfc3339()
}
