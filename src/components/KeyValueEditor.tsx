import React from 'react';
import { Plus, Trash2, Eye, EyeOff } from 'lucide-react';
import { KeyValueItem } from '../types';
import { VariableInput } from './VariableInput';

interface KeyValueEditorProps {
  items: KeyValueItem[];
  onChange: (next: KeyValueItem[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  showSecretToggle?: boolean;
  showDescription?: boolean;
  emptyLabel?: string;
}

export const KeyValueEditor: React.FC<KeyValueEditorProps> = ({
  items,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  showSecretToggle = false,
  showDescription = true,
  emptyLabel = 'No entries configured yet.',
}) => {
  const addRow = () => {
    onChange([
      ...items,
      {
        id: crypto.randomUUID(),
        key: '',
        value: '',
        description: '',
        enabled: true,
        isSecret: false,
      },
    ]);
  };

  const updateRow = (id: string, patch: Partial<KeyValueItem>) => {
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const removeRow = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-lg border border-forge-border bg-forge-bg/60">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-forge-border bg-forge-elevated/70 text-left text-forge-muted">
              <th className="w-9 px-2 py-1.5 text-center">On</th>
              <th className="px-2 py-1.5 font-medium">{keyPlaceholder}</th>
              <th className="px-2 py-1.5 font-medium">{valuePlaceholder}</th>
              {showDescription && <th className="px-2 py-1.5 font-medium">Description</th>}
              {showSecretToggle && <th className="w-14 px-2 py-1.5 text-center">Secret</th>}
              <th className="w-10 px-2 py-1.5"></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={showDescription && showSecretToggle ? 6 : showDescription || showSecretToggle ? 5 : 4}
                  className="px-3 py-4 text-center text-forge-muted"
                >
                  {emptyLabel}
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="border-b border-forge-border/60 last:border-b-0 hover:bg-forge-hover/30">
                  <td className="px-2 py-1 text-center">
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      aria-label={`Enable ${item.key || 'row'}`}
                      onChange={(e) => updateRow(item.id, { enabled: e.target.checked })}
                      className="h-3.5 w-3.5 accent-blue-500 cursor-pointer"
                    />
                  </td>
                  <td className="px-1.5 py-1">
                    <VariableInput
                      value={item.key}
                      onChange={(val) => updateRow(item.id, { key: val })}
                      placeholder={keyPlaceholder}
                      className="w-full rounded bg-transparent px-2 py-1 font-mono text-xs text-forge-text outline-none focus:bg-forge-elevated"
                    />
                  </td>
                  <td className="px-1.5 py-1">
                    <VariableInput
                      type={item.isSecret ? 'password' : 'text'}
                      value={item.value}
                      onChange={(val) => updateRow(item.id, { value: val })}
                      placeholder={valuePlaceholder}
                      className="w-full rounded bg-transparent px-2 py-1 font-mono text-xs text-forge-text outline-none focus:bg-forge-elevated"
                    />
                  </td>
                  {showDescription && (
                    <td className="px-1.5 py-1">
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) => updateRow(item.id, { description: e.target.value })}
                        placeholder="Description"
                        className="w-full rounded bg-transparent px-2 py-1 text-xs text-forge-muted outline-none focus:bg-forge-elevated focus:text-forge-text"
                      />
                    </td>
                  )}
                  {showSecretToggle && (
                    <td className="px-2 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => updateRow(item.id, { isSecret: !item.isSecret })}
                        title={item.isSecret ? 'Marked as secret' : 'Mark as secret'}
                        className="rounded p-1 text-forge-muted hover:bg-forge-hover hover:text-forge-text"
                      >
                        {item.isSecret ? <EyeOff className="h-3.5 w-3.5 text-amber-400" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </td>
                  )}
                  <td className="px-1 py-1 text-center">
                    <button
                      type="button"
                      onClick={() => removeRow(item.id)}
                      title="Delete row"
                      className="rounded p-1 text-forge-muted hover:bg-red-500/15 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div>
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1.5 rounded-md border border-forge-border bg-forge-elevated px-2.5 py-1 text-xs font-medium text-forge-text hover:bg-forge-hover"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Row
        </button>
      </div>
    </div>
  );
};
