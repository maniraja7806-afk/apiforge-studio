import React, { useMemo, useState } from 'react';
import {
  Code2,
  Copy,
  FileUp,
  FolderPlus,
  Play,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { BodyMode, FormDataItem, RequestTabDraft } from '../../types';
import { KeyValueEditor } from '../../components/KeyValueEditor';
import { VariableInput } from '../../components/VariableInput';
import { AuthEditor } from '../authentication/AuthEditor';
import { ResponseViewer } from '../response-viewer/ResponseViewer';
import { generateCodeSnippet, SnippetLanguage } from '../../services/codegen';
import { buildResolvedExecutionPayload, collectScopedVariables } from '../../utils/variables';
import { formatJson } from '../../utils/jsonTools';
import { tauriApi } from '../../services/tauri';

const STANDARD_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

export const RequestBuilder: React.FC = () => {
  const {
    tabs,
    activeTabId,
    setActiveTab,
    openNewTab,
    closeTab,
    updateActiveTab,
    saveActiveTab,
    sendActiveRequest,
    cancelActiveRequest,
    collections,
    folders,
    environments,
    variables,
    activeWorkspaceId,
  } = useAppStore();

  const activeTab = tabs.find((t) => t.tabId === activeTabId) || tabs[0];
  const [customMethodMode, setCustomMethodMode] = useState(false);
  const [snippetOpen, setSnippetOpen] = useState(false);
  const [snippetLang, setSnippetLang] = useState<SnippetLanguage>('curl');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveColId, setSaveColId] = useState('');
  const [saveFolderId, setSaveFolderId] = useState<string>('');
  const [splitPercent, setSplitPercent] = useState(46);

  const activeEnv = environments.find((e) => e.workspaceId === activeWorkspaceId && e.isActive);
  const activeCol = collections.find((c) => c.id === activeTab?.collectionId);
  const activeFolder = folders.find((f) => f.id === activeTab?.folderId);

  const snippetText = useMemo(() => {
    if (!activeTab || !snippetOpen) return '';
    const scoped = collectScopedVariables({
      variables,
      workspaceId: activeWorkspaceId,
      activeEnvironmentId: activeEnv?.id,
      collection: activeCol,
    });
    const resolved = buildResolvedExecutionPayload(activeTab, scoped.map, activeCol, activeFolder);
    return generateCodeSnippet(resolved, snippetLang);
  }, [activeTab, snippetOpen, snippetLang, variables, activeWorkspaceId, activeEnv?.id, activeCol, activeFolder]);

  if (!activeTab) return null;

  const patchTab = (patch: Partial<RequestTabDraft>, dirty = true) => {
    updateActiveTab((t) => ({ ...t, ...patch, dirty: dirty ? true : t.dirty }));
  };

  const handleSaveClick = async () => {
    if (activeTab.savedRequestId || activeTab.collectionId) {
      await saveActiveTab();
      return;
    }
    const wsCols = collections.filter((c) => c.workspaceId === activeWorkspaceId);
    setSaveColId(wsCols[0]?.id || '');
    setSaveFolderId('');
    setSaveModalOpen(true);
  };

  const confirmSaveToCollection = async () => {
    await saveActiveTab(saveColId || undefined, saveFolderId || null);
    setSaveModalOpen(false);
  };

  const handlePickBinaryFile = async () => {
    const file = await tauriApi.pickOpenFile();
    if (file) {
      patchTab({ body: { ...activeTab.body, binaryFilePath: file } });
    }
  };

  const handlePickFormFile = async (rowId: string) => {
    const file = await tauriApi.pickOpenFile();
    if (file) {
      const next: FormDataItem[] = activeTab.body.formData.map((item) =>
        item.id === rowId ? { ...item, filePath: file, value: file.split(/[\\/]/).pop() || file } : item
      );
      patchTab({ body: { ...activeTab.body, formData: next } });
    }
  };

  const insertTestSnippet = (code: string) => {
    const sep = activeTab.testScript.trim() ? '\n\n' : '';
    patchTab({ testScript: `${activeTab.testScript}${sep}${code}` });
  };

  const wsCollections = collections.filter((c) => c.workspaceId === activeWorkspaceId);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-forge-bg">
      {/* Request Tab Strip */}
      <div className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-forge-border bg-forge-surface px-2">
        {tabs.map((tab) => {
          const isActive = tab.tabId === activeTab.tabId;
          return (
            <div
              key={tab.tabId}
              onClick={() => setActiveTab(tab.tabId)}
              className={`group flex h-7 max-w-[200px] shrink-0 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-xs transition-colors ${
                isActive
                  ? 'border-blue-500/40 bg-forge-elevated text-forge-text'
                  : 'border-transparent text-forge-muted hover:bg-forge-hover/50 hover:text-forge-text'
              }`}
            >
              <span className={`font-mono text-[10px] font-bold method-${tab.method}`}>
                {tab.method}
              </span>
              <span className="truncate">{tab.name || tab.url || 'Untitled'}</span>
              {tab.dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />}
              <button
                type="button"
                aria-label={`Close ${tab.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.tabId);
                }}
                className="ml-auto rounded p-0.5 opacity-60 hover:bg-forge-hover hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={openNewTab}
          title="New Request Tab (Ctrl+N)"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-forge-muted hover:bg-forge-hover hover:text-forge-text"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {/* Request Name + URL Bar */}
      <div className="flex flex-col gap-2 border-b border-forge-border bg-forge-surface/50 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <input
            value={activeTab.name}
            onChange={(e) => patchTab({ name: e.target.value })}
            placeholder="Request Name"
            className="w-72 rounded bg-transparent px-1.5 py-0.5 text-xs font-medium text-forge-text outline-none hover:bg-forge-elevated focus:bg-forge-elevated"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSnippetOpen(true)}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-forge-border bg-forge-elevated px-2.5 text-xs text-forge-text hover:bg-forge-hover"
            >
              <Code2 className="h-3.5 w-3.5 text-cyan-400" />
              Code
            </button>
            <button
              type="button"
              onClick={() => void handleSaveClick()}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-forge-border bg-forge-elevated px-2.5 text-xs text-forge-text hover:bg-forge-hover"
            >
              <Save className="h-3.5 w-3.5 text-blue-400" />
              Save
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Method selector + custom */}
          {customMethodMode || !STANDARD_METHODS.includes(activeTab.method) ? (
            <div className="flex items-center">
              <input
                aria-label="Custom HTTP method"
                value={activeTab.method}
                onChange={(e) => patchTab({ method: e.target.value.toUpperCase() })}
                placeholder="METHOD"
                className="h-9 w-24 rounded-l-lg border border-forge-border bg-forge-elevated px-2.5 font-mono text-xs font-bold text-amber-300 outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => {
                  setCustomMethodMode(false);
                  if (!STANDARD_METHODS.includes(activeTab.method)) patchTab({ method: 'GET' });
                }}
                title="Switch back to standard HTTP methods"
                className="h-9 rounded-r-lg border border-l-0 border-forge-border bg-forge-elevated px-1.5 text-xs text-forge-muted hover:text-forge-text"
              >
                ▾
              </button>
            </div>
          ) : (
            <select
              aria-label="HTTP Method"
              value={activeTab.method}
              onChange={(e) => {
                if (e.target.value === '__CUSTOM__') {
                  setCustomMethodMode(true);
                } else {
                  patchTab({ method: e.target.value });
                }
              }}
              className={`h-9 w-28 rounded-lg border border-forge-border bg-forge-elevated px-2.5 font-mono text-xs font-bold outline-none focus:border-blue-500 method-${activeTab.method}`}
            >
              {STANDARD_METHODS.map((m) => (
                <option key={m} value={m} className="bg-forge-surface text-forge-text">
                  {m}
                </option>
              ))}
              <option value="__CUSTOM__" className="bg-forge-surface text-amber-400">
                CUSTOM...
              </option>
            </select>
          )}

          {/* URL input */}
          <div className="flex-1">
            <VariableInput
              ariaLabel="Request URL"
              value={activeTab.url}
              onChange={(url) => patchTab({ url })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendActiveRequest();
                }
              }}
              placeholder="https://api.example.com/v1/users or {{baseUrl}}/api/users"
              className="h-9 w-full rounded-lg border border-forge-border bg-forge-bg px-3 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
            />
          </div>

          {/* Send / Cancel */}
          {activeTab.isSending ? (
            <button
              type="button"
              onClick={() => void cancelActiveRequest()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500"
            >
              <Square className="h-3.5 w-3.5" />
              Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void sendActiveRequest()}
              disabled={!activeTab.url.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Send
            </button>
          )}
        </div>
      </div>

      {/* Main Vertical Split: Request Config & Response Viewer */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Top half: Request Sub-tabs */}
        <div style={{ height: `${splitPercent}%` }} className="flex min-h-[180px] flex-col overflow-hidden">
          <div className="flex items-center gap-1 border-b border-forge-border bg-forge-surface px-3">
            {(
              [
                ['params', `Params (${activeTab.params.filter((p) => p.enabled && p.key).length})`],
                ['auth', 'Authorization'],
                ['headers', `Headers (${activeTab.headers.filter((h) => h.enabled && h.key).length})`],
                ['body', `Body${activeTab.body.mode !== 'none' ? ` (${activeTab.body.mode})` : ''}`],
                ['cookies', `Cookies (${activeTab.cookies.filter((c) => c.enabled && c.key).length})`],
                ['pre', 'Pre-request'],
                ['tests', 'Tests'],
                ['settings', 'Settings'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => patchTab({ activeSubTab: key }, false)}
                className={`border-b-2 px-2.5 py-2 text-xs font-medium transition-colors ${
                  activeTab.activeSubTab === key
                    ? 'border-blue-500 text-blue-400'
                    : 'border-transparent text-forge-muted hover:text-forge-text'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-auto p-3">
            {activeTab.activeSubTab === 'params' && (
              <KeyValueEditor
                items={activeTab.params}
                onChange={(params) => patchTab({ params })}
                keyPlaceholder="Query Param"
                valuePlaceholder="Value"
                emptyLabel="No query parameters. Click Add Row to append ?key=value pairs."
              />
            )}

            {activeTab.activeSubTab === 'auth' && (
              <AuthEditor
                auth={activeTab.auth}
                verifySsl={activeTab.settings.verifySsl}
                onChange={(auth) => patchTab({ auth })}
              />
            )}

            {activeTab.activeSubTab === 'headers' && (
              <KeyValueEditor
                items={activeTab.headers}
                onChange={(headers) => patchTab({ headers })}
                keyPlaceholder="Header Name"
                valuePlaceholder="Header Value"
                showSecretToggle
                emptyLabel="No request headers. Collection-level headers are merged automatically."
              />
            )}

            {activeTab.activeSubTab === 'cookies' && (
              <KeyValueEditor
                items={activeTab.cookies}
                onChange={(cookies) => patchTab({ cookies })}
                keyPlaceholder="Cookie Name"
                valuePlaceholder="Cookie Value"
                showSecretToggle
                emptyLabel="No custom cookies attached."
              />
            )}

            {activeTab.activeSubTab === 'body' && (
              <div className="flex h-full flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {(
                      [
                        ['none', 'None'],
                        ['json', 'JSON'],
                        ['text', 'Text'],
                        ['xml', 'XML'],
                        ['html', 'HTML'],
                        ['urlencoded', 'x-www-form-urlencoded'],
                        ['formdata', 'Multipart Form'],
                        ['binary', 'Binary File'],
                      ] as [BodyMode, string][]
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => patchTab({ body: { ...activeTab.body, mode } })}
                        className={`rounded-md border px-2.5 py-1 text-xs ${
                          activeTab.body.mode === mode
                            ? 'border-blue-500 bg-blue-500/15 font-medium text-blue-400'
                            : 'border-forge-border bg-forge-elevated text-forge-muted hover:text-forge-text'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {activeTab.body.mode === 'json' && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = formatJson(activeTab.body.raw);
                        if (res.ok) patchTab({ body: { ...activeTab.body, raw: res.formatted } });
                      }}
                      className="inline-flex items-center gap-1 rounded border border-forge-border bg-forge-elevated px-2.5 py-1 text-xs text-forge-text hover:bg-forge-hover"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      Format JSON
                    </button>
                  )}
                </div>

                {activeTab.body.mode === 'none' && (
                  <div className="rounded-lg border border-forge-border bg-forge-elevated/30 p-4 text-xs text-forge-muted">
                    This request does not send a body payload.
                  </div>
                )}

                {['json', 'text', 'xml', 'html'].includes(activeTab.body.mode) && (
                  <textarea
                    value={activeTab.body.raw}
                    onChange={(e) =>
                      patchTab({ body: { ...activeTab.body, raw: e.target.value } })
                    }
                    placeholder={
                      activeTab.body.mode === 'json'
                        ? '{\n  "key": "value"\n}'
                        : `Enter ${activeTab.body.mode.toUpperCase()} payload...`
                    }
                    className="min-h-[140px] flex-1 resize-none rounded-lg border border-forge-border bg-forge-surface p-3 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
                  />
                )}

                {activeTab.body.mode === 'urlencoded' && (
                  <KeyValueEditor
                    items={activeTab.body.urlEncoded}
                    onChange={(urlEncoded) =>
                      patchTab({ body: { ...activeTab.body, urlEncoded } })
                    }
                    keyPlaceholder="Field"
                    valuePlaceholder="Value"
                  />
                )}

                {activeTab.body.mode === 'formdata' && (
                  <div className="flex flex-col gap-2">
                    <div className="overflow-hidden rounded-lg border border-forge-border">
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-forge-border bg-forge-elevated text-left text-forge-muted">
                            <th className="w-10 px-2 py-1.5 text-center">On</th>
                            <th className="px-2 py-1.5">Key</th>
                            <th className="w-24 px-2 py-1.5">Type</th>
                            <th className="px-2 py-1.5">Value / File</th>
                            <th className="w-10 px-2 py-1.5"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeTab.body.formData.map((row) => (
                            <tr key={row.id} className="border-b border-forge-border/60">
                              <td className="px-2 py-1 text-center">
                                <input
                                  type="checkbox"
                                  checked={row.enabled}
                                  onChange={(e) =>
                                    patchTab({
                                      body: {
                                        ...activeTab.body,
                                        formData: activeTab.body.formData.map((r) =>
                                          r.id === row.id ? { ...r, enabled: e.target.checked } : r
                                        ),
                                      },
                                    })
                                  }
                                />
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  value={row.key}
                                  onChange={(e) =>
                                    patchTab({
                                      body: {
                                        ...activeTab.body,
                                        formData: activeTab.body.formData.map((r) =>
                                          r.id === row.id ? { ...r, key: e.target.value } : r
                                        ),
                                      },
                                    })
                                  }
                                  placeholder="field_name"
                                  className="w-full bg-transparent font-mono outline-none"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <select
                                  value={row.fieldType}
                                  onChange={(e) =>
                                    patchTab({
                                      body: {
                                        ...activeTab.body,
                                        formData: activeTab.body.formData.map((r) =>
                                          r.id === row.id
                                            ? { ...r, fieldType: e.target.value as 'text' | 'file' }
                                            : r
                                        ),
                                      },
                                    })
                                  }
                                  className="rounded border border-forge-border bg-forge-bg px-1.5 py-0.5 text-xs"
                                >
                                  <option value="text">Text</option>
                                  <option value="file">File</option>
                                </select>
                              </td>
                              <td className="px-2 py-1">
                                {row.fieldType === 'file' ? (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void handlePickFormFile(row.id)}
                                      className="inline-flex items-center gap-1 rounded border border-forge-border bg-forge-elevated px-2 py-0.5 text-xs hover:bg-forge-hover"
                                    >
                                      <FileUp className="h-3 w-3" />
                                      Choose File
                                    </button>
                                    <span className="truncate font-mono text-[11px] text-forge-muted">
                                      {row.filePath || 'No file selected'}
                                    </span>
                                  </div>
                                ) : (
                                  <input
                                    value={row.value}
                                    onChange={(e) =>
                                      patchTab({
                                        body: {
                                          ...activeTab.body,
                                          formData: activeTab.body.formData.map((r) =>
                                            r.id === row.id ? { ...r, value: e.target.value } : r
                                          ),
                                        },
                                      })
                                    }
                                    placeholder="value"
                                    className="w-full bg-transparent font-mono outline-none"
                                  />
                                )}
                              </td>
                              <td className="px-2 py-1 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    patchTab({
                                      body: {
                                        ...activeTab.body,
                                        formData: activeTab.body.formData.filter((r) => r.id !== row.id),
                                      },
                                    })
                                  }
                                  className="text-forge-muted hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          patchTab({
                            body: {
                              ...activeTab.body,
                              formData: [
                                ...activeTab.body.formData,
                                {
                                  id: crypto.randomUUID(),
                                  key: '',
                                  value: '',
                                  fieldType: 'text',
                                  filePath: '',
                                  enabled: true,
                                },
                              ],
                            },
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-forge-border bg-forge-elevated px-2.5 py-1 text-xs hover:bg-forge-hover"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Form Field
                      </button>
                    </div>
                  </div>
                )}

                {activeTab.body.mode === 'binary' && (
                  <div className="flex items-center gap-3 rounded-lg border border-forge-border bg-forge-surface p-4 text-xs">
                    <button
                      type="button"
                      onClick={() => void handlePickBinaryFile()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-500"
                    >
                      <FileUp className="h-3.5 w-3.5" />
                      Select Binary File
                    </button>
                    <span className="font-mono text-forge-muted">
                      {activeTab.body.binaryFilePath || 'No binary file selected'}
                    </span>
                  </div>
                )}
              </div>
            )}

            {activeTab.activeSubTab === 'pre' && (
              <div className="flex h-full flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-forge-muted">
                    Sandboxed JS executed before sending (no OS/FS/network access). Supports{' '}
                    <code>pm.environment</code>, <code>pm.request</code>, <code>console.log</code>.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      patchTab({
                        preRequestScript: `${activeTab.preRequestScript}${activeTab.preRequestScript ? '\n' : ''}pm.request.headers.upsert({ key: "X-Request-Id", value: String(Date.now()) });`,
                      })
                    }
                    className="rounded border border-forge-border bg-forge-elevated px-2 py-0.5 text-[11px] hover:bg-forge-hover"
                  >
                    + Add Header Snippet
                  </button>
                </div>
                {activeTab.lastPreScriptError && (
                  <div className="rounded border border-red-500/40 bg-red-500/10 p-2 font-mono text-xs text-red-300">
                    {activeTab.lastPreScriptError}
                  </div>
                )}
                <textarea
                  value={activeTab.preRequestScript}
                  onChange={(e) => patchTab({ preRequestScript: e.target.value })}
                  placeholder="// Example:\n// pm.environment.set('timestamp', Date.now());\n// pm.request.headers.upsert({ key: 'X-Trace', value: '123' });"
                  className="min-h-[130px] flex-1 resize-none rounded-lg border border-forge-border bg-forge-surface p-3 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
                />
              </div>
            )}

            {activeTab.activeSubTab === 'tests' && (
              <div className="flex h-full flex-col gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="mr-1 text-forge-muted">Snippets:</span>
                  <button
                    type="button"
                    onClick={() =>
                      insertTestSnippet(
                        `pm.test("Status code is 200", function () {\n  pm.expect(pm.response.code).to.equal(200);\n});`
                      )
                    }
                    className="rounded border border-forge-border bg-forge-elevated px-2 py-0.5 hover:bg-forge-hover"
                  >
                    Status 200
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertTestSnippet(
                        `pm.test("Response contains required property", function () {\n  const json = pm.response.json();\n  pm.expect(json).to.have.property("id");\n});`
                      )
                    }
                    className="rounded border border-forge-border bg-forge-elevated px-2 py-0.5 hover:bg-forge-hover"
                  >
                    Has Property
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertTestSnippet(
                        `pm.test("Response time is below 500ms", function () {\n  pm.expect(pm.response.responseTime).to.be.below(500);\n});`
                      )
                    }
                    className="rounded border border-forge-border bg-forge-elevated px-2 py-0.5 hover:bg-forge-hover"
                  >
                    Response Time &lt; 500ms
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertTestSnippet(
                        `pm.test("Content-Type header exists", function () {\n  pm.response.to.have.header("content-type");\n});`
                      )
                    }
                    className="rounded border border-forge-border bg-forge-elevated px-2 py-0.5 hover:bg-forge-hover"
                  >
                    Header Exists
                  </button>
                </div>
                {activeTab.lastTestScriptError && (
                  <div className="rounded border border-red-500/40 bg-red-500/10 p-2 font-mono text-xs text-red-300">
                    {activeTab.lastTestScriptError}
                  </div>
                )}
                <textarea
                  value={activeTab.testScript}
                  onChange={(e) => patchTab({ testScript: e.target.value })}
                  placeholder="// Write sandboxed pm.test() assertions..."
                  className="min-h-[130px] flex-1 resize-none rounded-lg border border-forge-border bg-forge-surface p-3 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
                />
              </div>
            )}

            {activeTab.activeSubTab === 'settings' && (
              <div className="grid max-w-xl gap-3 text-xs">
                <div className="flex items-center gap-3">
                  <label className="w-44 text-forge-muted">Request Timeout (ms)</label>
                  <input
                    type="number"
                    min={100}
                    max={300000}
                    value={activeTab.settings.timeoutMs}
                    onChange={(e) =>
                      patchTab({
                        settings: {
                          ...activeTab.settings,
                          timeoutMs: Number(e.target.value) || 30000,
                        },
                      })
                    }
                    className="h-8 w-36 rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-forge-text outline-none"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <label className="w-44 text-forge-muted">Follow Redirects</label>
                  <input
                    type="checkbox"
                    checked={activeTab.settings.followRedirects}
                    onChange={(e) =>
                      patchTab({
                        settings: { ...activeTab.settings, followRedirects: e.target.checked },
                      })
                    }
                    className="h-4 w-4 accent-blue-500"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <label className="w-44 text-forge-muted">Max Redirects</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={activeTab.settings.maxRedirects}
                    onChange={(e) =>
                      patchTab({
                        settings: {
                          ...activeTab.settings,
                          maxRedirects: Number(e.target.value) || 10,
                        },
                      })
                    }
                    className="h-8 w-28 rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-forge-text outline-none"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <label className="w-44 text-forge-muted">Verify SSL Certificates</label>
                  <input
                    type="checkbox"
                    checked={activeTab.settings.verifySsl}
                    onChange={(e) =>
                      patchTab({
                        settings: { ...activeTab.settings, verifySsl: e.target.checked },
                      })
                    }
                    className="h-4 w-4 accent-blue-500"
                  />
                  {!activeTab.settings.verifySsl && (
                    <span className="inline-flex items-center gap-1 text-amber-400">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Insecure mode enabled for testing only
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <label className="w-44 text-forge-muted">HTTP/SOCKS Proxy URL</label>
                  <VariableInput
                    value={activeTab.settings.proxyUrl}
                    onChange={(proxyUrl) =>
                      patchTab({ settings: { ...activeTab.settings, proxyUrl } })
                    }
                    placeholder="http://127.0.0.1:8888"
                    className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-forge-text outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Splitter handle */}
        <div className="flex h-2 shrink-0 items-center justify-center border-y border-forge-border bg-forge-surface">
          <div className="flex items-center gap-2 text-[10px] text-forge-muted">
            <button
              type="button"
              onClick={() => setSplitPercent((p) => Math.max(22, p - 8))}
              className="rounded px-1.5 hover:bg-forge-hover"
              title="Expand response panel"
            >
              ▲
            </button>
            <span>Response</span>
            <button
              type="button"
              onClick={() => setSplitPercent((p) => Math.min(75, p + 8))}
              className="rounded px-1.5 hover:bg-forge-hover"
              title="Expand request panel"
            >
              ▼
            </button>
          </div>
        </div>

        {/* Bottom half: Response Viewer */}
        <div className="min-h-0 flex-1 overflow-hidden">
          <ResponseViewer
            response={activeTab.lastResponse}
            previousResponse={activeTab.previousResponse}
            assertions={activeTab.lastAssertions}
            isSending={activeTab.isSending}
            onRetry={() => void sendActiveRequest()}
          />
        </div>
      </div>

      {/* Save Request Modal */}
      {saveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-forge-border bg-forge-surface p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <FolderPlus className="h-4 w-4 text-blue-400" />
                Save Request to Collection
              </h3>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="text-forge-muted hover:text-forge-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3 text-xs">
              <div>
                <label className="mb-1 block text-forge-muted">Request Name</label>
                <input
                  value={activeTab.name}
                  onChange={(e) => patchTab({ name: e.target.value })}
                  className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 text-forge-text outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-forge-muted">Collection</label>
                <select
                  value={saveColId}
                  onChange={(e) => {
                    setSaveColId(e.target.value);
                    setSaveFolderId('');
                  }}
                  className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 text-forge-text outline-none"
                >
                  {wsCollections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  {wsCollections.length === 0 && <option value="">Create "My Collection" automatically</option>}
                </select>
              </div>
              {saveColId && (
                <div>
                  <label className="mb-1 block text-forge-muted">Folder (Optional)</label>
                  <select
                    value={saveFolderId}
                    onChange={(e) => setSaveFolderId(e.target.value)}
                    className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 text-forge-text outline-none"
                  >
                    <option value="">Collection Root</option>
                    {folders
                      .filter((f) => f.collectionId === saveColId)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSaveModalOpen(false)}
                  className="rounded-md border border-forge-border px-3 py-1.5 text-forge-muted hover:bg-forge-hover"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void confirmSaveToCollection()}
                  className="rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-500"
                >
                  Save Request
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Code Snippet Modal */}
      {snippetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-forge-border bg-forge-surface p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Generate Code Snippet</h3>
              <button
                type="button"
                onClick={() => setSnippetOpen(false)}
                className="text-forge-muted hover:text-forge-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {(
                [
                  ['curl', 'cURL'],
                  ['fetch', 'JavaScript Fetch'],
                  ['axios', 'Axios'],
                  ['python', 'Python Requests'],
                  ['java', 'Java HttpClient'],
                  ['php', 'PHP cURL'],
                  ['go', 'Go net/http'],
                ] as [SnippetLanguage, string][]
              ).map(([lang, label]) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setSnippetLang(lang)}
                  className={`rounded-md px-2.5 py-1 text-xs ${
                    snippetLang === lang
                      ? 'bg-blue-600 font-medium text-white'
                      : 'border border-forge-border bg-forge-elevated text-forge-muted hover:text-forge-text'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <pre className="min-h-[220px] flex-1 overflow-auto rounded-lg border border-forge-border bg-forge-bg p-3 font-mono text-xs text-forge-text">
              {snippetText}
            </pre>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(snippetText)}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Snippet
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
