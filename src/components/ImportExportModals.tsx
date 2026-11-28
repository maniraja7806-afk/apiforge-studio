import React, { useState } from 'react';
import { Download, FileUp, Upload, X } from 'lucide-react';
import { useAppStore, createNewTabDraft } from '../stores/useAppStore';
import { parseImportPayload } from '../services/importers';
import {
  exportCollectionPostmanJson,
  exportEnvironmentJson,
  exportHistory,
  exportOpenApi,
  exportProjectJson,
} from '../services/exporters';
import { isTauriRuntime, tauriApi } from '../services/tauri';

export const ImportExportModals: React.FC = () => {
  const {
    importModalOpen,
    setImportModalOpen,
    exportModalOpen,
    setExportModalOpen,
    activeWorkspaceId,
    collections,
    folders,
    requests,
    environments,
    variables,
    history,
    applyImportedData,
    openTabDraft,
    getBundleSnapshot,
    settings,
  } = useAppStore();

  const [rawInput, setRawInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const [exportKind, setExportKind] = useState<
    'project' | 'collection' | 'environment' | 'openapi-json' | 'openapi-yaml' | 'history-json' | 'history-csv'
  >('project');
  const [exportTargetId, setExportTargetId] = useState('');

  const wsCols = collections.filter((c) => c.workspaceId === activeWorkspaceId);
  const wsEnvs = environments.filter((e) => e.workspaceId === activeWorkspaceId);

  const handleLoadFromFile = async () => {
    setImportError(null);
    if (isTauriRuntime()) {
      const path = await tauriApi.pickOpenFile([
        { name: 'API Specs & Collections', extensions: ['json', 'yaml', 'yml', 'txt', 'sh'] },
      ]);
      if (!path) return;
      try {
        const text = await tauriApi.readTextFile(path);
        setRawInput(text);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleBrowserFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRawInput(await file.text());
  };

  const handleRunImport = async () => {
    setImportError(null);
    setImportSuccess(null);
    try {
      const result = parseImportPayload(rawInput, activeWorkspaceId);
      if (result.kind === 'curl' && result.requests.length > 0) {
        const r = result.requests[0];
        openTabDraft({
          ...createNewTabDraft(settings),
          name: r.name,
          method: r.method,
          url: r.url,
          params: r.params,
          headers: r.headers,
          body: r.body,
          settings: r.settings,
        });
      } else {
        await applyImportedData({
          collections: result.collections,
          folders: result.folders,
          requests: result.requests,
          environments: result.environments,
          variables: result.variables,
        });
      }
      setImportSuccess(result.summary);
      setRawInput('');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExport = async () => {
    const bundle = getBundleSnapshot();
    const col = wsCols.find((c) => c.id === exportTargetId) || wsCols[0];
    const env = wsEnvs.find((e) => e.id === exportTargetId) || wsEnvs[0];

    let content = '';
    let defaultName = 'apiforge-export.json';

    if (exportKind === 'project') {
      content = exportProjectJson(bundle, activeWorkspaceId);
      defaultName = 'apiforge-project.json';
    } else if (exportKind === 'collection' && col) {
      content = exportCollectionPostmanJson(col, folders, requests);
      defaultName = `${col.name}.postman_collection.json`;
    } else if (exportKind === 'environment' && env) {
      content = exportEnvironmentJson(env, variables);
      defaultName = `${env.name}.environment.json`;
    } else if (exportKind === 'openapi-json' && col) {
      content = exportOpenApi(col, folders, requests, 'json');
      defaultName = `${col.name}.openapi.json`;
    } else if (exportKind === 'openapi-yaml' && col) {
      content = exportOpenApi(col, folders, requests, 'yaml');
      defaultName = `${col.name}.openapi.yaml`;
    } else if (exportKind === 'history-json') {
      content = exportHistory(
        history.filter((h) => h.workspaceId === activeWorkspaceId),
        'json'
      );
      defaultName = 'request-history.json';
    } else if (exportKind === 'history-csv') {
      content = exportHistory(
        history.filter((h) => h.workspaceId === activeWorkspaceId),
        'csv'
      );
      defaultName = 'request-history.csv';
    }

    if (isTauriRuntime()) {
      const path = await tauriApi.pickSaveFile(defaultName);
      if (path) {
        await tauriApi.writeTextFile(path, content);
        setExportModalOpen(false);
      }
    } else {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = defaultName;
      a.click();
      URL.revokeObjectURL(url);
      setExportModalOpen(false);
    }
  };

  return (
    <>
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col gap-3 rounded-xl border border-forge-border bg-forge-surface p-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Upload className="h-4 w-4 text-emerald-400" />
                Import API Definitions, Collections, Environments & cURL
              </h3>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="text-forge-muted hover:text-forge-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-forge-muted">
              Supports Postman Collection v2.1 JSON, OpenAPI 3.x / Swagger JSON or YAML, cURL
              commands, Environment JSON, and APIForge Project JSON.
            </p>
            <div className="flex items-center gap-2">
              {isTauriRuntime() ? (
                <button
                  type="button"
                  onClick={() => void handleLoadFromFile()}
                  className="inline-flex items-center gap-1.5 rounded border border-forge-border bg-forge-elevated px-3 py-1.5 hover:bg-forge-hover"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  Load From File
                </button>
              ) : (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-forge-border bg-forge-elevated px-3 py-1.5 hover:bg-forge-hover">
                  <FileUp className="h-3.5 w-3.5" />
                  Load From File
                  <input type="file" onChange={(e) => void handleBrowserFile(e)} className="hidden" />
                </label>
              )}
            </div>
            <textarea
              rows={10}
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="Paste Postman JSON, OpenAPI JSON/YAML, Environment JSON, APIForge Project JSON, or a cURL command..."
              className="rounded-lg border border-forge-border bg-forge-bg p-3 font-mono outline-none focus:border-blue-500"
            />
            {importError && (
              <div className="rounded border border-red-500/40 bg-red-500/10 p-2 text-red-300">
                {importError}
              </div>
            )}
            {importSuccess && (
              <div className="rounded border border-emerald-500/40 bg-emerald-500/10 p-2 text-emerald-300">
                {importSuccess}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="rounded border border-forge-border px-3 py-1.5 text-forge-muted"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleRunImport()}
                className="rounded bg-emerald-600 px-4 py-1.5 font-medium text-white hover:bg-emerald-500"
              >
                Validate & Import
              </button>
            </div>
          </div>
        </div>
      )}

      {exportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex w-full max-w-md flex-col gap-3 rounded-xl border border-forge-border bg-forge-surface p-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Download className="h-4 w-4 text-cyan-400" />
                Export Workspace Data
              </h3>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="text-forge-muted hover:text-forge-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-forge-muted">
              Secret variables and sensitive credentials are automatically stripped before export.
            </p>
            <div>
              <label className="mb-1 block text-forge-muted">Export Format</label>
              <select
                value={exportKind}
                onChange={(e) => setExportKind(e.target.value as typeof exportKind)}
                className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 text-forge-text"
              >
                <option value="project">APIForge Project (.json)</option>
                <option value="collection">Collection — Postman v2.1 (.json)</option>
                <option value="environment">Environment (.json)</option>
                <option value="openapi-json">OpenAPI 3.0 Document (.json)</option>
                <option value="openapi-yaml">OpenAPI 3.0 Document (.yaml)</option>
                <option value="history-json">Request History (.json)</option>
                <option value="history-csv">Request History (.csv)</option>
              </select>
            </div>

            {['collection', 'openapi-json', 'openapi-yaml'].includes(exportKind) && (
              <div>
                <label className="mb-1 block text-forge-muted">Collection</label>
                <select
                  value={exportTargetId || wsCols[0]?.id || ''}
                  onChange={(e) => setExportTargetId(e.target.value)}
                  className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 text-forge-text"
                >
                  {wsCols.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {exportKind === 'environment' && (
              <div>
                <label className="mb-1 block text-forge-muted">Environment</label>
                <select
                  value={exportTargetId || wsEnvs[0]?.id || ''}
                  onChange={(e) => setExportTargetId(e.target.value)}
                  className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 text-forge-text"
                >
                  {wsEnvs.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="rounded border border-forge-border px-3 py-1.5 text-forge-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleExport()}
                className="rounded bg-blue-600 px-4 py-1.5 font-medium text-white hover:bg-blue-500"
              >
                Export File
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
