import React, { useState } from 'react';
import {
  BookOpen,
  Download,
  Minus,
  Moon,
  Plus,
  Redo2,
  Save,
  Settings,
  Square,
  Sun,
  Undo2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { tauriApi } from '../services/tauri';

export const TopToolbar: React.FC = () => {
  const {
    workspaces,
    activeWorkspaceId,
    setActiveWorkspace,
    createWorkspace,
    environments,
    setActiveEnvironment,
    tabs,
    activeTabId,
    undoStack,
    redoStack,
    undoActiveTab,
    redoActiveTab,
    saveActiveTab,
    setImportModalOpen,
    setExportModalOpen,
    setSidebarSection,
    settings,
    updateSettings,
  } = useAppStore();

  const [creatingWs, setCreatingWs] = useState(false);
  const [newWsName, setNewWsName] = useState('');

  const activeTab = tabs.find((t) => t.tabId === activeTabId);
  const wsEnvs = environments.filter((e) => e.workspaceId === activeWorkspaceId);
  const activeEnv = wsEnvs.find((e) => e.isActive);
  const canUndo = (undoStack[activeTabId] || []).length > 0;
  const canRedo = (redoStack[activeTabId] || []).length > 0;

  const handleCreateWs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    await createWorkspace(newWsName.trim());
    setNewWsName('');
    setCreatingWs(false);
  };

  return (
    <header
      data-tauri-drag-region
      className="flex h-11 shrink-0 items-center justify-between border-b border-forge-border bg-forge-surface px-3 select-none"
    >
      {/* Left: Brand + Workspace + Env */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-2 pr-2" data-tauri-drag-region>
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-sm">
            <Zap className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold tracking-tight text-forge-text">
            APIForge <span className="font-normal text-blue-400">Studio</span>
          </span>
        </div>

        <div className="h-4 w-px bg-forge-border" />

        {/* Workspace Selector */}
        {creatingWs ? (
          <form onSubmit={handleCreateWs} className="flex items-center gap-1">
            <input
              autoFocus
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              placeholder="Workspace name"
              className="h-7 w-36 rounded border border-blue-500 bg-forge-bg px-2 text-xs text-forge-text outline-none"
            />
            <button
              type="submit"
              className="h-7 rounded bg-blue-600 px-2 text-xs font-medium text-white hover:bg-blue-500"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setCreatingWs(false)}
              className="h-7 rounded px-1.5 text-xs text-forge-muted hover:bg-forge-hover"
            >
              Cancel
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-1">
            <select
              aria-label="Workspace selector"
              value={activeWorkspaceId}
              onChange={(e) => setActiveWorkspace(e.target.value)}
              className="h-7 rounded-md border border-forge-border bg-forge-elevated px-2 text-xs font-medium text-forge-text outline-none hover:border-blue-500/50"
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setCreatingWs(true)}
              title="Create workspace"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-forge-border bg-forge-elevated text-forge-muted hover:bg-forge-hover hover:text-forge-text"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Active Environment Selector */}
        <select
          aria-label="Active environment"
          value={activeEnv?.id || ''}
          onChange={(e) => void setActiveEnvironment(e.target.value || null)}
          className="h-7 rounded-md border border-forge-border bg-forge-elevated px-2 text-xs text-forge-text outline-none hover:border-blue-500/50"
        >
          <option value="">No Environment</option>
          {wsEnvs.map((env) => (
            <option key={env.id} value={env.id}>
              Env: {env.name}
            </option>
          ))}
        </select>
      </div>

      {/* Center / Right Actions */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => void saveActiveTab()}
          title={`Save Request (${settings.shortcuts.saveRequest})`}
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-forge-text hover:bg-forge-hover"
        >
          <Save className="h-3.5 w-3.5 text-blue-400" />
          <span>Save</span>
          {activeTab?.dirty && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
        </button>

        <button
          type="button"
          onClick={undoActiveTab}
          disabled={!canUndo}
          title={`Undo (${settings.shortcuts.undo})`}
          className="flex h-7 w-7 items-center justify-center rounded-md text-forge-muted hover:bg-forge-hover hover:text-forge-text disabled:opacity-35"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={redoActiveTab}
          disabled={!canRedo}
          title={`Redo (${settings.shortcuts.redo})`}
          className="flex h-7 w-7 items-center justify-center rounded-md text-forge-muted hover:bg-forge-hover hover:text-forge-text disabled:opacity-35"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>

        <div className="mx-1 h-4 w-px bg-forge-border" />

        <button
          type="button"
          onClick={() => setImportModalOpen(true)}
          title={`Import (${settings.shortcuts.importFile})`}
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-forge-text hover:bg-forge-hover"
        >
          <Upload className="h-3.5 w-3.5 text-emerald-400" />
          <span>Import</span>
        </button>

        <button
          type="button"
          onClick={() => setExportModalOpen(true)}
          title="Export project, collections, OpenAPI, reports"
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-forge-text hover:bg-forge-hover"
        >
          <Download className="h-3.5 w-3.5 text-cyan-400" />
          <span>Export</span>
        </button>

        <button
          type="button"
          onClick={() => setSidebarSection('documentation')}
          title="API Documentation"
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-forge-text hover:bg-forge-hover"
        >
          <BookOpen className="h-3.5 w-3.5 text-purple-400" />
          <span>Docs</span>
        </button>

        <button
          type="button"
          onClick={() =>
            void updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
          }
          title="Toggle Dark / Light Theme"
          className="flex h-7 w-7 items-center justify-center rounded-md text-forge-muted hover:bg-forge-hover hover:text-forge-text"
        >
          {settings.theme === 'dark' ? (
            <Sun className="h-3.5 w-3.5 text-amber-300" />
          ) : (
            <Moon className="h-3.5 w-3.5 text-indigo-500" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSidebarSection('settings')}
          title="Settings"
          className="flex h-7 w-7 items-center justify-center rounded-md text-forge-muted hover:bg-forge-hover hover:text-forge-text"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>

        <div className="mx-1 h-4 w-px bg-forge-border" />

        {/* Native Window Controls */}
        <div className="flex items-center">
          <button
            type="button"
            aria-label="Minimize window"
            onClick={() => void tauriApi.windowMinimize()}
            className="flex h-7 w-8 items-center justify-center rounded text-forge-muted hover:bg-forge-hover hover:text-forge-text"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Maximize window"
            onClick={() => void tauriApi.windowToggleMaximize()}
            className="flex h-7 w-8 items-center justify-center rounded text-forge-muted hover:bg-forge-hover hover:text-forge-text"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            type="button"
            aria-label="Close window"
            onClick={() => void tauriApi.windowClose()}
            className="flex h-7 w-8 items-center justify-center rounded text-forge-muted hover:bg-red-600 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
