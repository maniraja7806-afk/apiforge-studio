pub mod oauth;
pub mod streaming;

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Instant;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use md5::Digest as _;
use rand::Rng;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue, CONTENT_TYPE, COOKIE};
use reqwest::{multipart, redirect, Client, Method, Proxy, Url};
use sha2::Sha256;
use tokio::net::{lookup_host, TcpStream};
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;

use crate::models::{
    AuthConfig, HttpExecutionRequest, HttpExecutionResponse, KeyValueItem, RedirectHop,
    ResponseCookie, TimingBreakdown,
};

pub struct HttpEngine {
    active_tokens: Mutex<HashMap<String, CancellationToken>>,
    semaphore: Mutex<Arc<Semaphore>>,
    max_concurrent: Mutex<usize>,
}

impl Default for HttpEngine {
    fn default() -> Self {
        Self::new(16)
    }
}

impl HttpEngine {
    pub fn new(max_concurrent: usize) -> Self {
        let cap = max_concurrent.max(1);
        Self {
            active_tokens: Mutex::new(HashMap::new()),
            semaphore: Mutex::new(Arc::new(Semaphore::new(cap))),
            max_concurrent: Mutex::new(cap),
        }
    }

    pub fn set_max_concurrent(&self, max_concurrent: usize) -> Result<(), String> {
        let cap = max_concurrent.clamp(1, 64);
        let mut current = self.max_concurrent.lock().map_err(|e| e.to_string())?;
        if *current != cap {
            *current = cap;
            let mut sem = self.semaphore.lock().map_err(|e| e.to_string())?;
            *sem = Arc::new(Semaphore::new(cap));
        }
        Ok(())
    }

    pub fn cancel_request(&self, request_id: &str) -> bool {
        if let Ok(map) = self.active_tokens.lock() {
            if let Some(tok) = map.get(request_id) {
                tok.cancel();
                return true;
            }
        }
        false
    }

    pub async fn execute(&self, req: HttpExecutionRequest) -> HttpExecutionResponse {
        let sem = {
            self.semaphore
                .lock()
                .map(|g| Arc::clone(&g))
                .unwrap_or_else(|_| Arc::new(Semaphore::new(16)))
        };

        let token = CancellationToken::new();
        if let Ok(mut map) = self.active_tokens.lock() {
            map.insert(req.request_id.clone(), token.clone());
        }

        let permit = tokio::select! {
            _ = token.cancelled() => {
                self.remove_token(&req.request_id);
                return Self::error_response("Request cancelled", "cancelled", 0);
            }
            res = sem.acquire_owned() => match res {
                Ok(p) => p,
                Err(_) => {
                    self.remove_token(&req.request_id);
                    return Self::error_response("Concurrency limiter closed", "internal", 0);
                }
            }
        };

        let result = tokio::select! {
            _ = token.cancelled() => Self::error_response("Request cancelled by user", "cancelled", 0),
            resp = Self::execute_inner(&req) => resp,
        };

        drop(permit);
        self.remove_token(&req.request_id);
        result
    }

    fn remove_token(&self, request_id: &str) {
        if let Ok(mut map) = self.active_tokens.lock() {
            map.remove(request_id);
        }
    }

