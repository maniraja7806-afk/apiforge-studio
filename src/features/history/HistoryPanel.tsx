import React, { useMemo, useState } from 'react';
import { Clock, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';

export const HistoryPanel: React.FC = () => {
  const {
    history,
    activeWorkspaceId,
    reopenHistoryEntry,
    deleteHistoryEntry,
    clearHistory,
  } = useAppStore();

  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');

  const filtered = useMemo(() => {
    return history.filter((h) => {
      if (h.workspaceId !== activeWorkspaceId) return false;
      if (methodFilter !== 'ALL' && h.method !== methodFilter) return false;
      if (statusFilter === '2xx' && (!h.statusCode || h.statusCode < 200 || h.statusCode >= 300))
        return false;
      if (statusFilter === '4xx' && (!h.statusCode || h.statusCode < 400 || h.statusCode >= 500))
        return false;
      if (statusFilter === '5xx' && (!h.statusCode || h.statusCode < 500)) return false;
      if (statusFilter === 'ERR' && !h.errorMessage) return false;
      if (dateFilter && !h.createdAt.startsWith(dateFilter)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          h.url.toLowerCase().includes(q) ||
          h.method.toLowerCase().includes(q) ||
          h.collectionName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [history, activeWorkspaceId, methodFilter, statusFilter, dateFilter, search]);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-forge-bg p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-forge-text">Request History</h2>
          <p className="text-xs text-forge-muted">
            Authorization headers, tokens, and secret variables are automatically scrubbed before
            storing history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void clearHistory()}
          className="inline-flex items-center gap-1.5 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear Workspace History
        </button>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-forge-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search URL, method, collection..."
            className="h-8 w-full rounded-md border border-forge-border bg-forge-surface pl-8 pr-2.5 text-forge-text outline-none focus:border-blue-500"
          />
        </div>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="h-8 rounded-md border border-forge-border bg-forge-surface px-2.5 text-forge-text outline-none"
        >
          <option value="ALL">All Methods</option>
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 rounded-md border border-forge-border bg-forge-surface px-2.5 text-forge-text outline-none"
        >
          <option value="ALL">All Statuses</option>
          <option value="2xx">2xx Success</option>
          <option value="4xx">4xx Client Error</option>
          <option value="5xx">5xx Server Error</option>
          <option value="ERR">Network Errors</option>
        </select>
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="h-8 rounded-md border border-forge-border bg-forge-surface px-2.5 text-forge-text outline-none"
        />
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-forge-border bg-forge-surface">
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-xs text-forge-muted">
            <Clock className="h-8 w-8 opacity-30" />
            <span>No matching request history records.</span>
          </div>
        ) : (
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-forge-border bg-forge-elevated/70 text-left text-forge-muted">
                <th className="px-3 py-2">Method</th>
                <th className="px-3 py-2">URL</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Duration</th>
                <th className="px-3 py-2">Timestamp</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => (
                <tr
                  key={entry.id}
                  className="border-b border-forge-border/50 hover:bg-forge-hover/40"
                >
                  <td className={`px-3 py-2 font-mono font-bold method-${entry.method}`}>
                    {entry.method}
                  </td>
                  <td className="max-w-md truncate px-3 py-2 font-mono text-forge-text">
                    {entry.url}
                  </td>
                  <td className="px-3 py-2">
                    {entry.errorMessage ? (
                      <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-red-400">
                        ERROR
                      </span>
                    ) : (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono ${
                          (entry.statusCode || 0) < 300
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : (entry.statusCode || 0) < 400
                              ? 'bg-cyan-500/15 text-cyan-400'
                              : 'bg-amber-500/15 text-amber-400'
                        }`}
                      >
                        {entry.statusCode}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-forge-muted">{entry.durationMs} ms</td>
                  <td className="px-3 py-2 text-forge-muted">
                    {new Date(entry.createdAt).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => reopenHistoryEntry(entry)}
                        className="inline-flex items-center gap-1 rounded bg-blue-600/20 px-2 py-1 text-blue-400 hover:bg-blue-600/30"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reopen
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteHistoryEntry(entry.id)}
                        className="rounded p-1 text-forge-muted hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
