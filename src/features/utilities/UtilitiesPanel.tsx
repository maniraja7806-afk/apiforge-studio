import React, { useState } from 'react';
import { CheckCircle2, Copy, RefreshCw, Wrench, XCircle } from 'lucide-react';
import {
  decodeJwt,
  evaluateJsonPath,
  formatJson,
  HTTP_STATUS_REFERENCE,
  jsonToTypeScript,
  minifyJson,
} from '../../utils/jsonTools';
import { parseCurlCommand } from '../../services/importers';
import { useAppStore, createNewTabDraft } from '../../stores/useAppStore';

type UtilityTool =
  | 'json'
  | 'ts'
  | 'jwt'
  | 'url'
  | 'base64'
  | 'uuid'
  | 'timestamp'
  | 'status'
  | 'curl'
  | 'jsonpath';

export const UtilitiesPanel: React.FC = () => {
  const { openTabDraft, settings } = useAppStore();
  const [tool, setTool] = useState<UtilityTool>('json');
  const [input, setInput] = useState('{\n  "id": 1,\n  "user": { "name": "Ada", "roles": ["admin"] }\n}');
  const [output, setOutput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [jsonPathExpr, setJsonPathExpr] = useState('$.user.roles[0]');
  const [statusQuery, setStatusQuery] = useState('');
  const [timestampInput, setTimestampInput] = useState(String(Math.floor(Date.now() / 1000)));
  const [uuids, setUuids] = useState<string[]>(() => [crypto.randomUUID()]);

  const runJsonFormat = (minify = false) => {
    setError(null);
    const res = minify ? minifyJson(input) : formatJson(input);
    if (res.ok) setOutput(res.formatted);
    else setError(res.error || 'Invalid JSON');
  };

  const runJsonToTs = () => {
    setError(null);
    try {
      setOutput(jsonToTypeScript(input, 'ApiResponse'));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const runJwtDecode = () => {
    setError(null);
    try {
      setOutput(JSON.stringify(decodeJwt(input), null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const runJsonPath = () => {
    setError(null);
    try {
      const parsed = JSON.parse(input);
      const val = evaluateJsonPath(parsed, jsonPathExpr);
      setOutput(JSON.stringify(val, null, 2) ?? 'undefined');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const runCurlOpen = () => {
    setError(null);
    try {
      const req = parseCurlCommand(input, '');
      const draft = {
        ...createNewTabDraft(settings),
        name: req.name,
        method: req.method,
        url: req.url,
        params: req.params,
        headers: req.headers,
        body: req.body,
        settings: req.settings,
      };
      openTabDraft(draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const parsedTs = Number(timestampInput);
  const tsMillis = timestampInput.length > 11 ? parsedTs : parsedTs * 1000;
  const tsValid = !Number.isNaN(tsMillis) && Number.isFinite(tsMillis);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-forge-bg p-4">
      <div className="mb-3 flex items-center gap-2">
        <Wrench className="h-4 w-4 text-blue-400" />
        <h2 className="text-base font-semibold text-forge-text">Developer Utilities</h2>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-4">
        <div className="flex flex-col gap-1 rounded-xl border border-forge-border bg-forge-surface p-2 text-xs">
          {(
            [
              ['json', 'JSON Formatter & Validator'],
              ['ts', 'JSON to TypeScript'],
              ['jsonpath', 'JSONPath Explorer'],
              ['jwt', 'JWT Decoder'],
              ['url', 'URL Encoder / Decoder'],
              ['base64', 'Base64 Encoder / Decoder'],
              ['uuid', 'UUID v4 Generator'],
              ['timestamp', 'Timestamp Converter'],
              ['status', 'HTTP Status Reference'],
              ['curl', 'cURL Command Importer'],
            ] as [UtilityTool, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTool(id);
                setError(null);
              }}
              className={`rounded-lg px-3 py-2 text-left ${
                tool === id
                  ? 'bg-blue-600/20 font-medium text-blue-400'
                  : 'text-forge-text hover:bg-forge-hover'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 overflow-auto rounded-xl border border-forge-border bg-forge-surface p-4 text-xs lg:col-span-3">
          {error && (
            <div className="flex items-center gap-2 rounded border border-red-500/40 bg-red-500/10 p-2 text-red-300">
              <XCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {tool === 'uuid' && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setUuids(Array.from({ length: 5 }, () => crypto.randomUUID()))
                  }
                  className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 font-medium text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Generate 5 UUIDs
                </button>
              </div>
              <div className="space-y-1.5 font-mono">
                {uuids.map((u) => (
                  <div
                    key={u}
                    className="flex items-center justify-between rounded border border-forge-border bg-forge-bg px-3 py-2"
                  >
                    <span>{u}</span>
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard.writeText(u)}
                      className="text-forge-muted hover:text-forge-text"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tool === 'timestamp' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  value={timestampInput}
                  onChange={(e) => setTimestampInput(e.target.value)}
                  className="h-8 w-60 rounded border border-forge-border bg-forge-bg px-2.5 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setTimestampInput(String(Math.floor(Date.now() / 1000)))}
                  className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white"
                >
                  Now (Unix s)
                </button>
              </div>
              {tsValid && (
                <div className="space-y-1 rounded-lg border border-forge-border bg-forge-bg p-3 font-mono">
                  <div>ISO 8601: {new Date(tsMillis).toISOString()}</div>
                  <div>UTC: {new Date(tsMillis).toUTCString()}</div>
                  <div>Local: {new Date(tsMillis).toLocaleString()}</div>
                  <div>Unix ms: {tsMillis}</div>
                </div>
              )}
            </div>
          )}

          {tool === 'status' && (
            <div className="flex h-full flex-col gap-2">
              <input
                value={statusQuery}
                onChange={(e) => setStatusQuery(e.target.value)}
                placeholder="Search HTTP status code or description..."
                className="h-8 rounded border border-forge-border bg-forge-bg px-3 outline-none"
              />
              <div className="overflow-auto rounded border border-forge-border bg-forge-bg">
                <table className="w-full border-collapse text-left">
                  <tbody>
                    {HTTP_STATUS_REFERENCE.filter(
                      (s) =>
                        !statusQuery.trim() ||
                        String(s.code).includes(statusQuery) ||
                        s.title.toLowerCase().includes(statusQuery.toLowerCase()) ||
                        s.description.toLowerCase().includes(statusQuery.toLowerCase())
                    ).map((s) => (
                      <tr key={s.code} className="border-b border-forge-border/50">
                        <td className="px-3 py-2 font-mono font-bold text-blue-400">{s.code}</td>
                        <td className="px-3 py-2 font-semibold">{s.title}</td>
                        <td className="px-3 py-2 text-forge-muted">{s.category}</td>
                        <td className="px-3 py-2 text-forge-muted">{s.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {!['uuid', 'timestamp', 'status'].includes(tool) && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {tool === 'json' && (
                  <>
                    <button
                      type="button"
                      onClick={() => runJsonFormat(false)}
                      className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 font-medium text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Validate & Format
                    </button>
                    <button
                      type="button"
                      onClick={() => runJsonFormat(true)}
                      className="rounded border border-forge-border bg-forge-elevated px-3 py-1.5"
                    >
                      Minify
                    </button>
                  </>
                )}
                {tool === 'ts' && (
                  <button
                    type="button"
                    onClick={runJsonToTs}
                    className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white"
                  >
                    Generate TypeScript Interfaces
                  </button>
                )}
                {tool === 'jwt' && (
                  <button
                    type="button"
                    onClick={runJwtDecode}
                    className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white"
                  >
                    Decode JWT
                  </button>
                )}
                {tool === 'url' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setOutput(encodeURIComponent(input))}
                      className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white"
                    >
                      URL Encode
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          setOutput(decodeURIComponent(input));
                        } catch (e) {
                          setError(String(e));
                        }
                      }}
                      className="rounded border border-forge-border bg-forge-elevated px-3 py-1.5"
                    >
                      URL Decode
                    </button>
                  </>
                )}
                {tool === 'base64' && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setOutput(btoa(unescape(encodeURIComponent(input))))
                      }
                      className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white"
                    >
                      Base64 Encode
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          setOutput(decodeURIComponent(escape(atob(input.trim()))));
                        } catch (e) {
                          setError(String(e));
                        }
                      }}
                      className="rounded border border-forge-border bg-forge-elevated px-3 py-1.5"
                    >
                      Base64 Decode
                    </button>
                  </>
                )}
                {tool === 'jsonpath' && (
                  <>
                    <input
                      value={jsonPathExpr}
                      onChange={(e) => setJsonPathExpr(e.target.value)}
                      placeholder="$.user.roles[0]"
                      className="h-8 w-64 rounded border border-forge-border bg-forge-bg px-2.5 font-mono"
                    />
                    <button
                      type="button"
                      onClick={runJsonPath}
                      className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white"
                    >
                      Evaluate Path
                    </button>
                  </>
                )}
                {tool === 'curl' && (
                  <button
                    type="button"
                    onClick={runCurlOpen}
                    className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white"
                  >
                    Open in New Request Tab
                  </button>
                )}
              </div>

              <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-2">
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Input..."
                  className="min-h-[220px] resize-none rounded-lg border border-forge-border bg-forge-bg p-3 font-mono outline-none"
                />
                <textarea
                  readOnly
                  value={output}
                  placeholder="Output..."
                  className="min-h-[220px] resize-none rounded-lg border border-forge-border bg-forge-bg p-3 font-mono outline-none"
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
