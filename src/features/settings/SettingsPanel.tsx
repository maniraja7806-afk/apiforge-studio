import React, { useEffect, useState } from 'react';
import { HardDriveDownload, RotateCcw, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { isTauriRuntime, tauriApi } from '../../services/tauri';
import { ShortcutMap } from '../../types';

export const SettingsPanel: React.FC = () => {
  const { settings, updateSettings, initApp } = useAppStore();
  const [backups, setBackups] = useState<string[]>([]);
  const [backupMsg, setBackupMsg] = useState('');

  const loadBackups = async () => {
    if (!isTauriRuntime()) return;
    const list = await tauriApi.listBackups();
    setBackups(list);
  };

  useEffect(() => {
    void loadBackups();
  }, []);

  const handleBackupNow = async () => {
    if (!isTauriRuntime()) return;
    const path = await tauriApi.createBackup();
    setBackupMsg(`Backup created: ${path}`);
    await loadBackups();
  };

  const handleRestore = async (path: string) => {
    if (!isTauriRuntime()) return;
    await tauriApi.restoreBackup(path);
    await initApp();
    setBackupMsg(`Restored backup from ${path}`);
  };

  return (
    <div className="h-full overflow-auto bg-forge-bg p-5 text-xs">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h2 className="text-base font-semibold text-forge-text">Application Settings</h2>
          <p className="text-forge-muted">
            Configure appearance, HTTP security defaults, keyboard shortcuts, and SQLite project
            backups.
          </p>
        </div>

        {/* General & Security */}
        <section className="space-y-3 rounded-xl border border-forge-border bg-forge-surface p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-forge-text">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Appearance & Security Defaults
          </h3>

          <div className="grid gap-3">
            <div className="flex items-center justify-between">
              <span className="text-forge-muted">Theme</span>
              <select
                value={settings.theme}
                onChange={(e) =>
                  void updateSettings({ theme: e.target.value as 'dark' | 'light' })
                }
                className="h-8 w-40 rounded border border-forge-border bg-forge-bg px-2 text-forge-text"
              >
                <option value="dark">Dark Workspace</option>
                <option value="light">Light Workspace</option>
              </select>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-forge-muted">Default Request Timeout (ms)</span>
              <input
                type="number"
                value={settings.defaultTimeoutMs}
                onChange={(e) =>
                  void updateSettings({ defaultTimeoutMs: Number(e.target.value) || 30000 })
                }
                className="h-8 w-40 rounded border border-forge-border bg-forge-bg px-2 font-mono text-forge-text"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-forge-muted">Max Concurrent Requests</span>
              <input
                type="number"
                min={1}
                max={64}
                value={settings.maxConcurrentRequests}
                onChange={(e) =>
                  void updateSettings({ maxConcurrentRequests: Number(e.target.value) || 16 })
                }
                className="h-8 w-40 rounded border border-forge-border bg-forge-bg px-2 font-mono text-forge-text"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-forge-muted">History Retention Limit (entries)</span>
              <input
                type="number"
                min={10}
                max={5000}
                value={settings.maxHistoryEntries}
                onChange={(e) =>
                  void updateSettings({ maxHistoryEntries: Number(e.target.value) || 500 })
                }
                className="h-8 w-40 rounded border border-forge-border bg-forge-bg px-2 font-mono text-forge-text"
              />
            </div>

            <label className="flex items-center justify-between">
              <span className="text-forge-muted">
                Verify TLS Certificates by Default (recommended)
              </span>
              <input
                type="checkbox"
                checked={settings.verifySslByDefault}
                onChange={(e) =>
                  void updateSettings({ verifySslByDefault: e.target.checked })
                }
                className="h-4 w-4 accent-blue-500"
              />
            </label>

            <label className="flex items-center justify-between">
              <span className="text-forge-muted">Follow Redirects by Default</span>
              <input
                type="checkbox"
                checked={settings.followRedirectsByDefault}
                onChange={(e) =>
                  void updateSettings({ followRedirectsByDefault: e.target.checked })
                }
                className="h-4 w-4 accent-blue-500"
              />
            </label>
          </div>
        </section>

        {/* Keyboard Shortcuts */}
        <section className="space-y-3 rounded-xl border border-forge-border bg-forge-surface p-4">
          <h3 className="text-sm font-semibold text-forge-text">Keyboard Shortcuts</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(Object.keys(settings.shortcuts) as (keyof ShortcutMap)[]).map((k) => (
              <div key={k} className="flex items-center justify-between gap-2">
                <span className="capitalize text-forge-muted">
                  {k.replace(/([A-Z])/g, ' $1')}
                </span>
                <input
                  value={settings.shortcuts[k]}
                  onChange={(e) =>
                    void updateSettings({
                      shortcuts: { ...settings.shortcuts, [k]: e.target.value },
                    })
                  }
                  className="h-7 w-32 rounded border border-forge-border bg-forge-bg px-2 text-center font-mono text-forge-text"
                />
              </div>
            ))}
          </div>
        </section>

        {/* SQLite Backup & Recovery */}
        <section className="space-y-3 rounded-xl border border-forge-border bg-forge-surface p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-forge-text">
              Database Backup & Recovery (SQLite)
            </h3>
            <button
              type="button"
              onClick={() => void handleBackupNow()}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-500"
            >
              <HardDriveDownload className="h-3.5 w-3.5" />
              Create Backup Now
            </button>
          </div>
          {backupMsg && <div className="text-emerald-400">{backupMsg}</div>}
          <div className="space-y-1.5">
            {backups.length === 0 ? (
              <div className="text-forge-muted">
                Automatic SQLite backups are created on application startup in the app data folder.
              </div>
            ) : (
              backups.map((b) => (
                <div
                  key={b}
                  className="flex items-center justify-between rounded border border-forge-border bg-forge-bg px-3 py-2 font-mono text-[11px]"
                >
                  <span className="truncate">{b}</span>
                  <button
                    type="button"
                    onClick={() => void handleRestore(b)}
                    className="ml-2 inline-flex shrink-0 items-center gap-1 rounded bg-amber-500/15 px-2 py-1 text-amber-300 hover:bg-amber-500/25"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restore
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
