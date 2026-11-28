use std::collections::HashMap;
use std::sync::Mutex;

use chrono::Utc;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tokio::sync::mpsc;
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderName;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::Message;

use crate::models::KeyValueItem;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WsMessageEvent {
    pub connection_id: String,
    pub direction: String, // "incoming" | "outgoing" | "system"
    pub payload: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WsStatusEvent {
    pub connection_id: String,
    pub status: String, // "connecting" | "connected" | "disconnected" | "error"
    pub message: Option<String>,
}

struct WsHandle {
    tx: mpsc::UnboundedSender<WsCommand>,
}

enum WsCommand {
    Send(String),
    Close,
}

#[derive(Default)]
pub struct WebSocketManager {
    connections: Mutex<HashMap<String, WsHandle>>,
}

impl WebSocketManager {
    pub async fn connect(
        &self,
        app: AppHandle,
        connection_id: String,
        url: String,
        headers: Vec<KeyValueItem>,
    ) -> Result<(), String> {
        self.disconnect(&connection_id);

        let mut request = url
            .trim()
            .into_client_request()
            .map_err(|e| format!("Invalid WebSocket URL: {}", e))?;

        for h in headers {
            if h.enabled && !h.key.trim().is_empty() {
                if let (Ok(hn), Ok(hv)) = (
                    HeaderName::from_bytes(h.key.trim().as_bytes()),
                    HeaderValue::from_str(&h.value),
                ) {
                    request.headers_mut().insert(hn, hv);
                }
            }
        }

        let _ = app.emit(
            "ws:status",
            WsStatusEvent {
                connection_id: connection_id.clone(),
                status: "connecting".to_string(),
                message: None,
            },
        );

        let (ws_stream, _) = connect_async(request).await.map_err(|e| {
            let _ = app.emit(
                "ws:status",
                WsStatusEvent {
                    connection_id: connection_id.clone(),
                    status: "error".to_string(),
                    message: Some(e.to_string()),
                },
            );
            format!("WebSocket connection failed: {}", e)
        })?;

        let (mut write, mut read) = ws_stream.split();
        let (tx, mut rx) = mpsc::unbounded_channel::<WsCommand>();

        {
            let mut map = self.connections.lock().map_err(|e| e.to_string())?;
            map.insert(connection_id.clone(), WsHandle { tx });
        }

        let _ = app.emit(
            "ws:status",
            WsStatusEvent {
                connection_id: connection_id.clone(),
                status: "connected".to_string(),
                message: None,
            },
        );

        let conn_id_for_task = connection_id.clone();
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    cmd = rx.recv() => {
                        match cmd {
                            Some(WsCommand::Send(msg)) => {
                                if let Err(e) = write.send(Message::Text(msg.into())).await {
                                    let _ = app.emit("ws:status", WsStatusEvent {
                                        connection_id: conn_id_for_task.clone(),
                                        status: "error".to_string(),
                                        message: Some(e.to_string()),
                                    });
                                    break;
                                }
                            }
                            Some(WsCommand::Close) | None => {
                                let _ = write.send(Message::Close(None)).await;
                                break;
                            }
                        }
                    }
                    incoming = read.next() => {
                        match incoming {
                            Some(Ok(Message::Text(txt))) => {
                                let _ = app.emit("ws:message", WsMessageEvent {
                                    connection_id: conn_id_for_task.clone(),
                                    direction: "incoming".to_string(),
                                    payload: txt.to_string(),
                                    timestamp: Utc::now().to_rfc3339(),
                                });
                            }
                            Some(Ok(Message::Binary(bin))) => {
                                let _ = app.emit("ws:message", WsMessageEvent {
                                    connection_id: conn_id_for_task.clone(),
                                    direction: "incoming".to_string(),
                                    payload: format!("<binary {} bytes>", bin.len()),
                                    timestamp: Utc::now().to_rfc3339(),
                                });
                            }
                            Some(Ok(Message::Close(_))) | None => {
                                break;
                            }
                            Some(Ok(_)) => {}
                            Some(Err(e)) => {
                                let _ = app.emit("ws:status", WsStatusEvent {
                                    connection_id: conn_id_for_task.clone(),
                                    status: "error".to_string(),
                                    message: Some(e.to_string()),
                                });
                                break;
                            }
                        }
                    }
                }
            }

            let _ = app.emit(
                "ws:status",
                WsStatusEvent {
                    connection_id: conn_id_for_task,
                    status: "disconnected".to_string(),
                    message: None,
                },
            );
        });

        Ok(())
    }

    pub fn send(&self, connection_id: &str, message: String) -> Result<(), String> {
        let map = self.connections.lock().map_err(|e| e.to_string())?;
        let handle = map
            .get(connection_id)
            .ok_or_else(|| "WebSocket is not connected".to_string())?;
        handle
            .tx
            .send(WsCommand::Send(message))
            .map_err(|e| e.to_string())
    }

    pub fn disconnect(&self, connection_id: &str) -> bool {
        if let Ok(mut map) = self.connections.lock() {
            if let Some(handle) = map.remove(connection_id) {
                let _ = handle.tx.send(WsCommand::Close);
                return true;
            }
        }
        false
    }
}
