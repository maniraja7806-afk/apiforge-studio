import React, { useRef, useState } from 'react';
import Papa from 'papaparse';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Play,
  Square,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { tauriApi, isTauriRuntime } from '../../services/tauri';
import { SavedRequest, TestRunItemResult, TestRunRecord } from '../../types';
import { buildResolvedExecutionPayload, collectScopedVariables } from '../../utils/variables';
import { exportTestRunReport } from '../../services/exporters';

export const TestRunnerPanel: React.FC = () => {
  const {
    activeWorkspaceId,
    collections,
    folders,
    requests,
    environments,
    variables,
    testRuns,
    saveTestRun,
  } = useAppStore();

  const wsCols = collections.filter((c) => c.workspaceId === activeWorkspaceId);
  const [targetType, setTargetType] = useState<'collection' | 'folder' | 'selected'>('collection');
  const [selectedColId, setSelectedColId] = useState(wsCols[0]?.id || '');
  const [selectedFolderId, setSelectedFolderId] = useState('');
  const [selectedRequestIds, setSelectedRequestIds] = useState<string[]>([]);
  const [iterations, setIterations] = useState(1);
  const [delayMs, setDelayMs] = useState(100);
  const [dataRows, setDataRows] = useState<Record<string, string>[]>([]);
  const [dataFileName, setDataFileName] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [liveResults, setLiveResults] = useState<TestRunItemResult[]>([]);
  const [activeRunRecord, setActiveRunRecord] = useState<TestRunRecord | null>(null);
  const stopFlag = useRef(false);

  const effectiveColId = selectedColId || wsCols[0]?.id || '';
  const colFolders = folders.filter((f) => f.collectionId === effectiveColId);
  const colRequests = requests
    .filter((r) => r.collectionId === effectiveColId)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const getTargetRequests = (): SavedRequest[] => {
    if (targetType === 'collection') return colRequests;
    if (targetType === 'folder') {
      return colRequests.filter((r) => r.folderId === selectedFolderId);
    }
    return colRequests.filter((r) => selectedRequestIds.includes(r.id));
  };

  const handleLoadDataFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDataFileName(file.name);
    const text = await file.text();
    if (file.name.toLowerCase().endsWith('.json')) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          const normalized = parsed.map((row) =>
            Object.fromEntries(Object.entries(row).map(([k, v]) => [k, String(v ?? '')]))
          );
          setDataRows(normalized);
          setIterations(normalized.length || 1);
        }
      } catch {
        setDataRows([]);
      }
    } else {
      const csv = Papa.parse<Record<string, string>>(text, {
        header: true,
        skipEmptyLines: true,
      });
      setDataRows(csv.data || []);
      setIterations((csv.data || []).length || 1);
    }
  };

  const handleStartRun = async () => {
    const targets = getTargetRequests();
    if (targets.length === 0) return;

    stopFlag.current = false;
    setRunning(true);
    setLiveResults([]);
    setActiveRunRecord(null);

    const activeEnv = environments.find(
      (e) => e.workspaceId === activeWorkspaceId && e.isActive
    );
    const collection = collections.find((c) => c.id === effectiveColId);
    const total = targets.length * Math.max(1, iterations);
    setProgress({ current: 0, total });

    const runStart = performance.now();
    const results: TestRunItemResult[] = [];
    let passedAssertions = 0;
    let failedAssertions = 0;
    let step = 0;

    for (let iter = 1; iter <= Math.max(1, iterations); iter++) {
      const dataRow = dataRows.length > 0 ? dataRows[(iter - 1) % dataRows.length] : undefined;
      for (const req of targets) {
        if (stopFlag.current) break;

        const scoped = collectScopedVariables({
          variables,
          workspaceId: activeWorkspaceId,
          activeEnvironmentId: activeEnv?.id,
          collection,
          dataRow,
        });
        const folder = folders.find((f) => f.id === req.folderId);
        const draftLike = {
          tabId: crypto.randomUUID(),
          savedRequestId: req.id,
          collectionId: req.collectionId,
          folderId: req.folderId ?? null,
          name: req.name,
          description: req.description,
          method: req.method,
          url: req.url,
          params: req.params,
          headers: req.headers,
          cookies: [],
          body: req.body,
          auth: req.auth,
          settings: req.settings,
          preRequestScript: req.preRequestScript,
          testScript: req.testScript,
          dirty: false,
          activeSubTab: 'params' as const,
        };
        const payload = buildResolvedExecutionPayload(draftLike, scoped.map, collection, folder);

        if (req.preRequestScript.trim() && isTauriRuntime()) {
          await tauriApi.executeScript({
            script: req.preRequestScript,
            phase: 'pre_request',
            envVars: scoped.envVars,
            globalVars: scoped.globalVars,
            collectionVars: scoped.collectionVars,
            localVars: scoped.localVars,
            request: payload,
            response: null,
          });
        }

        const resp = await tauriApi.executeHttpRequest(payload);
        let assertions = [] as TestRunItemResult['assertions'];
        if (req.testScript.trim() && isTauriRuntime()) {
          const testRes = await tauriApi.executeScript({
            script: req.testScript,
            phase: 'test',
            envVars: scoped.envVars,
            globalVars: scoped.globalVars,
            collectionVars: scoped.collectionVars,
            localVars: scoped.localVars,
            request: payload,
            response: resp,
          });
          assertions = testRes.assertions;
        }

        for (const a of assertions) {
          if (a.passed) passedAssertions++;
          else failedAssertions++;
        }

        const item: TestRunItemResult = {
          requestId: req.id,
          requestName: req.name,
          method: payload.method,
          url: payload.url,
          iteration: iter,
          statusCode: resp.status,
          durationMs: resp.timing.totalMs,
          error: resp.error,
          assertions,
        };
        results.push(item);
        step++;
        setLiveResults([...results]);
        setProgress({ current: step, total });

        if (delayMs > 0 && !stopFlag.current) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }
      if (stopFlag.current) break;
    }

    const durationMs = Math.round(performance.now() - runStart);
    const record: TestRunRecord = {
      id: crypto.randomUUID(),
      workspaceId: activeWorkspaceId,
      targetType,
      targetId: effectiveColId,
      targetName: collection?.name || 'Test Run',
      iterations: Math.max(1, iterations),
      totalRequests: results.length,
      passedAssertions,
      failedAssertions,
      durationMs,
      resultsJson: JSON.stringify(results),
      createdAt: new Date().toISOString(),
    };
    await saveTestRun(record);
    setActiveRunRecord(record);
    setRunning(false);
  };

  const handleExportReport = async (format: 'json' | 'markdown') => {
    const rec = activeRunRecord || testRuns[0];
    if (!rec) return;
    const text = exportTestRunReport(rec, format);
    if (isTauriRuntime()) {
      const path = await tauriApi.pickSaveFile(
        `test-report.${format === 'json' ? 'json' : 'md'}`
      );
      if (path) await tauriApi.writeTextFile(path, text);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-forge-bg p-4">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-forge-text">Collection Test Runner</h2>
          <p className="text-xs text-forge-muted">
            Execute collections, folders, or selected requests with iterations, JSON/CSV data files,
            and sandboxed assertions.
          </p>
        </div>
        {(activeRunRecord || testRuns.length > 0) && (
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => void handleExportReport('json')}
              className="inline-flex items-center gap-1 rounded-md border border-forge-border bg-forge-surface px-2.5 py-1.5 hover:bg-forge-hover"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON Report
            </button>
            <button
              type="button"
              onClick={() => void handleExportReport('markdown')}
              className="inline-flex items-center gap-1 rounded-md border border-forge-border bg-forge-surface px-2.5 py-1.5 hover:bg-forge-hover"
            >
              <Download className="h-3.5 w-3.5" />
              Export Markdown Report
            </button>
          </div>
        )}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Configuration */}
        <div className="flex flex-col gap-3 overflow-auto rounded-xl border border-forge-border bg-forge-surface p-3 text-xs">
          <div>
            <label className="mb-1 block text-forge-muted">Collection</label>
            <select
              value={effectiveColId}
              onChange={(e) => {
                setSelectedColId(e.target.value);
                setSelectedFolderId('');
                setSelectedRequestIds([]);
              }}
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
            <label className="mb-1 block text-forge-muted">Run Scope</label>
            <select
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as 'collection' | 'folder' | 'selected')}
              className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 text-forge-text"
            >
              <option value="collection">Entire Collection</option>
              <option value="folder">Specific Folder</option>
              <option value="selected">Selected Requests</option>
            </select>
          </div>

          {targetType === 'folder' && (
            <div>
              <label className="mb-1 block text-forge-muted">Folder</label>
              <select
                value={selectedFolderId}
                onChange={(e) => setSelectedFolderId(e.target.value)}
                className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 text-forge-text"
              >
                <option value="">Select folder...</option>
                {colFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {targetType === 'selected' && (
            <div className="max-h-40 overflow-auto rounded border border-forge-border bg-forge-bg p-2">
              {colRequests.map((r) => (
                <label key={r.id} className="flex items-center gap-2 py-1">
                  <input
                    type="checkbox"
                    checked={selectedRequestIds.includes(r.id)}
                    onChange={(e) =>
                      setSelectedRequestIds((ids) =>
                        e.target.checked ? [...ids, r.id] : ids.filter((id) => id !== r.id)
                      )
                    }
                  />
                  <span className={`font-mono text-[10px] font-bold method-${r.method}`}>
                    {r.method}
                  </span>
                  <span className="truncate">{r.name}</span>
                </label>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-forge-muted">Iterations</label>
              <input
                type="number"
                min={1}
                max={500}
                value={iterations}
                onChange={(e) => setIterations(Math.max(1, Number(e.target.value) || 1))}
                className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 font-mono text-forge-text"
              />
            </div>
            <div>
              <label className="mb-1 block text-forge-muted">Delay (ms)</label>
              <input
                type="number"
                min={0}
                max={60000}
                value={delayMs}
                onChange={(e) => setDelayMs(Math.max(0, Number(e.target.value) || 0))}
                className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 font-mono text-forge-text"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-forge-muted">Data File (JSON or CSV)</label>
            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-forge-border bg-forge-bg px-3 py-2 hover:border-blue-500">
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
              <span className="truncate text-forge-muted">
                {dataFileName ? `${dataFileName} (${dataRows.length} rows)` : 'Choose JSON / CSV file...'}
              </span>
              <input
                type="file"
                accept=".json,.csv"
                onChange={(e) => void handleLoadDataFile(e)}
                className="hidden"
              />
            </label>
          </div>

          <div className="pt-1">
            {running ? (
              <button
                type="button"
                onClick={() => {
                  stopFlag.current = true;
                }}
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-red-600 font-semibold text-white hover:bg-red-500"
              >
                <Square className="h-3.5 w-3.5" />
                Stop Test Execution
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStartRun()}
                disabled={getTargetRequests().length === 0}
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Run {getTargetRequests().length} Request(s)
              </button>
            )}
          </div>

          {testRuns.length > 0 && (
            <div className="mt-2 border-t border-forge-border pt-2">
              <div className="mb-1 font-semibold text-forge-muted">Recent Test Runs</div>
              <div className="flex flex-col gap-1">
                {testRuns.slice(0, 6).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setActiveRunRecord(r);
                      setLiveResults(JSON.parse(r.resultsJson || '[]'));
                    }}
                    className="flex items-center justify-between rounded px-2 py-1 text-left hover:bg-forge-hover"
                  >
                    <span className="truncate">{r.targetName}</span>
                    <span className="font-mono text-[11px]">
                      <span className="text-emerald-400">{r.passedAssertions}P</span> /{' '}
                      <span className="text-red-400">{r.failedAssertions}F</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Progress & Results */}
        <div className="flex flex-col gap-3 overflow-hidden rounded-xl border border-forge-border bg-forge-surface p-3 lg:col-span-2">
          {progress.total > 0 && (
            <div className="flex flex-col gap-1 text-xs">
              <div className="flex justify-between">
                <span className="text-forge-muted">
                  Progress: {progress.current} / {progress.total}
                </span>
                <span className="font-mono text-blue-400">
                  {Math.round((progress.current / progress.total) * 100)}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-forge-bg">
                <div
                  className="h-full bg-blue-500 transition-all"
                  style={{ width: `${(progress.current / progress.total) * 100}%` }}
                />
              </div>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-auto">
            {liveResults.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-forge-muted">
                Configure a collection run and click Run to execute requests and inspect test reports.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {liveResults.map((item, idx) => (
                  <div
                    key={`${item.requestId}-${item.iteration}-${idx}`}
                    className="rounded-lg border border-forge-border bg-forge-bg p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-forge-elevated px-1.5 py-0.5 text-[10px] text-forge-muted">
                          #{item.iteration}
                        </span>
                        <span className={`font-mono font-bold method-${item.method}`}>
                          {item.method}
                        </span>
                        <span className="font-semibold text-forge-text">{item.requestName}</span>
                      </div>
                      <div className="flex items-center gap-2 font-mono">
                        <span
                          className={
                            item.statusCode >= 200 && item.statusCode < 400
                              ? 'text-emerald-400'
                              : 'text-red-400'
                          }
                        >
                          {item.statusCode || 'ERR'}
                        </span>
                        <span className="text-forge-muted">{item.durationMs}ms</span>
                      </div>
                    </div>
                    <div className="mt-1 truncate font-mono text-[11px] text-forge-muted">
                      {item.url}
                    </div>
                    {item.error && (
                      <div className="mt-1.5 rounded bg-red-500/10 p-1.5 text-red-300">
                        {item.error}
                      </div>
                    )}
                    {item.assertions.length > 0 && (
                      <div className="mt-2 flex flex-col gap-1 border-t border-forge-border/60 pt-2">
                        {item.assertions.map((a, aIdx) => (
                          <div key={aIdx} className="flex items-center gap-1.5">
                            {a.passed ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-red-400" />
                            )}
                            <span className={a.passed ? 'text-forge-text' : 'text-red-300'}>
                              {a.name}
                              {a.error ? ` — ${a.error}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
