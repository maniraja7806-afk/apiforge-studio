import React, { useState } from 'react';
import { Play, Plus, RefreshCw, Server, Square, Trash2 } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { MockRoute } from '../../types';
import { KeyValueEditor } from '../../components/KeyValueEditor';

export const MockServerPanel: React.FC = () => {
  const {
    activeWorkspaceId,
    mockServers,
    mockRoutes,
    mockLogs,
    createMockServer,
    deleteMockServer,
    upsertMockRoute,
    deleteMockRoute,
    startMockServer,
    stopMockServer,
    refreshMockLogs,
    clearMockLogs,
  } = useAppStore();

  const wsServers = mockServers.filter((s) => s.workspaceId === activeWorkspaceId);
  const [selectedServerId, setSelectedServerId] = useState(wsServers[0]?.id || '');
  const [newName, setNewName] = useState('');
  const [newPort, setNewPort] = useState(4010);
  const [editingRoute, setEditingRoute] = useState<MockRoute | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const activeServer = wsServers.find((s) => s.id === selectedServerId) || wsServers[0];
  const serverRoutes = mockRoutes
    .filter((r) => r.serverId === activeServer?.id)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const serverLogs = mockLogs.filter((l) => l.serverId === activeServer?.id);

  const handleToggleServer = async () => {
    if (!activeServer) return;
    setStatusError(null);
    try {
      if (activeServer.isRunning) {
        await stopMockServer(activeServer.id);
      } else {
        await startMockServer(activeServer.id);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRestartServer = async () => {
    if (!activeServer) return;
    setStatusError(null);
    try {
      await stopMockServer(activeServer.id);
      await startMockServer(activeServer.id);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleNewRoute = () => {
    if (!activeServer) return;
    setEditingRoute({
      id: crypto.randomUUID(),
      serverId: activeServer.id,
      method: 'GET',
      path: '/api/example',
      statusCode: 200,
      headers: [],
      body: '{\n  "ok": true\n}',
      contentType: 'application/json',
      delayMs: 0,
      enabled: true,
      sortOrder: serverRoutes.length,
    });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-forge-bg p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-forge-text">Local Mock API Servers</h2>
          <p className="text-xs text-forge-muted">
            Self-hosted Axum HTTP mock servers running locally on 127.0.0.1 with zero external
            hosting required.
          </p>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const created = await createMockServer(newName || 'Local Mock API', newPort);
            setSelectedServerId(created.id);
            setNewName('');
          }}
          className="flex items-center gap-1.5 text-xs"
        >
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Server name"
            className="h-8 w-36 rounded border border-forge-border bg-forge-surface px-2 outline-none"
          />
          <input
            type="number"
            min={1024}
            max={65535}
            value={newPort}
            onChange={(e) => setNewPort(Number(e.target.value) || 4010)}
            className="h-8 w-20 rounded border border-forge-border bg-forge-surface px-2 font-mono outline-none"
          />
          <button
            type="submit"
            className="inline-flex h-8 items-center gap-1 rounded bg-blue-600 px-3 font-medium text-white hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" />
            New Server
          </button>
        </form>
      </div>

      {statusError && (
        <div className="mb-3 rounded border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-300">
          {statusError}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-4">
        {/* Server list */}
        <div className="flex flex-col gap-1.5 rounded-xl border border-forge-border bg-forge-surface p-3 text-xs">
          <div className="mb-1 font-semibold text-forge-muted">Servers</div>
          {wsServers.map((srv) => (
            <div
              key={srv.id}
              onClick={() => setSelectedServerId(srv.id)}
              className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 ${
                activeServer?.id === srv.id
                  ? 'bg-blue-500/15 text-blue-300'
                  : 'hover:bg-forge-hover/60'
              }`}
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-forge-text">{srv.name}</div>
                <div className="font-mono text-[11px] text-forge-muted">
                  http://127.0.0.1:{srv.port}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    srv.isRunning ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteMockServer(srv.id);
                  }}
                  className="text-forge-muted hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Routes & Inspector */}
        {activeServer ? (
          <div className="flex flex-col gap-3 overflow-hidden lg:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-forge-border bg-forge-surface p-3 text-xs">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-blue-400" />
                <span className="font-semibold text-forge-text">{activeServer.name}</span>
                <code className="rounded bg-forge-bg px-2 py-0.5 text-cyan-300">
                  http://127.0.0.1:{activeServer.port}
                </code>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    activeServer.isRunning
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-forge-elevated text-forge-muted'
                  }`}
                >
                  {activeServer.isRunning ? 'RUNNING' : 'STOPPED'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleToggleServer()}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-medium text-white ${
                    activeServer.isRunning
                      ? 'bg-red-600 hover:bg-red-500'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {activeServer.isRunning ? (
                    <>
                      <Square className="h-3 w-3" /> Stop
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3 fill-current" /> Start
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleRestartServer()}
                  className="inline-flex items-center gap-1 rounded-md border border-forge-border bg-forge-elevated px-2.5 py-1.5 hover:bg-forge-hover"
                >
                  <RefreshCw className="h-3 w-3" />
                  Restart
                </button>
                <button
                  type="button"
                  onClick={handleNewRoute}
                  className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-500"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Route
                </button>
              </div>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-2">
              {/* Routes */}
              <div className="flex flex-col overflow-hidden rounded-xl border border-forge-border bg-forge-surface p-3 text-xs">
                <div className="mb-2 font-semibold text-forge-muted">
                  Mock Routes ({serverRoutes.length})
                </div>
                <div className="min-h-0 flex-1 overflow-auto">
                  {serverRoutes.map((rt) => (
                    <div
                      key={rt.id}
                      onClick={() => setEditingRoute(structuredClone(rt))}
                      className="mb-1.5 flex cursor-pointer items-center justify-between rounded-lg border border-forge-border/60 bg-forge-bg px-2.5 py-2 hover:border-blue-500/50"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={rt.enabled}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            void upsertMockRoute({ ...rt, enabled: e.target.checked })
                          }
                        />
                        <span className={`font-mono font-bold method-${rt.method}`}>
                          {rt.method}
                        </span>
                        <span className="truncate font-mono text-forge-text">{rt.path}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-forge-elevated px-1.5 py-0.5 font-mono text-[11px] text-emerald-400">
                          {rt.statusCode}
                        </span>
                        {rt.delayMs > 0 && (
                          <span className="text-[10px] text-forge-muted">{rt.delayMs}ms</span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void deleteMockRoute(activeServer.id, rt.id);
                          }}
                          className="text-forge-muted hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Incoming Request Inspector */}
              <div className="flex flex-col overflow-hidden rounded-xl border border-forge-border bg-forge-surface p-3 text-xs">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-forge-muted">
                    Incoming Mock Requests ({serverLogs.length})
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => void refreshMockLogs(activeServer.id)}
                      className="rounded px-2 py-0.5 text-forge-muted hover:bg-forge-hover hover:text-forge-text"
                    >
                      Refresh
                    </button>
                    <button
                      type="button"
                      onClick={() => void clearMockLogs(activeServer.id)}
                      className="rounded px-2 py-0.5 text-forge-muted hover:bg-forge-hover hover:text-forge-text"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-auto font-mono">
                  {serverLogs.length === 0 ? (
                    <div className="flex h-full items-center justify-center font-sans text-forge-muted">
                      No requests received by this mock server yet.
                    </div>
                  ) : (
                    serverLogs.map((l) => (
                      <div
                        key={l.id}
                        className="mb-1.5 rounded border border-forge-border/60 bg-forge-bg p-2"
                      >
                        <div className="flex items-center justify-between">
                          <span>
                            <strong className={`method-${l.method}`}>{l.method}</strong> {l.path}
                            {l.query ? `?${l.query}` : ''}
                          </span>
                          <span className="text-emerald-400">{l.statusCode}</span>
                        </div>
                        {l.body && (
                          <pre className="mt-1 whitespace-pre-wrap text-[11px] text-forge-muted">
                            {l.body}
                          </pre>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Route Editor Modal */}
      {editingRoute && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col gap-3 overflow-auto rounded-xl border border-forge-border bg-forge-surface p-4 text-xs shadow-2xl">
            <h3 className="text-sm font-semibold">Configure Mock Route</h3>
            <div className="grid grid-cols-4 gap-2">
              <select
                value={editingRoute.method}
                onChange={(e) => setEditingRoute({ ...editingRoute, method: e.target.value })}
                className="h-8 rounded border border-forge-border bg-forge-bg px-2 font-mono font-bold"
              >
                {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', '*'].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                value={editingRoute.path}
                onChange={(e) => setEditingRoute({ ...editingRoute, path: e.target.value })}
                placeholder="/api/users/:id"
                className="col-span-2 h-8 rounded border border-forge-border bg-forge-bg px-2.5 font-mono outline-none"
              />
              <input
                type="number"
                value={editingRoute.statusCode}
                onChange={(e) =>
                  setEditingRoute({ ...editingRoute, statusCode: Number(e.target.value) || 200 })
                }
                placeholder="200"
                className="h-8 rounded border border-forge-border bg-forge-bg px-2.5 font-mono outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-forge-muted">Content-Type</label>
                <select
                  value={editingRoute.contentType}
                  onChange={(e) =>
                    setEditingRoute({ ...editingRoute, contentType: e.target.value })
                  }
                  className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2"
                >
                  <option value="application/json">application/json</option>
                  <option value="text/plain">text/plain</option>
                  <option value="application/xml">application/xml</option>
                  <option value="text/html">text/html</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-forge-muted">Response Delay (ms)</label>
                <input
                  type="number"
                  min={0}
                  value={editingRoute.delayMs}
                  onChange={(e) =>
                    setEditingRoute({ ...editingRoute, delayMs: Number(e.target.value) || 0 })
                  }
                  className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2.5 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-forge-muted">Response Headers</label>
              <KeyValueEditor
                items={editingRoute.headers}
                onChange={(headers) => setEditingRoute({ ...editingRoute, headers })}
                showDescription={false}
              />
            </div>

            <div>
              <label className="mb-1 block text-forge-muted">Response Body</label>
              <textarea
                rows={7}
                value={editingRoute.body}
                onChange={(e) => setEditingRoute({ ...editingRoute, body: e.target.value })}
                className="w-full rounded border border-forge-border bg-forge-bg p-2.5 font-mono outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRoute(null)}
                className="rounded border border-forge-border px-3 py-1.5 text-forge-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await upsertMockRoute(editingRoute);
                  setEditingRoute(null);
                }}
                className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white"
              >
                Save Route
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
