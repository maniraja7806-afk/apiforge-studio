import React, { useEffect, useState } from 'react';
import { Plug, PlugZap, Send, Trash2 } from 'lucide-react';
import { tauriApi } from '../../services/tauri';
import { KeyValueItem } from '../../types';
import { KeyValueEditor } from '../../components/KeyValueEditor';

interface WsMsg {
  id: string;
  direction: 'incoming' | 'outgoing' | 'system';
  payload: string;
  timestamp: string;
}

export const WebSocketPanel: React.FC = () => {
  const [connectionId] = useState(() => crypto.randomUUID());
  const [url, setUrl] = useState('ws://127.0.0.1:4010/ws');
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const [statusMessage, setStatusMessage] = useState('');
  const [headers, setHeaders] = useState<KeyValueItem[]>([]);
  const [outgoing, setOutgoing] = useState('{"type":"ping","ts":1}');
  const [messages, setMessages] = useState<WsMsg[]>([]);
  const [showHeaders, setShowHeaders] = useState(false);

  useEffect(() => {
    let unlistenMsg: (() => void) | undefined;
    let unlistenStatus: (() => void) | undefined;

    void tauriApi
      .listenEvent<{ connectionId: string; direction: 'incoming' | 'outgoing' | 'system'; payload: string; timestamp: string }>(
        'ws:message',
        (ev) => {
          if (ev.connectionId === connectionId) {
            setMessages((m) => [{ id: crypto.randomUUID(), ...ev }, ...m]);
          }
        }
      )
      .then((fn) => {
        unlistenMsg = fn;
      });

    void tauriApi
      .listenEvent<{ connectionId: string; status: typeof status; message?: string }>(
        'ws:status',
        (ev) => {
          if (ev.connectionId === connectionId) {
            setStatus(ev.status);
            setStatusMessage(ev.message || '');
          }
        }
      )
      .then((fn) => {
        unlistenStatus = fn;
      });

    return () => {
      unlistenMsg?.();
      unlistenStatus?.();
      void tauriApi.wsDisconnect(connectionId);
    };
  }, [connectionId]);

  const handleConnect = async () => {
    setStatus('connecting');
    setStatusMessage('');
    try {
      await tauriApi.wsConnect(connectionId, url, headers);
    } catch (err) {
      setStatus('error');
      setStatusMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSend = async () => {
    if (!outgoing.trim() || status !== 'connected') return;
    await tauriApi.wsSend(connectionId, outgoing);
    setMessages((m) => [
      {
        id: crypto.randomUUID(),
        direction: 'outgoing',
        payload: outgoing,
        timestamp: new Date().toISOString(),
      },
      ...m,
    ]);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-forge-bg p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-forge-text">WebSocket Client</h2>
          <p className="text-xs text-forge-muted">
            Real bidirectional WebSocket client powered by Tokio Tungstenite.
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${
            status === 'connected'
              ? 'bg-emerald-500/20 text-emerald-400'
              : status === 'error'
                ? 'bg-red-500/20 text-red-400'
                : 'bg-forge-elevated text-forge-muted'
          }`}
        >
          {status}
        </span>
      </div>

      <div className="mb-3 flex items-center gap-2">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="ws://localhost:8080/ws or wss://..."
          className="h-9 flex-1 rounded-lg border border-forge-border bg-forge-surface px-3 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
        />
        <button
          type="button"
          onClick={() => setShowHeaders(!showHeaders)}
          className="h-9 rounded-lg border border-forge-border bg-forge-surface px-3 text-xs text-forge-text hover:bg-forge-hover"
        >
          Headers ({headers.filter((h) => h.enabled && h.key).length})
        </button>
        {status === 'connected' ? (
          <button
            type="button"
            onClick={() => void tauriApi.wsDisconnect(connectionId)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500"
          >
            <PlugZap className="h-3.5 w-3.5" />
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleConnect()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <Plug className="h-3.5 w-3.5" />
            Connect
          </button>
        )}
      </div>

      {statusMessage && (
        <div className="mb-3 rounded border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-300">
          {statusMessage}
        </div>
      )}

      {showHeaders && (
        <div className="mb-3 rounded-xl border border-forge-border bg-forge-surface p-3">
          <KeyValueEditor
            items={headers}
            onChange={setHeaders}
            keyPlaceholder="Handshake Header"
            valuePlaceholder="Value"
          />
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-2">
        {/* Composer */}
        <div className="flex flex-col gap-2 rounded-xl border border-forge-border bg-forge-surface p-3">
          <div className="flex items-center justify-between text-xs font-semibold text-forge-muted">
            <span>Message Composer</span>
            <button
              type="button"
              disabled={status !== 'connected'}
              onClick={() => void handleSend()}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              Send Message
            </button>
          </div>
          <textarea
            value={outgoing}
            onChange={(e) => setOutgoing(e.target.value)}
            className="min-h-0 flex-1 resize-none rounded-lg border border-forge-border bg-forge-bg p-3 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
          />
        </div>

        {/* Message Log */}
        <div className="flex flex-col gap-2 overflow-hidden rounded-xl border border-forge-border bg-forge-surface p-3">
          <div className="flex items-center justify-between text-xs font-semibold text-forge-muted">
            <span>Message History ({messages.length})</span>
            <button
              type="button"
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-forge-hover hover:text-forge-text"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-forge-border bg-forge-bg p-2 font-mono text-xs">
            {messages.length === 0 ? (
              <div className="flex h-full items-center justify-center font-sans text-forge-muted">
                No WebSocket messages yet.
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className="mb-1.5 rounded border border-forge-border/50 bg-forge-surface/60 p-2"
                >
                  <div className="mb-1 flex items-center justify-between text-[10px]">
                    <span
                      className={
                        m.direction === 'outgoing'
                          ? 'font-bold text-blue-400'
                          : 'font-bold text-emerald-400'
                      }
                    >
                      {m.direction === 'outgoing' ? '↑ SENT' : '↓ RECEIVED'}
                    </span>
                    <span className="text-forge-muted">
                      {new Date(m.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap break-all text-forge-text">{m.payload}</pre>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
