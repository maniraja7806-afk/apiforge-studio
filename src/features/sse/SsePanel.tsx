import React, { useEffect, useState } from 'react';
import { Radio, Square, Trash2 } from 'lucide-react';
import { tauriApi } from '../../services/tauri';
import { KeyValueItem } from '../../types';
import { KeyValueEditor } from '../../components/KeyValueEditor';

interface StreamEvent {
  id: string;
  eventType: string;
  data: string;
  eventId?: string | null;
  timestamp: string;
}

export const SsePanel: React.FC = () => {
  const [streamId] = useState(() => crypto.randomUUID());
  const [mode, setMode] = useState<'sse' | 'http_stream'>('sse');
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('http://127.0.0.1:4010/events');
  const [headers, setHeaders] = useState<KeyValueItem[]>([]);
  const [body, setBody] = useState('');
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const [statusMsg, setStatusMsg] = useState('');
  const [events, setEvents] = useState<StreamEvent[]>([]);

  useEffect(() => {
    let u1: (() => void) | undefined;
    let u2: (() => void) | undefined;

    void tauriApi
      .listenEvent<{ streamId: string; eventType: string; data: string; eventId?: string | null; timestamp: string }>(
        'stream:event',
        (ev) => {
          if (ev.streamId === streamId) {
            setEvents((prev) => [{ id: crypto.randomUUID(), ...ev }, ...prev]);
          }
        }
      )
      .then((fn) => {
        u1 = fn;
      });

    void tauriApi
      .listenEvent<{ streamId: string; status: typeof status; message?: string }>(
        'stream:status',
        (ev) => {
          if (ev.streamId === streamId) {
            setStatus(ev.status);
            setStatusMsg(ev.message || '');
          }
        }
      )
      .then((fn) => {
        u2 = fn;
      });

    return () => {
      u1?.();
      u2?.();
      void tauriApi.stopStream(streamId);
    };
  }, [streamId]);

  const handleConnect = async () => {
    setStatusMsg('');
    await tauriApi.startStream({
      streamId,
      url,
      method,
      headers,
      body: body.trim() ? body : null,
      mode,
      verifySsl: true,
    });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-forge-bg p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-forge-text">
            Server-Sent Events & HTTP Streaming
          </h2>
          <p className="text-xs text-forge-muted">
            Stream live SSE events or chunked HTTP responses with timestamps.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'sse' | 'http_stream')}
            className="h-8 rounded border border-forge-border bg-forge-surface px-2 text-forge-text"
          >
            <option value="sse">Server-Sent Events (SSE)</option>
            <option value="http_stream">HTTP Chunked Stream</option>
          </select>
          <span
            className={`rounded-full px-2.5 py-1 font-medium capitalize ${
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
      </div>

      <div className="mb-3 flex items-center gap-2">
        <select
          value={method}
          onChange={(e) => setMethod(e.target.value)}
          className="h-9 rounded-lg border border-forge-border bg-forge-surface px-2.5 font-mono text-xs font-bold text-emerald-400"
        >
          <option value="GET">GET</option>
          <option value="POST">POST</option>
        </select>
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://api.example.com/events"
          className="h-9 flex-1 rounded-lg border border-forge-border bg-forge-surface px-3 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
        />
        {status === 'connected' || status === 'connecting' ? (
          <button
            type="button"
            onClick={() => void tauriApi.stopStream(streamId)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500"
          >
            <Square className="h-3.5 w-3.5" />
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleConnect()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-cyan-600 px-4 text-xs font-semibold text-white hover:bg-cyan-500"
          >
            <Radio className="h-3.5 w-3.5" />
            Connect
          </button>
        )}
      </div>

      {statusMsg && (
        <div className="mb-3 rounded border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-300">
          {statusMsg}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="flex flex-col gap-3 overflow-auto rounded-xl border border-forge-border bg-forge-surface p-3">
          <div className="text-xs font-semibold text-forge-muted">Stream Headers</div>
          <KeyValueEditor items={headers} onChange={setHeaders} showDescription={false} />
          {method === 'POST' && (
            <>
              <div className="text-xs font-semibold text-forge-muted">Request Body</div>
              <textarea
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="rounded border border-forge-border bg-forge-bg p-2 font-mono text-xs outline-none"
              />
            </>
          )}
        </div>

        <div className="flex flex-col gap-2 overflow-hidden rounded-xl border border-forge-border bg-forge-surface p-3 lg:col-span-2">
          <div className="flex items-center justify-between text-xs font-semibold text-forge-muted">
            <span>Incoming Events ({events.length})</span>
            <button
              type="button"
              onClick={() => setEvents([])}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-forge-hover hover:text-forge-text"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-forge-border bg-forge-bg p-2 font-mono text-xs">
            {events.length === 0 ? (
              <div className="flex h-full items-center justify-center font-sans text-forge-muted">
                Waiting for stream events...
              </div>
            ) : (
              events.map((ev) => (
                <div
                  key={ev.id}
                  className="mb-2 rounded border border-forge-border/60 bg-forge-surface/60 p-2"
                >
                  <div className="mb-1 flex items-center justify-between text-[10px]">
                    <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-semibold text-cyan-300">
                      {ev.eventType}
                      {ev.eventId ? ` #${ev.eventId}` : ''}
                    </span>
                    <span className="text-forge-muted">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap break-all text-forge-text">{ev.data}</pre>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
