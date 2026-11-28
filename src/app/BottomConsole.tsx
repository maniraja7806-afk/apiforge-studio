import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Terminal, Trash2 } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';

export const BottomConsole: React.FC = () => {
  const { consoleOpen, setConsoleOpen, consoleLogs, clearConsoleLogs } = useAppStore();
  const [filter, setFilter] = useState<'all' | 'request' | 'script' | 'error' | 'network'>('all');

  const filtered =
    filter === 'all' ? consoleLogs : consoleLogs.filter((l) => l.category === filter);

  const errorCount = consoleLogs.filter((l) => l.category === 'error').length;

  return (
    <div className="shrink-0 border-t border-forge-border bg-forge-surface">
      <div className="flex h-8 items-center justify-between px-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setConsoleOpen(!consoleOpen)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-forge-text hover:text-blue-400"
          >
            <Terminal className="h-3.5 w-3.5 text-blue-400" />
            <span>Console</span>
            <span className="rounded bg-forge-elevated px-1.5 py-0.5 text-[10px] text-forge-muted">
              {consoleLogs.length}
            </span>
            {errorCount > 0 && (
              <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] text-red-400">
                {errorCount} err
              </span>
            )}
            {consoleOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </button>

          {consoleOpen && (
            <div className="flex items-center gap-1 text-[11px]">
              {(['all', 'request', 'script', 'error', 'network'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilter(cat)}
                  className={`rounded px-2 py-0.5 capitalize ${
                    filter === cat
                      ? 'bg-blue-500/20 font-medium text-blue-400'
                      : 'text-forge-muted hover:bg-forge-hover hover:text-forge-text'
                  }`}
                >
                  {cat === 'request'
                    ? 'Request Logs'
                    : cat === 'script'
                      ? 'Script Logs'
                      : cat === 'error'
                        ? 'Errors'
                        : cat === 'network'
                          ? 'Network Info'
                          : 'All'}
                </button>
              ))}
            </div>
          )}
        </div>

        {consoleOpen && (
          <button
            type="button"
            onClick={clearConsoleLogs}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-forge-muted hover:bg-forge-hover hover:text-forge-text"
          >
            <Trash2 className="h-3 w-3" />
            Clear
          </button>
        )}
      </div>

      {consoleOpen && (
        <div className="h-44 overflow-auto border-t border-forge-border bg-forge-bg p-2 font-mono text-xs">
          {filtered.length === 0 ? (
            <div className="flex h-full items-center justify-center text-forge-muted">
              No console events recorded yet.
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {filtered.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start gap-2 rounded px-2 py-1 hover:bg-forge-hover/30"
                >
                  <span className="shrink-0 text-[10px] text-forge-muted">{entry.timestamp}</span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] uppercase ${
                      entry.level === 'error'
                        ? 'bg-red-500/20 text-red-400'
                        : entry.level === 'warn'
                          ? 'bg-amber-500/20 text-amber-400'
                          : entry.level === 'success'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-blue-500/20 text-blue-400'
                    }`}
                  >
                    {entry.category}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-forge-text">{entry.title}</div>
                    {entry.detail && (
                      <div className="whitespace-pre-wrap break-all text-[11px] text-forge-muted">
                        {entry.detail}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