    async fn execute_inner(req: &HttpExecutionRequest) -> HttpExecutionResponse {
        let total_start = Instant::now();

        let method = match Method::from_bytes(req.method.trim().to_ascii_uppercase().as_bytes()) {
            Ok(m) => m,
            Err(e) => {
                return Self::error_response(
                    &format!("Invalid HTTP method '{}': {}", req.method, e),
                    "invalid_request",
                    0,
                )
            }
        };

        let raw_url = req.url.trim();
        let normalized_url = if raw_url.starts_with("http://") || raw_url.starts_with("https://") {
            raw_url.to_string()
        } else {
            format!("http://{}", raw_url)
        };

        let mut parsed_url = match Url::parse(&normalized_url) {
            Ok(u) => u,
            Err(e) => {
                return Self::error_response(
                    &format!("Invalid URL '{}': {}", req.url, e),
                    "invalid_url",
                    0,
                )
            }
        };

        // Append enabled query parameters
        {
            let mut pairs = parsed_url.query_pairs_mut();
            for p in &req.params {
                if p.enabled && !p.key.trim().is_empty() {
                    pairs.append_pair(&p.key, &p.value);
                }
            }
            if req.auth.auth_type == "apikey"
                && req.auth.api_key_in == "query"
                && !req.auth.api_key_name.trim().is_empty()
            {
                pairs.append_pair(&req.auth.api_key_name, &req.auth.api_key_value);
            }
        }

        // Measure DNS + TCP preflight timing (best-effort; skipped if proxy is configured)
        let mut dns_ms: u64 = 0;
        let mut tcp_ms: u64 = 0;
        let mut remote_addr: Option<String> = None;
        if req.settings.proxy_url.trim().is_empty() {
            if let Some(host) = parsed_url.host_str() {
                let port = parsed_url.port_or_known_default().unwrap_or(80);
                let addr_str = format!("{}:{}", host, port);
                let dns_start = Instant::now();
                if let Ok(mut addrs) = lookup_host(&addr_str).await {
                    dns_ms = dns_start.elapsed().as_millis() as u64;
                    if let Some(first) = addrs.next() {
                        remote_addr = Some(first.to_string());
                        let tcp_start = Instant::now();
                        if let Ok(Ok(_)) = tokio::time::timeout(
                            std::time::Duration::from_millis(req.settings.timeout_ms.min(5000)),
                            TcpStream::connect(first),
                        )
                        .await
                        {
                            tcp_ms = tcp_start.elapsed().as_millis() as u64;
                        }
                    }
                }
            }
        }

        // Redirect tracking
        let redirects: Arc<Mutex<Vec<RedirectHop>>> = Arc::new(Mutex::new(Vec::new()));
        let redirects_clone = Arc::clone(&redirects);
        let follow = req.settings.follow_redirects;
        let max_redirs = req.settings.max_redirects;

        let redirect_policy = redirect::Policy::custom(move |attempt| {
            if !follow {
                return attempt.stop();
            }
            if attempt.previous().len() >= max_redirs {
                return attempt.error("Too many redirects");
            }
            if let Ok(mut list) = redirects_clone.lock() {
                list.push(RedirectHop {
                    url: attempt.url().to_string(),
                    status: attempt.status().as_u16(),
                });
            }
            attempt.follow()
        });

        let mut client_builder = Client::builder()
            .timeout(std::time::Duration::from_millis(req.settings.timeout_ms.max(100)))
            .redirect(redirect_policy)
            .cookie_store(true);

        if !req.settings.verify_ssl {
            client_builder = client_builder.danger_accept_invalid_certs(true);
        }

        if !req.settings.proxy_url.trim().is_empty() {
            match Proxy::all(req.settings.proxy_url.trim()) {
                Ok(proxy) => {
                    client_builder = client_builder.proxy(proxy);
                }
                Err(e) => {
                    return Self::error_response(
                        &format!("Invalid proxy URL: {}", e),
                        "invalid_proxy",
                        total_start.elapsed().as_millis() as u64,
                    )
                }
            }
        }

        let client = match client_builder.build() {
            Ok(c) => c,
            Err(e) => {
                return Self::error_response(
                    &format!("Failed to build HTTP client: {}", e),
                    "client_init",
                    total_start.elapsed().as_millis() as u64,
                )
            }
        };

        let mut header_map = HeaderMap::new();
        for h in &req.headers {
            if h.enabled && !h.key.trim().is_empty() {
                if let (Ok(name), Ok(val)) = (
                    HeaderName::from_bytes(h.key.trim().as_bytes()),
                    HeaderValue::from_str(&h.value),
                ) {
                    header_map.insert(name, val);
                }
            }
        }

        // Cookies
        let enabled_cookies: Vec<String> = req
            .cookies
            .iter()
            .filter(|c| c.enabled && !c.key.trim().is_empty())
            .map(|c| format!("{}={}", c.key.trim(), c.value))
            .collect();
        if !enabled_cookies.is_empty() {
            if let Ok(val) = HeaderValue::from_str(&enabled_cookies.join("; ")) {
                header_map.insert(COOKIE, val);
            }
        }

        // Apply non-digest authentication headers
        Self::apply_auth_headers(&req.auth, &mut header_map);

        let send_start = Instant::now();
        let response_res = Self::send_with_body(&client, &method, &parsed_url, &header_map, req).await;

        let mut response = match response_res {
            Ok(r) => r,
            Err(e) => {
                return Self::classify_reqwest_error(
                    &e,
                    total_start.elapsed().as_millis() as u64,
                    dns_ms,
                    tcp_ms,
                );
            }
        };

        // Handle Digest Authentication challenge if configured
        if req.auth.auth_type == "digest" && response.status() == reqwest::StatusCode::UNAUTHORIZED {
            if let Some(www_auth) = response
                .headers()
                .get("www-authenticate")
                .and_then(|v| v.to_str().ok())
                .map(|s| s.to_string())
            {
                if let Some(digest_header) = build_digest_header(
                    &www_auth,
                    method.as_str(),
                    parsed_url.path(),
                    parsed_url.query(),
                    &req.auth.username,
                    &req.auth.password,
                ) {
                    let mut retry_headers = header_map.clone();
                    if let Ok(hv) = HeaderValue::from_str(&digest_header) {
                        retry_headers.insert(reqwest::header::AUTHORIZATION, hv);
                    }
                    match Self::send_with_body(&client, &method, &parsed_url, &retry_headers, req).await {
                        Ok(r2) => response = r2,
                        Err(e) => {
                            return Self::classify_reqwest_error(
                                &e,
                                total_start.elapsed().as_millis() as u64,
                                dns_ms,
                                tcp_ms,
                            );
                        }
                    }
                }
            }
        }

        let ttfb_ms = send_start.elapsed().as_millis() as u64;
        let resolved_url = response.url().to_string();
        let status = response.status().as_u16();
        let status_text = response
            .status()
            .canonical_reason()
            .unwrap_or("")
            .to_string();

        let mut resp_headers = Vec::new();
        let mut cookies = Vec::new();
        let mut content_type = String::new();
        for (name, value) in response.headers().iter() {
            let val_str = value.to_str().unwrap_or("<binary>").to_string();
            if name.as_str().eq_ignore_ascii_case("content-type") {
                content_type = val_str.clone();
            }
            if name.as_str().eq_ignore_ascii_case("set-cookie") {
                cookies.push(parse_set_cookie(&val_str));
            }
            resp_headers.push(KeyValueItem {
                id: uuid::Uuid::new_v4().to_string(),
                key: name.to_string(),
                value: val_str,
                description: String::new(),
                enabled: true,
                is_secret: false,
            });
        }

        let dl_start = Instant::now();
        let body_bytes = match response.bytes().await {
            Ok(b) => b,
            Err(e) => {
                return Self::classify_reqwest_error(
                    &e,
                    total_start.elapsed().as_millis() as u64,
                    dns_ms,
                    tcp_ms,
                );
            }
        };
        let download_ms = dl_start.elapsed().as_millis() as u64;
        let total_ms = total_start.elapsed().as_millis() as u64;
        let size_bytes = body_bytes.len();

        let is_binary = is_binary_content(&content_type, &body_bytes);
        let (body_text, body_base64) = if is_binary {
            (String::new(), Some(B64.encode(&body_bytes)))
        } else {
            (String::from_utf8_lossy(&body_bytes).to_string(), None)
        };

        let tls_info = if parsed_url.scheme() == "https" {
            Some(if req.settings.verify_ssl {
                "TLS verified (rustls)".to_string()
            } else {
                "TLS verification disabled (insecure mode)".to_string()
            })
        } else {
            None
        };

        let redirect_list = redirects.lock().map(|g| g.clone()).unwrap_or_default();

        HttpExecutionResponse {
            ok: (200..400).contains(&status),
            status,
            status_text,
            headers: resp_headers,
            cookies,
            body_text,
            body_base64,
            is_binary,
            content_type,
            size_bytes,
            timing: TimingBreakdown {
                dns_ms,
                tcp_ms,
                ttfb_ms,
                download_ms,
                total_ms,
            },
            redirects: redirect_list,
            resolved_url,
            remote_addr,
            tls_info,
            error: None,
            error_kind: None,
        }
    }

