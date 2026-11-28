use std::collections::HashMap;
use std::sync::Mutex;

use chrono::Utc;
use futures_util::StreamExt;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio_util::sync::CancellationToken;

use crate::models::KeyValueItem;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamEventPayload {
    pub stream_id: String,
    pub event_type: String,
    pub data: String,
    pub event_id: Option<String>,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamStatusPayload {
    pub stream_id: String,
    pub status: String,
    pub message: Option<String>,
}

#[derive(Default)]
pub struct StreamManager {
    tokens: Mutex<HashMap<String, CancellationToken>>,
}

impl StreamManager {
    pub fn start_stream(
        &self,
        app: AppHandle,
        stream_id: String,
        url: String,
        method: String,
        headers: Vec<KeyValueItem>,
        body: Option<String>,
        mode: String, // "sse" | "http_stream"
        verify_ssl: bool,
    ) -> Result<(), String> {
        self.stop_stream(&stream_id);
        let token = CancellationToken::new();
        {
            let mut map = self.tokens.lock().map_err(|e| e.to_string())?;
            map.insert(stream_id.clone(), token.clone());
        }

        tokio::spawn(async move {
            let mut builder = Client::builder();
            if !verify_ssl {
                builder = builder.danger_accept_invalid_certs(true);
            }
            let client = match builder.build() {
                Ok(c) => c,
                Err(e) => {
                    let _ = app.emit(
                        "stream:status",
                        StreamStatusPayload {
                            stream_id,
                            status: "error".to_string(),
                            message: Some(e.to_string()),
                        },
                    );
                    return;
                }
            };

            let mut header_map = HeaderMap::new();
            for h in headers {
                if h.enabled && !h.key.trim().is_empty() {
                    if let (Ok(hn), Ok(hv)) = (
                        HeaderName::from_bytes(h.key.trim().as_bytes()),
                        HeaderValue::from_str(&h.value),
                    ) {
                        header_map.insert(hn, hv);
                    }
                }
            }
            if mode == "sse" && !header_map.contains_key("accept") {
                if let Ok(hv) = HeaderValue::from_str("text/event-stream") {
                    header_map.insert(reqwest::header::ACCEPT, hv);
                }
            }

            let http_method = reqwest::Method::from_bytes(method.trim().to_ascii_uppercase().as_bytes())
                .unwrap_or(reqwest::Method::GET);
            let mut req_builder = client.request(http_method, url.trim()).headers(header_map);
            if let Some(b) = body {
                if !b.is_empty() {
                    req_builder = req_builder.body(b);
                }
            }

            let _ = app.emit(
                "stream:status",
                StreamStatusPayload {
                    stream_id: stream_id.clone(),
                    status: "connecting".to_string(),
                    message: None,
                },
            );

            let response = tokio::select! {
                _ = token.cancelled() => {
                    let _ = app.emit("stream:status", StreamStatusPayload { stream_id, status: "disconnected".to_string(), message: None });
                    return;
                }
                res = req_builder.send() => match res {
                    Ok(r) => r,
                    Err(e) => {
                        let _ = app.emit("stream:status", StreamStatusPayload { stream_id, status: "error".to_string(), message: Some(e.to_string()) });
                        return;
                    }
                }
            };

            if !response.status().is_success() {
                let _ = app.emit(
                    "stream:status",
                    StreamStatusPayload {
                        stream_id,
                        status: "error".to_string(),
                        message: Some(format!("HTTP {}", response.status())),
                    },
                );
                return;
            }

            let _ = app.emit(
                "stream:status",
                StreamStatusPayload {
                    stream_id: stream_id.clone(),
                    status: "connected".to_string(),
                    message: None,
                },
            );

            let mut byte_stream = response.bytes_stream();
            let mut buffer = String::new();
            let mut current_event = String::from("message");
            let mut current_id: Option<String> = None;
            let mut data_lines: Vec<String> = Vec::new();

            loop {
                let chunk_opt = tokio::select! {
                    _ = token.cancelled() => break,
                    next = byte_stream.next() => next,
                };

                let Some(chunk_res) = chunk_opt else {
                    break;
                };

                match chunk_res {
                    Ok(bytes) => {
                        let text = String::from_utf8_lossy(&bytes).to_string();
                        if mode == "http_stream" {
                            let _ = app.emit(
                                "stream:event",
                                StreamEventPayload {
                                    stream_id: stream_id.clone(),
                                    event_type: "chunk".to_string(),
                                    data: text,
                                    event_id: None,
                                    timestamp: Utc::now().to_rfc3339(),
                                },
                            );
                        } else {
                            buffer.push_str(&text.replace("\r\n", "\n"));
                            while let Some(pos) = buffer.find('\n') {
                                let line = buffer[..pos].to_string();
                                buffer = buffer[pos + 1..].to_string();
                                if line.is_empty() {
                                    if !data_lines.is_empty() {
                                        let _ = app.emit(
                                            "stream:event",
                                            StreamEventPayload {
                                                stream_id: stream_id.clone(),
                                                event_type: current_event.clone(),
                                                data: data_lines.join("\n"),
                                                event_id: current_id.clone(),
                                                timestamp: Utc::now().to_rfc3339(),
                                            },
                                        );
                                        current_event = String::from("message");
                                        current_id = None;
                                        data_lines.clear();
                                    }
                                } else if let Some(rest) = line.strip_prefix("data:") {
                                    data_lines.push(rest.trim_start().to_string());
                                } else if let Some(rest) = line.strip_prefix("event:") {
                                    current_event = rest.trim().to_string();
                                } else if let Some(rest) = line.strip_prefix("id:") {
                                    current_id = Some(rest.trim().to_string());
                                }
                            }
                        }
                    }
                    Err(e) => {
                        let _ = app.emit(
                            "stream:status",
                            StreamStatusPayload {
                                stream_id: stream_id.clone(),
                                status: "error".to_string(),
                                message: Some(e.to_string()),
                            },
                        );
                        return;
                    }
                }
            }

            let _ = app.emit(
                "stream:status",
                StreamStatusPayload {
                    stream_id,
                    status: "disconnected".to_string(),
                    message: None,
                },
            );
        });

        Ok(())
    }

    pub fn stop_stream(&self, stream_id: &str) -> bool {
        if let Ok(mut map) = self.tokens.lock() {
            if let Some(tok) = map.remove(stream_id) {
                tok.cancel();
                return true;
            }
        }
        false
    }
}
