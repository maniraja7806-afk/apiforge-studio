import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileText,
  GitCompare,
  Search,
  XCircle,
} from 'lucide-react';
import { HttpExecutionResponse, TestAssertionResult } from '../../types';
import { isTauriRuntime, tauriApi } from '../../services/tauri';

interface JsonTreeNodeProps {
  name?: string;
  value: unknown;
  path: string;
  searchQuery: string;
  onCopyPath: (path: string) => void;
  depth?: number;
}

const JsonTreeNode: React.FC<JsonTreeNodeProps> = ({
  name,
  value,
  path,
  searchQuery,
  onCopyPath,
  depth = 0,
}) => {
  const [collapsed, setCollapsed] = useState(depth > 3);
  const isObject = value !== null && typeof value === 'object';
  const isArray = Array.isArray(value);

  const highlightMatch = (text: string) => {
    if (!searchQuery.trim()) return text;
    const idx = text.toLowerCase().indexOf(searchQuery.toLowerCase());
    if (idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <mark className="rounded bg-amber-500/40 px-0.5 text-amber-200">
          {text.slice(idx, idx + searchQuery.length)}
        </mark>
        {text.slice(idx + searchQuery.length)}
      </>
    );
  };

  if (!isObject) {
    let valClass = 'text-emerald-400';
    let display = JSON.stringify(value);
    if (typeof value === 'number') valClass = 'text-amber-300';
    else if (typeof value === 'boolean') valClass = 'text-purple-400';
    else if (value === null) {
      valClass = 'text-rose-400';
      display = 'null';
    }

    return (
      <div className="group flex items-baseline gap-1.5 rounded px-1 py-0.5 hover:bg-forge-hover/40">
        {name !== undefined && (
          <span className="text-sky-300">"{highlightMatch(name)}":</span>
        )}
        <span className={`break-all ${valClass}`}>{highlightMatch(display)}</span>
        <button
          type="button"
          onClick={() => onCopyPath(path)}
          title={`Copy JSON path: ${path}`}
          className="ml-auto hidden rounded px-1.5 py-0.5 text-[10px] text-forge-muted hover:bg-forge-elevated hover:text-forge-text group-hover:inline-block"
        >
          {path}
        </button>
      </div>
    );
  }

  const entries = isArray
    ? (value as unknown[]).map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="select-text">
      <div className="group flex items-center gap-1 rounded px-1 py-0.5 hover:bg-forge-hover/40">
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="flex h-4 w-4 items-center justify-center text-forge-muted hover:text-forge-text"
        >
          {collapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
        {name !== undefined && (
          <span className="text-sky-300">"{highlightMatch(name)}":</span>
        )}
        <span className="text-forge-muted">
          {isArray ? `[${entries.length}]` : `{${entries.length}}`}
        </span>
        <button
          type="button"
          onClick={() => onCopyPath(path)}
          title={`Copy JSON path: ${path}`}
          className="ml-auto hidden rounded px-1.5 py-0.5 text-[10px] text-forge-muted hover:bg-forge-elevated hover:text-forge-text group-hover:inline-block"
        >
          {path}
        </button>
      </div>
      {!collapsed && (
        <div className="ml-4 border-l border-forge-border/50 pl-2">
          {entries.map(([k, v]) => {
            const childPath = isArray ? `${path}[${k}]` : `${path}.${k}`;
            return (
              <JsonTreeNode
                key={childPath}
                name={isArray ? undefined : k}
                value={v}
                path={childPath}
                searchQuery={searchQuery}
                onCopyPath={onCopyPath}
                depth={depth + 1}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ResponseViewerProps {
  response?: HttpExecutionResponse | null;
  previousResponse?: HttpExecutionResponse | null;
  assertions?: TestAssertionResult[];
  isSending?: boolean;
  onRetry?: () => void;
}

export const ResponseViewer: React.FC<ResponseViewerProps> = ({
  response,
  previousResponse,
  assertions = [],
  isSending = false,
  onRetry,
}) => {
  const [tab, setTab] = useState<'pretty' | 'raw' | 'preview' | 'headers' | 'cookies' | 'tests' | 'compare'>('pretty');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedFlag, setCopiedFlag] = useState<string | null>(null);

  const parsedJson = useMemo(() => {
    if (!response || response.isBinary || !response.bodyText) return null;
    try {
      return JSON.parse(response.bodyText) as unknown;
    } catch {
      return null;
    }
  }, [response]);

  const isImage = response?.contentType.toLowerCase().startsWith('image/');
  const isHtml = response?.contentType.toLowerCase().includes('html');
  const isXml = response?.contentType.toLowerCase().includes('xml');

  const copyText = async (txt: string, label: string) => {
    await navigator.clipboard.writeText(txt);
    setCopiedFlag(label);
    setTimeout(() => setCopiedFlag(null), 1500);
  };

  const handleSaveToFile = async () => {
    if (!response) return;
    if (isTauriRuntime()) {
      const ext = parsedJson ? 'json' : isHtml ? 'html' : isXml ? 'xml' : 'txt';
      const target = await tauriApi.pickSaveFile(`response.${ext}`);
      if (!target) return;
      if (response.isBinary && response.bodyBase64) {
        await tauriApi.writeBinaryBase64File(target, response.bodyBase64);
      } else {
        await tauriApi.writeTextFile(target, response.bodyText);
      }
      return;
    }
    const blob = new Blob([response.bodyText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'response.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isSending) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-forge-muted">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
        <div className="text-sm font-medium text-forge-text">Executing real HTTP request...</div>
      </div>
    );
  }

  if (!response) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-forge-muted">
        <FileText className="h-10 w-10 opacity-30" />
        <div className="text-sm font-medium text-forge-text">No Response Yet</div>
        <p className="max-w-sm text-xs">
          Enter a target URL and click <strong>Send</strong> (or press Ctrl+Enter) to inspect the
          live HTTP status, timing breakdown, headers, cookies, and response body.
        </p>
      </div>
    );
  }

  if (response.error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="rounded-full bg-red-500/15 p-3 text-red-400">
          <AlertTriangle className="h-7 w-7" />
        </div>
        <div className="text-sm font-semibold text-red-400">
          Request Failed ({response.errorKind?.toUpperCase() || 'NETWORK ERROR'})
        </div>
        <div className="max-w-xl rounded-lg border border-red-500/30 bg-red-500/10 p-3 font-mono text-xs text-red-200">
          {response.error}
        </div>
        <div className="text-xs text-forge-muted">
          DNS: {response.timing.dnsMs}ms · TCP: {response.timing.tcpMs}ms · Total:{' '}
          {response.timing.totalMs}ms
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
          >
            Retry Request
          </button>
        )}
      </div>
    );
  }

  const statusColor =
    response.status >= 200 && response.status < 300
      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
      : response.status >= 300 && response.status < 400
        ? 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30'
        : response.status >= 400 && response.status < 500
          ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
          : 'bg-red-500/15 text-red-400 border-red-500/30';

  const passedCount = assertions.filter((a) => a.passed).length;
  const failedCount = assertions.filter((a) => !a.passed).length;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Status & Metrics Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-forge-border bg-forge-surface/60 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`rounded-md border px-2 py-0.5 font-mono font-semibold ${statusColor}`}>
            {response.status} {response.statusText}
          </span>
          <span
            className="rounded bg-forge-elevated px-2 py-0.5 text-forge-text"
            title={`DNS: ${response.timing.dnsMs}ms | TCP: ${response.timing.tcpMs}ms | TTFB: ${response.timing.ttfbMs}ms | Download: ${response.timing.downloadMs}ms`}
          >
            {response.timing.totalMs} ms
          </span>
          <span className="rounded bg-forge-elevated px-2 py-0.5 text-forge-muted">
            {response.sizeBytes < 1024
              ? `${response.sizeBytes} B`
              : `${(response.sizeBytes / 1024).toFixed(2)} KB`}
          </span>
          {response.redirects.length > 0 && (
            <span className="rounded bg-purple-500/15 px-2 py-0.5 text-purple-300">
              {response.redirects.length} redirect(s)
            </span>
          )}
          {response.tlsInfo && (
            <span className="rounded bg-blue-500/10 px-2 py-0.5 text-[11px] text-blue-300">
              {response.tlsInfo}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-forge-muted" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search response..."
              className="h-7 w-40 rounded-md border border-forge-border bg-forge-bg pl-7 pr-2 text-xs text-forge-text outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="button"
            onClick={() => void copyText(response.bodyText, 'body')}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-forge-border bg-forge-elevated px-2 text-xs text-forge-text hover:bg-forge-hover"
          >
            {copiedFlag === 'body' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedFlag === 'body' ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSaveToFile()}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-forge-border bg-forge-elevated px-2 text-xs text-forge-text hover:bg-forge-hover"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{response.isBinary ? 'Download' : 'Save'}</span>
          </button>
        </div>
      </div>

      {/* Response Sub-tabs */}
      <div className="flex items-center gap-1 border-b border-forge-border bg-forge-surface px-3">
        {(
          [
            ['pretty', parsedJson ? 'Pretty JSON' : isXml ? 'XML' : 'Pretty'],
            ['raw', 'Raw'],
            ['preview', 'Preview'],
            ['headers', `Headers (${response.headers.length})`],
            ['cookies', `Cookies (${response.cookies.length})`],
            ['tests', `Tests (${passedCount}/${assertions.length})`],
            ['compare', 'Compare'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`border-b-2 px-2.5 py-1.5 text-xs font-medium transition-colors ${
              tab === key
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-forge-muted hover:text-forge-text'
            }`}
          >
            {label}
          </button>
        ))}
        {copiedFlag && copiedFlag !== 'body' && (
          <span className="ml-auto text-[11px] text-emerald-400">Copied path: {copiedFlag}</span>
        )}
      </div>

      {/* Content */}
      <div className="min-h-0 flex-1 overflow-auto bg-forge-bg p-3 font-mono text-xs">
        {tab === 'pretty' && (
          <>
            {response.isBinary ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 font-sans text-forge-muted">
                <p>Binary response ({response.contentType || 'application/octet-stream'})</p>
                <button
                  type="button"
                  onClick={() => void handleSaveToFile()}
                  className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Download Binary File
                </button>
              </div>
            ) : parsedJson !== null ? (
              <JsonTreeNode
                value={parsedJson}
                path="$"
                searchQuery={searchQuery}
                onCopyPath={(p) => void copyText(p, p)}
              />
            ) : (
              <pre className="whitespace-pre-wrap break-words text-forge-text">
                {response.bodyText || '<empty body>'}
              </pre>
            )}
          </>
        )}

        {tab === 'raw' && (
          <pre className="whitespace-pre-wrap break-all text-forge-text">
            {response.isBinary
              ? `[Base64 Binary ${response.sizeBytes} bytes]\n${response.bodyBase64 || ''}`
              : response.bodyText || '<empty body>'}
          </pre>
        )}

        {tab === 'preview' && (
          <div className="h-full font-sans">
            {isImage && response.bodyBase64 ? (
              <div className="flex h-full items-center justify-center rounded border border-forge-border bg-forge-surface p-4">
                <img
                  src={`data:${response.contentType};base64,${response.bodyBase64}`}
                  alt="Response preview"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : isHtml ? (
              <iframe
                title="HTML Response Preview"
                sandbox=""
                srcDoc={response.bodyText}
                className="h-full w-full rounded border border-forge-border bg-white"
              />
            ) : (
              <pre className="whitespace-pre-wrap font-mono text-xs text-forge-text">
                {parsedJson ? JSON.stringify(parsedJson, null, 2) : response.bodyText}
              </pre>
            )}
          </div>
        )}

        {tab === 'headers' && (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-forge-border text-forge-muted">
                <th className="py-1.5 pr-3">Header</th>
                <th className="py-1.5">Value</th>
              </tr>
            </thead>
            <tbody>
              {response.headers.map((h) => (
                <tr key={h.id} className="border-b border-forge-border/50">
                  <td className="py-1.5 pr-3 font-medium text-sky-300">{h.key}</td>
                  <td className="break-all py-1.5 text-forge-text">{h.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'cookies' && (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-forge-border text-forge-muted">
                <th className="py-1.5 pr-3">Name</th>
                <th className="py-1.5 pr-3">Value</th>
                <th className="py-1.5 pr-3">Domain</th>
                <th className="py-1.5 pr-3">Path</th>
                <th className="py-1.5">Flags</th>
              </tr>
            </thead>
            <tbody>
              {response.cookies.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center font-sans text-forge-muted">
                    No Set-Cookie headers returned.
                  </td>
                </tr>
              ) : (
                response.cookies.map((c, idx) => (
                  <tr key={`${c.name}-${idx}`} className="border-b border-forge-border/50">
                    <td className="py-1.5 pr-3 font-medium text-sky-300">{c.name}</td>
                    <td className="break-all py-1.5 pr-3">{c.value}</td>
                    <td className="py-1.5 pr-3 text-forge-muted">{c.domain || '-'}</td>
                    <td className="py-1.5 pr-3 text-forge-muted">{c.path || '-'}</td>
                    <td className="py-1.5 text-forge-muted">
                      {[c.httpOnly && 'HttpOnly', c.secure && 'Secure'].filter(Boolean).join(', ') || '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {tab === 'tests' && (
          <div className="flex flex-col gap-2 font-sans">
            <div className="flex items-center gap-3 text-xs">
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-400">
                Passed: {passedCount}
              </span>
              <span className="rounded bg-red-500/15 px-2 py-0.5 font-medium text-red-400">
                Failed: {failedCount}
              </span>
            </div>
            {assertions.length === 0 ? (
              <div className="py-6 text-center text-xs text-forge-muted">
                No assertions executed for this request. Add assertions in the Tests tab.
              </div>
            ) : (
              assertions.map((a, idx) => (
                <div
                  key={`${a.name}-${idx}`}
                  className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs ${
                    a.passed
                      ? 'border-emerald-500/30 bg-emerald-500/10'
                      : 'border-red-500/30 bg-red-500/10'
                  }`}
                >
                  {a.passed ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  )}
                  <div>
                    <div className="font-medium text-forge-text">{a.name}</div>
                    {a.error && <div className="mt-0.5 font-mono text-[11px] text-red-300">{a.error}</div>}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'compare' && (
          <div className="font-sans">
            {!previousResponse ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-xs text-forge-muted">
                <GitCompare className="h-6 w-6 opacity-40" />
                <span>Send the request again to compare with the previous response.</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                <div className="rounded border border-forge-border p-2">
                  <div className="mb-2 font-sans text-xs font-semibold text-forge-muted">
                    Previous ({previousResponse.status} · {previousResponse.timing.totalMs}ms)
                  </div>
                  <pre className="whitespace-pre-wrap break-all">{previousResponse.bodyText}</pre>
                </div>
                <div className="rounded border border-forge-border p-2">
                  <div className="mb-2 font-sans text-xs font-semibold text-blue-400">
                    Current ({response.status} · {response.timing.totalMs}ms)
                  </div>
                  <pre className="whitespace-pre-wrap break-all">{response.bodyText}</pre>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