    fn apply_auth_headers(auth: &AuthConfig, header_map: &mut HeaderMap) {
        match auth.auth_type.as_str() {
            "basic" => {
                let creds = format!("{}:{}", auth.username, auth.password);
                let encoded = B64.encode(creds.as_bytes());
                if let Ok(hv) = HeaderValue::from_str(&format!("Basic {}", encoded)) {
                    header_map.insert(reqwest::header::AUTHORIZATION, hv);
                }
            }
            "bearer" => {
                if !auth.token.trim().is_empty() {
                    if let Ok(hv) = HeaderValue::from_str(&format!("Bearer {}", auth.token.trim())) {
                        header_map.insert(reqwest::header::AUTHORIZATION, hv);
                    }
                }
            }
            "oauth2" => {
                if !auth.oauth2.access_token.trim().is_empty() {
                    let prefix = if auth.oauth2.token_type.trim().is_empty() {
                        "Bearer"
                    } else {
                        auth.oauth2.token_type.trim()
                    };
                    if let Ok(hv) = HeaderValue::from_str(&format!(
                        "{} {}",
                        prefix,
                        auth.oauth2.access_token.trim()
                    )) {
                        header_map.insert(reqwest::header::AUTHORIZATION, hv);
                    }
                }
            }
            "apikey" => {
                if auth.api_key_in == "header" && !auth.api_key_name.trim().is_empty() {
                    if let (Ok(hn), Ok(hv)) = (
                        HeaderName::from_bytes(auth.api_key_name.trim().as_bytes()),
                        HeaderValue::from_str(&auth.api_key_value),
                    ) {
                        header_map.insert(hn, hv);
                    }
                }
            }
            _ => {}
        }
    }

