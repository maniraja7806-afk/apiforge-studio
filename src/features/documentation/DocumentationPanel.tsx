import React, { useMemo, useState } from 'react';
import { BookOpen, Download, FileCode2, Plus } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { exportOpenApi } from '../../services/exporters';
import { isTauriRuntime, tauriApi } from '../../services/tauri';

export const DocumentationPanel: React.FC = () => {
  const {
    activeWorkspaceId,
    collections,
    folders,
    requests,
    documentationGroups,
    upsertDocumentationGroup,
  } = useAppStore();

  const wsCols = collections.filter((c) => c.workspaceId === activeWorkspaceId);
  const [selectedColId, setSelectedColId] = useState(wsCols[0]?.id || '');
  const [baseUrl, setBaseUrl] = useState('https://api.example.com');
  const [authNotes, setAuthNotes] = useState('Use Bearer token or API Key authentication.');
  const [version, setVersion] = useState('1.0.0');
  const [viewMode, setViewMode] = useState<'preview' | 'openapi-json' | 'openapi-yaml'>('preview');

  const activeCol = wsCols.find((c) => c.id === selectedColId) || wsCols[0];
  const colFolders = folders.filter((f) => f.collectionId === activeCol?.id);
  const colRequests = requests.filter((r) => r.collectionId === activeCol?.id);

  const openApiJson = useMemo(() => {
    if (!activeCol) return '{}';
    return exportOpenApi(activeCol, colFolders, colRequests, 'json', baseUrl);
  }, [activeCol, colFolders, colRequests, baseUrl]);

  const openApiYaml = useMemo(() => {
    if (!activeCol) return '';
    return exportOpenApi(activeCol, colFolders, colRequests, 'yaml', baseUrl);
  }, [activeCol, colFolders, colRequests, baseUrl]);

  const handleExport = async (format: 'json' | 'yaml') => {
    if (!activeCol) return;
    const text = format === 'json' ? openApiJson : openApiYaml;
    if (isTauriRuntime()) {
      const path = await tauriApi.pickSaveFile(`${activeCol.name}-openapi.${format}`);
      if (path) await tauriApi.writeTextFile(path, text);
    }
  };

  const handleSaveDocSnapshot = async () => {
    if (!activeCol) return;
    const ts = new Date().toISOString();
    await upsertDocumentationGroup({
      id: documentationGroups.find((d) => d.collectionId === activeCol.id)?.id || crypto.randomUUID(),
      workspaceId: activeWorkspaceId,
      collectionId: activeCol.id,
      name: activeCol.name,
      description: activeCol.description,
      version,
      baseUrl,
      authNotes,
      specJson: openApiJson,
      createdAt: ts,
      updatedAt: ts,
    });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-forge-bg p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-forge-text">API Documentation & OpenAPI</h2>
          <p className="text-xs text-forge-muted">
            Auto-generate interactive API documentation and OpenAPI 3.0 JSON/YAML specifications from
            collections.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => void handleSaveDocSnapshot()}
            className="inline-flex items-center gap-1 rounded-md border border-forge-border bg-forge-surface px-2.5 py-1.5 hover:bg-forge-hover"
          >
            <Plus className="h-3.5 w-3.5 text-blue-400" />
            Save Doc Group
          </button>
          <button
            type="button"
            onClick={() => void handleExport('json')}
            className="inline-flex items-center gap-1 rounded-md border border-forge-border bg-forge-surface px-2.5 py-1.5 hover:bg-forge-hover"
          >
            <Download className="h-3.5 w-3.5" />
            OpenAPI JSON
          </button>
          <button
            type="button"
            onClick={() => void handleExport('yaml')}
            className="inline-flex items-center gap-1 rounded-md border border-forge-border bg-forge-surface px-2.5 py-1.5 hover:bg-forge-hover"
          >
            <Download className="h-3.5 w-3.5" />
            OpenAPI YAML
          </button>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-1 gap-2 rounded-xl border border-forge-border bg-forge-surface p-3 text-xs md:grid-cols-4">
        <div>
          <label className="mb-1 block text-forge-muted">Collection</label>
          <select
            value={activeCol?.id || ''}
            onChange={(e) => setSelectedColId(e.target.value)}
            className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 text-forge-text"
          >
            {wsCols.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-forge-muted">Base Server URL</label>
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 font-mono text-forge-text"
          />
        </div>
        <div>
          <label className="mb-1 block text-forge-muted">API Version</label>
          <input
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 font-mono text-forge-text"
          />
        </div>
        <div>
          <label className="mb-1 block text-forge-muted">View Mode</label>
          <div className="flex gap-1">
            {(
              [
                ['preview', 'Preview'],
                ['openapi-json', 'JSON'],
                ['openapi-yaml', 'YAML'],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`h-8 flex-1 rounded px-2 ${
                  viewMode === m
                    ? 'bg-blue-600 font-medium text-white'
                    : 'border border-forge-border bg-forge-bg text-forge-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-forge-border bg-forge-surface p-4">
        {!activeCol ? (
          <div className="flex h-full items-center justify-center text-xs text-forge-muted">
            Select or import a collection to preview API documentation.
          </div>
        ) : viewMode === 'preview' ? (
          <div className="mx-auto max-w-4xl space-y-6">
            <div className="border-b border-forge-border pb-4">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-blue-400" />
                <h1 className="text-xl font-bold text-forge-text">{activeCol.name}</h1>
                <span className="rounded bg-blue-500/15 px-2 py-0.5 font-mono text-xs text-blue-400">
                  v{version}
                </span>
              </div>
              <p className="mt-2 text-xs text-forge-muted">
                {activeCol.description || 'API Reference generated from collection endpoints.'}
              </p>
              <div className="mt-3 rounded-lg border border-forge-border bg-forge-bg p-3 text-xs">
                <div className="font-semibold text-forge-text">Base URL & Authentication</div>
                <div className="mt-1 font-mono text-cyan-300">{baseUrl}</div>
                <textarea
                  rows={2}
                  value={authNotes}
                  onChange={(e) => setAuthNotes(e.target.value)}
                  className="mt-2 w-full rounded border border-forge-border bg-forge-surface p-2 text-xs text-forge-muted outline-none"
                />
              </div>
            </div>

            {colRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-xl border border-forge-border bg-forge-bg p-4 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`rounded bg-forge-elevated px-2 py-0.5 font-mono font-bold method-${req.method}`}
                  >
                    {req.method}
                  </span>
                  <span className="font-semibold text-forge-text">{req.name}</span>
                  <code className="ml-auto text-forge-muted">{req.url}</code>
                </div>
                {req.description && <p className="mt-2 text-forge-muted">{req.description}</p>}

                {req.params.length > 0 && (
                  <div className="mt-3">
                    <div className="mb-1 font-semibold text-forge-muted">Query Parameters</div>
                    <div className="rounded border border-forge-border/60 p-2 font-mono">
                      {req.params.map((p) => (
                        <div key={p.id} className="flex justify-between py-0.5">
                          <span className="text-sky-300">{p.key}</span>
                          <span className="text-forge-muted">
                            example: {p.value || '""'} {p.description ? `— ${p.description}` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {req.body.mode !== 'none' && req.body.raw && (
                  <div className="mt-3">
                    <div className="mb-1 flex items-center gap-1 font-semibold text-forge-muted">
                      <FileCode2 className="h-3.5 w-3.5" />
                      Example Request Body ({req.body.mode})
                    </div>
                    <pre className="overflow-auto rounded border border-forge-border bg-forge-surface p-2.5 font-mono text-[11px]">
                      {req.body.raw}
                    </pre>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <pre className="font-mono text-xs text-forge-text">
            {viewMode === 'openapi-json' ? openApiJson : openApiYaml}
          </pre>
        )}
      </div>
    </div>
  );
};
