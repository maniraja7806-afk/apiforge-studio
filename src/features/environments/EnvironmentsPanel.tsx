import React, { useState } from 'react';
import { Check, Eye, EyeOff, Lock, Plus, Trash2 } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { VariableScope } from '../../types';

interface EnvironmentsPanelProps {
  initialTab?: 'environments' | 'variables';
}

export const EnvironmentsPanel: React.FC<EnvironmentsPanelProps> = ({
  initialTab = 'environments',
}) => {
  const {
    activeWorkspaceId,
    environments,
    variables,
    collections,
    createEnvironment,
    setActiveEnvironment,
    deleteEnvironment,
    upsertVariable,
    deleteVariable,
  } = useAppStore();

  const [tab, setTab] = useState<'environments' | 'variables'>(initialTab);
  const [selectedEnvId, setSelectedEnvId] = useState<string>('');
  const [newEnvName, setNewEnvName] = useState('');
  const [scopeFilter, setScopeFilter] = useState<VariableScope>('global');
  const [scopeIdFilter, setScopeIdFilter] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');
  const [newSecret, setNewSecret] = useState(false);

  const wsEnvs = environments.filter((e) => e.workspaceId === activeWorkspaceId);
  const wsCols = collections.filter((c) => c.workspaceId === activeWorkspaceId);
  const currentEnvId = selectedEnvId || wsEnvs.find((e) => e.isActive)?.id || wsEnvs[0]?.id || '';

  const shownVars =
    tab === 'environments'
      ? variables.filter(
          (v) =>
            v.workspaceId === activeWorkspaceId &&
            v.scope === 'environment' &&
            v.scopeId === currentEnvId
        )
      : variables.filter(
          (v) =>
            v.workspaceId === activeWorkspaceId &&
            v.scope === scopeFilter &&
            (scopeFilter === 'global' || scopeFilter === 'local'
              ? true
              : v.scopeId === (scopeIdFilter || (scopeFilter === 'environment' ? currentEnvId : wsCols[0]?.id || '')))
        );

  const handleAddVar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKey.trim()) return;
    const scope: VariableScope = tab === 'environments' ? 'environment' : scopeFilter;
    const scopeId =
      scope === 'environment'
        ? currentEnvId
        : scope === 'collection'
          ? scopeIdFilter || wsCols[0]?.id || ''
          : '';
    if (scope === 'environment' && !scopeId) return;
    await upsertVariable({
      scope,
      scopeId,
      key: newKey.trim(),
      value: newVal,
      isSecret: newSecret,
    });
    setNewKey('');
    setNewVal('');
    setNewSecret(false);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-forge-bg p-4">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-forge-text">
            Environments & Variables Manager
          </h2>
          <p className="text-xs text-forge-muted">
            Secrets are stored securely in Windows Credential Manager and redacted from exports &
            logs. Use syntax <code>{'{{variableName}}'}</code>.
          </p>
        </div>
        <div className="flex gap-1 rounded-lg border border-forge-border bg-forge-surface p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab('environments')}
            className={`rounded-md px-3 py-1 ${
              tab === 'environments'
                ? 'bg-blue-600 font-medium text-white'
                : 'text-forge-muted hover:text-forge-text'
            }`}
          >
            Environments
          </button>
          <button
            type="button"
            onClick={() => setTab('variables')}
            className={`rounded-md px-3 py-1 ${
              tab === 'variables'
                ? 'bg-blue-600 font-medium text-white'
                : 'text-forge-muted hover:text-forge-text'
            }`}
          >
            All Variable Scopes
          </button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-4">
        {/* Left List */}
        {tab === 'environments' ? (
          <div className="flex flex-col gap-3 rounded-xl border border-forge-border bg-forge-surface p-3">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newEnvName.trim()) return;
                const created = await createEnvironment(newEnvName.trim());
                setSelectedEnvId(created.id);
                setNewEnvName('');
              }}
              className="flex gap-1.5"
            >
              <input
                value={newEnvName}
                onChange={(e) => setNewEnvName(e.target.value)}
                placeholder="New environment..."
                className="h-8 flex-1 rounded-md border border-forge-border bg-forge-bg px-2.5 text-xs outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                className="inline-flex h-8 items-center gap-1 rounded-md bg-blue-600 px-2.5 text-xs font-medium text-white hover:bg-blue-500"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </form>

            <div className="flex flex-wrap gap-1">
              {['Development', 'Testing', 'Staging', 'Production'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => void createEnvironment(preset)}
                  className="rounded border border-forge-border bg-forge-elevated px-2 py-0.5 text-[11px] text-forge-muted hover:text-forge-text"
                >
                  + {preset}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1 overflow-auto">
              {wsEnvs.map((env) => (
                <div
                  key={env.id}
                  onClick={() => setSelectedEnvId(env.id)}
                  className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-xs ${
                    currentEnvId === env.id
                      ? 'bg-blue-500/15 text-blue-300'
                      : 'hover:bg-forge-hover/60 text-forge-text'
                  }`}
                >
                  <span className="truncate font-medium">{env.name}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title={env.isActive ? 'Active environment' : 'Set as active'}
                      onClick={(e) => {
                        e.stopPropagation();
                        void setActiveEnvironment(env.isActive ? null : env.id);
                      }}
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        env.isActive
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-forge-elevated text-forge-muted hover:text-forge-text'
                      }`}
                    >
                      {env.isActive ? <Check className="inline h-3 w-3" /> : 'Use'}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteEnvironment(env.id);
                      }}
                      className="rounded p-1 text-forge-muted hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 rounded-xl border border-forge-border bg-forge-surface p-3 text-xs">
            <div className="font-semibold text-forge-muted">Variable Scopes</div>
            {(['global', 'environment', 'collection', 'local'] as VariableScope[]).map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setScopeFilter(sc)}
                className={`rounded-lg px-3 py-2 text-left capitalize ${
                  scopeFilter === sc
                    ? 'bg-blue-600/20 font-medium text-blue-400'
                    : 'text-forge-text hover:bg-forge-hover'
                }`}
              >
                {sc} Variables
              </button>
            ))}
            {scopeFilter === 'environment' && (
              <select
                value={currentEnvId}
                onChange={(e) => {
                  setSelectedEnvId(e.target.value);
                  setScopeIdFilter(e.target.value);
                }}
                className="mt-2 h-8 rounded border border-forge-border bg-forge-bg px-2 text-xs"
              >
                {wsEnvs.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            )}
            {scopeFilter === 'collection' && (
              <select
                value={scopeIdFilter || wsCols[0]?.id || ''}
                onChange={(e) => setScopeIdFilter(e.target.value)}
                className="mt-2 h-8 rounded border border-forge-border bg-forge-bg px-2 text-xs"
              >
                {wsCols.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Variable Table */}
        <div className="flex flex-col gap-3 rounded-xl border border-forge-border bg-forge-surface p-3 lg:col-span-3">
          <form onSubmit={handleAddVar} className="flex flex-wrap items-center gap-2 text-xs">
            <input
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              placeholder="Variable key (e.g. baseUrl)"
              className="h-8 w-48 rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono outline-none focus:border-blue-500"
            />
            <input
              type={newSecret ? 'password' : 'text'}
              value={newVal}
              onChange={(e) => setNewVal(e.target.value)}
              placeholder="Value"
              className="h-8 flex-1 rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono outline-none focus:border-blue-500"
            />
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-forge-border bg-forge-bg px-2.5 py-1.5">
              <input
                type="checkbox"
                checked={newSecret}
                onChange={(e) => setNewSecret(e.target.checked)}
              />
              <Lock className="h-3.5 w-3.5 text-amber-400" />
              <span>Secret</span>
            </label>
            <button
              type="submit"
              className="inline-flex h-8 items-center gap-1 rounded-md bg-blue-600 px-3 font-medium text-white hover:bg-blue-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Variable
            </button>
          </form>

          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-forge-border bg-forge-bg">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-forge-border bg-forge-elevated text-left text-forge-muted">
                  <th className="w-10 px-2 py-2 text-center">On</th>
                  <th className="px-3 py-2">Key</th>
                  <th className="px-3 py-2">Value</th>
                  <th className="w-24 px-2 py-2 text-center">Secret</th>
                  <th className="w-12 px-2 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {shownVars.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-forge-muted">
                      No variables defined in this scope yet.
                    </td>
                  </tr>
                ) : (
                  shownVars.map((v) => {
                    const revealed = revealedIds[v.id];
                    return (
                      <tr key={v.id} className="border-b border-forge-border/50">
                        <td className="px-2 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={v.enabled}
                            onChange={(e) =>
                              void upsertVariable({ ...v, enabled: e.target.checked })
                            }
                          />
                        </td>
                        <td className="px-3 py-1.5">
                          <input
                            value={v.key}
                            onChange={(e) => void upsertVariable({ ...v, key: e.target.value })}
                            className="w-full bg-transparent font-mono text-sky-300 outline-none"
                          />
                        </td>
                        <td className="px-3 py-1.5">
                          <input
                            type={v.isSecret && !revealed ? 'password' : 'text'}
                            value={v.value}
                            onChange={(e) => void upsertVariable({ ...v, value: e.target.value })}
                            className="w-full bg-transparent font-mono text-forge-text outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {v.isSecret && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedIds((r) => ({ ...r, [v.id]: !r[v.id] }))
                                }
                                className="rounded p-1 text-forge-muted hover:text-forge-text"
                              >
                                {revealed ? (
                                  <EyeOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void upsertVariable({ ...v, isSecret: !v.isSecret })
                              }
                              title="Toggle OS Secret Vault storage"
                              className={`rounded px-1.5 py-0.5 text-[10px] ${
                                v.isSecret
                                  ? 'bg-amber-500/20 text-amber-400'
                                  : 'bg-forge-elevated text-forge-muted'
                              }`}
                            >
                              {v.isSecret ? 'Vault' : 'Plain'}
                            </button>
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => void deleteVariable(v.id)}
                            className="rounded p-1 text-forge-muted hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