    async fn send_with_body(
        client: &Client,
        method: &Method,
        url: &Url,
        headers: &HeaderMap,
        req: &HttpExecutionRequest,
    ) -> Result<reqwest::Response, reqwest::Error> {
        let mut builder = client.request(method.clone(), url.clone()).headers(headers.clone());
        let has_content_type = headers.contains_key(CONTENT_TYPE);

        match req.body.mode.as_str() {
            "json" => {
                if !has_content_type {
                    builder = builder.header(CONTENT_TYPE, "application/json");
                }
                builder = builder.body(req.body.raw.clone());
            }
            "text" => {
                if !has_content_type {
                    builder = builder.header(CONTENT_TYPE, "text/plain; charset=utf-8");
                }
                builder = builder.body(req.body.raw.clone());
            }
            "xml" => {
                if !has_content_type {
                    builder = builder.header(CONTENT_TYPE, "application/xml");
                }
                builder = builder.body(req.body.raw.clone());
            }
            "html" => {
                if !has_content_type {
                    builder = builder.header(CONTENT_TYPE, "text/html");
                }
                builder = builder.body(req.body.raw.clone());
            }
            "urlencoded" => {
                let pairs: Vec<(String, String)> = req
                    .body
                    .url_encoded
                    .iter()
                    .filter(|item| item.enabled && !item.key.trim().is_empty())
                    .map(|item| (item.key.clone(), item.value.clone()))
                    .collect();
                builder = builder.form(&pairs);
            }
            "formdata" => {
                let mut form = multipart::Form::new();
                for item in &req.body.form_data {
                    if !item.enabled || item.key.trim().is_empty() {
                        continue;
                    }
                    if item.field_type == "file" && !item.file_path.trim().is_empty() {
                        let p = Path::new(item.file_path.trim());
                        if let Ok(bytes) = tokio::fs::read(p).await {
                            let file_name = p
                                .file_name()
                                .and_then(|n| n.to_str())
                                .unwrap_or("upload.bin")
                                .to_string();
                            let mime = mime_guess::from_path(p).first_or_octet_stream();
                            if let Ok(part) = multipart::Part::bytes(bytes)
                                .file_name(file_name)
                                .mime_str(mime.as_ref())
                            {
                                form = form.part(item.key.clone(), part);
                            }
                        }
                    } else {
                        form = form.text(item.key.clone(), item.value.clone());
                    }
                }
                builder = builder.multipart(form);
            }
            "binary" => {
                let p = Path::new(req.body.binary_file_path.trim());
                if let Ok(bytes) = tokio::fs::read(p).await {
                    if !has_content_type {
                        let mime = mime_guess::from_path(p).first_or_octet_stream();
                        builder = builder.header(CONTENT_TYPE, mime.as_ref());
                    }
                    builder = builder.body(bytes);
                }
            }
            _ => {}
        }

        builder.send().await
    }

