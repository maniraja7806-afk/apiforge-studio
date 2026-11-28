use std::collections::HashMap;
use std::sync::Arc;

use axum::extract::Query;
use axum::response::Html;
use axum::routing::get;
use axum::Router;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use rand::RngCore;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::net::TcpListener;
use tokio::sync::{oneshot, Mutex};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OAuthTokenResult {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub token_type: String,
    pub expires_in: Option<i64>,
    pub scope: Option<String>,
}

pub async fn fetch_client_credentials_token(
    token_url: &str,
    client_id: &str,
    client_secret: &str,
    scope: &str,
    verify_ssl: bool,
) -> Result<OAuthTokenResult, String> {
    let mut builder = Client::builder().timeout(std::time::Duration::from_secs(30));
    if !verify_ssl {
        builder = builder.danger_accept_invalid_certs(true);
    }
    let client = builder.build().map_err(|e| e.to_string())?;

    let mut form = vec![
        ("grant_type", "client_credentials"),
        ("client_id", client_id),
        ("client_secret", client_secret),
    ];
    if !scope.trim().is_empty() {
        form.push(("scope", scope.trim()));
    }

    let resp = client
        .post(token_url.trim())
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("Token request failed: {}", e))?;

    let status = resp.status();
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Invalid token response JSON: {}", e))?;

    if !status.is_success() {
        return Err(format!("OAuth error ({}): {}", status, json));
    }

    parse_token_json(&json)
}

pub async fn refresh_oauth_token(
    token_url: &str,
    client_id: &str,
    client_secret: &str,
    refresh_token: &str,
    verify_ssl: bool,
) -> Result<OAuthTokenResult, String> {
    let mut builder = Client::builder().timeout(std::time::Duration::from_secs(30));
    if !verify_ssl {
        builder = builder.danger_accept_invalid_certs(true);
    }
    let client = builder.build().map_err(|e| e.to_string())?;

    let mut form = vec![
        ("grant_type", "refresh_token"),
        ("refresh_token", refresh_token),
        ("client_id", client_id),
    ];
    if !client_secret.is_empty() {
        form.push(("client_secret", client_secret));
    }

    let resp = client
        .post(token_url.trim())
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("Token refresh failed: {}", e))?;

    let status = resp.status();
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Invalid refresh response JSON: {}", e))?;

    if !status.is_success() {
        return Err(format!("OAuth refresh error ({}): {}", status, json));
    }

    parse_token_json(&json)
}

pub fn generate_pkce_pair() -> (String, String) {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    let verifier = URL_SAFE_NO_PAD.encode(bytes);
    let mut hasher = Sha256::new();
    hasher.update(verifier.as_bytes());
    let challenge = URL_SAFE_NO_PAD.encode(hasher.finalize());
    (verifier, challenge)
}

/// Runs a secure loopback OAuth 2.0 Authorization Code + PKCE flow:
/// binds 127.0.0.1 ephemeral port, validates CSRF `state`, opens browser, awaits callback,
/// and exchanges code + code_verifier at `token_url`.
pub async fn start_pkce_flow(
    auth_url: &str,
    token_url: &str,
    client_id: &str,
    client_secret: &str,
    scope: &str,
    verify_ssl: bool,
) -> Result<OAuthTokenResult, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Failed to bind local OAuth callback port: {}", e))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect_uri = format!("http://127.0.0.1:{}/callback", port);

    let (verifier, challenge) = generate_pkce_pair();
    let mut state_bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut state_bytes);
    let expected_state = URL_SAFE_NO_PAD.encode(state_bytes);

    let (tx, rx) = oneshot::channel::<Result<String, String>>();
    let tx_shared = Arc::new(Mutex::new(Some(tx)));
    let state_clone = expected_state.clone();

    let app = Router::new().route(
        "/callback",
        get(move |Query(params): Query<HashMap<String, String>>| {
            let tx_inner = Arc::clone(&tx_shared);
            let exp_state = state_clone.clone();
            async move {
                let outcome = if let Some(err) = params.get("error") {
                    Err(format!("OAuth provider returned error: {}", err))
                } else if params.get("state").map(|s| s.as_str()) != Some(exp_state.as_str()) {
                    Err("OAuth state mismatch (CSRF protection triggered)".to_string())
                } else if let Some(code) = params.get("code") {
                    Ok(code.clone())
                } else {
                    Err("Missing authorization code in callback".to_string())
                };

                let is_ok = outcome.is_ok();
                if let Some(sender) = tx_inner.lock().await.take() {
                    let _ = sender.send(outcome);
                }

                if is_ok {
                    Html("<html><body style='font-family:sans-serif;background:#0f172a;color:#e2e8f0;padding:40px'><h2>APIForge Studio — Authorization Complete</h2><p>You may close this window and return to APIForge Studio.</p></body></html>")
                } else {
                    Html("<html><body style='font-family:sans-serif;background:#0f172a;color:#fca5a5;padding:40px'><h2>APIForge Studio — Authorization Failed</h2><p>Please check APIForge Studio for error details.</p></body></html>")
                }
            }
        }),
    );

    let server_handle = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    let mut url = reqwest::Url::parse(auth_url.trim())
        .map_err(|e| format!("Invalid authorization URL: {}", e))?;
    {
        let mut q = url.query_pairs_mut();
        q.append_pair("response_type", "code");
        q.append_pair("client_id", client_id);
        q.append_pair("redirect_uri", &redirect_uri);
        q.append_pair("code_challenge", &challenge);
        q.append_pair("code_challenge_method", "S256");
        q.append_pair("state", &expected_state);
        if !scope.trim().is_empty() {
            q.append_pair("scope", scope.trim());
        }
    }

    open::that(url.as_str()).map_err(|e| format!("Failed to open browser for OAuth: {}", e))?;

    let code = tokio::time::timeout(std::time::Duration::from_secs(180), rx)
        .await
        .map_err(|_| "OAuth authorization timed out after 180 seconds".to_string())?
        .map_err(|_| "OAuth callback channel closed".to_string())??;

    server_handle.abort();

    let mut builder = Client::builder().timeout(std::time::Duration::from_secs(30));
    if !verify_ssl {
        builder = builder.danger_accept_invalid_certs(true);
    }
    let client = builder.build().map_err(|e| e.to_string())?;

    let mut form = vec![
        ("grant_type", "authorization_code"),
        ("code", code.as_str()),
        ("redirect_uri", redirect_uri.as_str()),
        ("client_id", client_id),
        ("code_verifier", verifier.as_str()),
    ];
    if !client_secret.is_empty() {
        form.push(("client_secret", client_secret));
    }

    let resp = client
        .post(token_url.trim())
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("Token exchange failed: {}", e))?;

    let status = resp.status();
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Invalid token JSON: {}", e))?;

    if !status.is_success() {
        return Err(format!("OAuth token exchange error ({}): {}", status, json));
    }

    parse_token_json(&json)
}

fn parse_token_json(json: &serde_json::Value) -> Result<OAuthTokenResult, String> {
    let access_token = json
        .get("access_token")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Response missing access_token".to_string())?
        .to_string();

    Ok(OAuthTokenResult {
        access_token,
        refresh_token: json
            .get("refresh_token")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
        token_type: json
            .get("token_type")
            .and_then(|v| v.as_str())
            .unwrap_or("Bearer")
            .to_string(),
        expires_in: json.get("expires_in").and_then(|v| v.as_i64()),
        scope: json
            .get("scope")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
    })
}
