import React, { useMemo, useState } from 'react';
import { useAppStore } from '../stores/useAppStore';
import { collectScopedVariables } from '../utils/variables';

interface VariableInputProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  type?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  ariaLabel?: string;
}

/**
 * Input field with live `{{variable}}` autocomplete dropdown backed by active scopes.
 */
export const VariableInput: React.FC<VariableInputProps> = ({
  value,
  onChange,
  placeholder,
  className = '',
  type = 'text',
  onKeyDown,
  ariaLabel,
}) => {
  const { variables, activeWorkspaceId, environments, collections, tabs, activeTabId } =
    useAppStore();
  const [focused, setFocused] = useState(false);

  const activeTab = tabs.find((t) => t.tabId === activeTabId);
  const activeEnv = environments.find((e) => e.workspaceId === activeWorkspaceId && e.isActive);
  const activeCol = collections.find((c) => c.id === activeTab?.collectionId);

  const suggestions = useMemo(() => {
    const match = value.match(/\{\{([a-zA-Z0-9_.-]*)$/);
    if (!match || !focused) return [];
    const prefix = match[1].toLowerCase();
    const scoped = collectScopedVariables({
      variables,
      workspaceId: activeWorkspaceId,
      activeEnvironmentId: activeEnv?.id,
      collection: activeCol,
    });
    return scoped.entries.filter((e) => e.key.toLowerCase().includes(prefix)).slice(0, 8);
  }, [value, focused, variables, activeWorkspaceId, activeEnv?.id, activeCol]);

  const applySuggestion = (varKey: string) => {
    const next = value.replace(/\{\{([a-zA-Z0-9_.-]*)$/, `{{${varKey}}}`);
    onChange(next);
  };

  return (
    <div className="relative w-full">
      <input
        type={type}
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className={className}
      />
      {suggestions.length > 0 && (
        <div className="absolute left-0 top-full z-50 mt-1 max-h-48 w-72 overflow-auto rounded-lg border border-forge-border bg-forge-surface p-1 shadow-xl">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-forge-muted">
            Variables
          </div>
          {suggestions.map((s) => (
            <button
              key={`${s.scope}-${s.key}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applySuggestion(s.key);
              }}
              className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-forge-hover"
            >
              <span className="font-mono text-blue-400">{`{{${s.key}}}`}</span>
              <span className="ml-2 truncate text-[11px] text-forge-muted">
                {s.scope} · {s.isSecret ? '••••' : s.value || 'empty'}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