    fn classify_reqwest_error(
        err: &reqwest::Error,
        total_ms: u64,
        dns_ms: u64,
        tcp_ms: u64,
    ) -> HttpExecutionResponse {
        let full_msg = format_error_chain(err);
        let lower = full_msg.to_ascii_lowercase();
        let kind = if err.is_timeout() {
            "timeout"
        } else if lower.contains("certificate")
            || lower.contains("tls")
            || lower.contains("ssl")
            || lower.contains("invalidpeer")
            || lower.contains("unknownissuer")
        {
            "tls"
        } else if lower.contains("dns") || lower.contains("failed to lookup address") || lower.contains("no such host") {
            "dns"
        } else if err.is_connect() {
            "connect"
        } else if err.is_redirect() {
            "redirect"
        } else {
            "request"
        };

        let mut resp = Self::error_response(&full_msg, kind, total_ms);
        resp.timing.dns_ms = dns_ms;
        resp.timing.tcp_ms = tcp_ms;
        resp
    }

    fn error_response(msg: &str, kind: &str, total_ms: u64) -> HttpExecutionResponse {
        HttpExecutionResponse {
            ok: false,
            status: 0,
            status_text: kind.to_uppercase(),
            headers: vec![],
            cookies: vec![],
            body_text: String::new(),
            body_base64: None,
            is_binary: false,
            content_type: String::new(),
            size_bytes: 0,
            timing: TimingBreakdown {
                dns_ms: 0,
                tcp_ms: 0,
                ttfb_ms: 0,
                download_ms: 0,
                total_ms,
            },
            redirects: vec![],
            resolved_url: String::new(),
            remote_addr: None,
            tls_info: None,
            error: Some(msg.to_string()),
            error_kind: Some(kind.to_string()),
        }
    }
}

fn format_error_chain(err: &dyn std::error::Error) -> String {
    let mut parts = vec![err.to_string()];
    let mut current = err.source();
    while let Some(src) = current {
        let s = src.to_string();
        if !parts.last().map(|p| p == &s).unwrap_or(false) {
            parts.push(s);
        }
        current = src.source();
    }
    parts.join(" -> ")
}

fn is_binary_content(content_type: &str, bytes: &[u8]) -> bool {
    let ct = content_type.to_ascii_lowercase();
    if ct.starts_with("image/")
        || ct.starts_with("audio/")
        || ct.starts_with("video/")
        || ct.contains("application/octet-stream")
        || ct.contains("application/pdf")
        || ct.contains("application/zip")
    {
        return true;
    }
    if ct.contains("json") || ct.contains("xml") || ct.contains("html") || ct.starts_with("text/") {
        return false;
    }
    bytes.iter().take(512).any(|&b| b == 0)
}

fn parse_set_cookie(raw: &str) -> ResponseCookie {
    let mut parts = raw.split(';').map(|s| s.trim());
    let first = parts.next().unwrap_or("");
    let (name, value) = first.split_once('=').unwrap_or((first, ""));
    let mut cookie = ResponseCookie {
        name: name.to_string(),
        value: value.to_string(),
        domain: None,
        path: None,
        expires: None,
        http_only: false,
        secure: false,
    };
    for attr in parts {
        if let Some((k, v)) = attr.split_once('=') {
            match k.trim().to_ascii_lowercase().as_str() {
                "domain" => cookie.domain = Some(v.trim().to_string()),
                "path" => cookie.path = Some(v.trim().to_string()),
                "expires" => cookie.expires = Some(v.trim().to_string()),
                _ => {}
            }
        } else {
            match attr.to_ascii_lowercase().as_str() {
                "httponly" => cookie.http_only = true,
                "secure" => cookie.secure = true,
                _ => {}
            }
        }
    }
    cookie
}

/// Computes an RFC 7616 / RFC 2617 Digest Authorization header for MD5 or SHA-256 challenges.
pub fn build_digest_header(
    www_auth: &str,
    method: &str,
    path: &str,
    query: Option<&str>,
    username: &str,
    password: &str,
) -> Option<String> {
    if !www_auth.to_ascii_lowercase().starts_with("digest ") {
        return None;
    }
    let params = parse_digest_params(&www_auth[7..]);
    let realm = params.get("realm")?.clone();
    let nonce = params.get("nonce")?.clone();
    let algorithm = params
        .get("algorithm")
        .map(|s| s.to_ascii_uppercase())
        .unwrap_or_else(|| "MD5".to_string());
    let qop = params.get("qop").cloned();
    let opaque = params.get("opaque").cloned();

    let uri = match query {
        Some(q) if !q.is_empty() => format!("{}?{}", path, q),
        _ => path.to_string(),
    };

    let hash_fn = |data: &str| -> String {
        if algorithm.starts_with("SHA-256") {
            let mut hasher = Sha256::new();
            hasher.update(data.as_bytes());
            hex::encode(hasher.finalize())
        } else {
            let mut hasher = md5::Md5::new();
            hasher.update(data.as_bytes());
            hex::encode(hasher.finalize())
        }
    };

    let ha1 = hash_fn(&format!("{}:{}:{}", username, realm, password));
    let ha2 = hash_fn(&format!("{}:{}", method, uri));

    let cnonce_bytes: [u8; 8] = rand::thread_rng().gen();
    let cnonce = hex::encode(cnonce_bytes);
    let nc = "00000001";

    let response_hash = if let Some(ref qop_val) = qop {
        let selected_qop = if qop_val.split(',').any(|q| q.trim() == "auth") {
            "auth"
        } else {
            qop_val.split(',').next().unwrap_or("auth").trim()
        };
        let resp = hash_fn(&format!(
            "{}:{}:{}:{}:{}:{}",
            ha1, nonce, nc, cnonce, selected_qop, ha2
        ));
        let mut header = format!(
            "Digest username=\"{}\", realm=\"{}\", nonce=\"{}\", uri=\"{}\", algorithm={}, qop={}, nc={}, cnonce=\"{}\", response=\"{}\"",
            username, realm, nonce, uri, algorithm, selected_qop, nc, cnonce, resp
        );
        if let Some(op) = opaque {
            header.push_str(&format!(", opaque=\"{}\"", op));
        }
        return Some(header);
    } else {
        hash_fn(&format!("{}:{}:{}", ha1, nonce, ha2))
    };

    let mut header = format!(
        "Digest username=\"{}\", realm=\"{}\", nonce=\"{}\", uri=\"{}\", algorithm={}, response=\"{}\"",
        username, realm, nonce, uri, algorithm, response_hash
    );
    if let Some(op) = opaque {
        header.push_str(&format!(", opaque=\"{}\"", op));
    }
    Some(header)
}

fn parse_digest_params(input: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for part in input.split(',') {
        let trimmed = part.trim();
        if let Some((k, v)) = trimmed.split_once('=') {
            let key = k.trim().to_ascii_lowercase();
            let val = v.trim().trim_matches('"').to_string();
            map.insert(key, val);
        }
    }
    map
}
