import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  Folder as FolderIcon,
  FolderPlus,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { Collection, Folder, SavedRequest } from '../../types';
import { AuthEditor } from '../authentication/AuthEditor';
import { KeyValueEditor } from '../../components/KeyValueEditor';

export const CollectionsPanel: React.FC = () => {
  const {
    activeWorkspaceId,
    collections,
    folders,
    requests,
    createCollection,
    updateCollection,
    deleteCollection,
    createFolder,
    updateFolder,
    deleteFolder,
    openRequestInTab,
    openNewTab,
    duplicateRequest,
    moveRequest,
    reorderRequest,
    deleteRequest,
  } = useAppStore();

  const [query, setQuery] = useState('');
  const [expandedCols, setExpandedCols] = useState<Record<string, boolean>>({});
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [newColName, setNewColName] = useState('');
  const [creatingCol, setCreatingCol] = useState(false);
  const [editingCol, setEditingCol] = useState<Collection | null>(null);
  const [colModalTab, setColModalTab] = useState<'general' | 'auth' | 'headers' | 'variables'>('general');
  const [movingReq, setMovingReq] = useState<SavedRequest | null>(null);
  const [moveColId, setMoveColId] = useState('');
  const [moveFolderId, setMoveFolderId] = useState('');

  const wsCollections = collections
    .filter((c) => c.workspaceId === activeWorkspaceId)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const isColExpanded = (id: string) => expandedCols[id] ?? true;
  const isFolderExpanded = (id: string) => expandedFolders[id] ?? true;

  const handleCreateCol = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    await createCollection(newColName.trim());
    setNewColName('');
    setCreatingCol(false);
  };

  const renderFolderTree = (colId: string, parentId: string | null, depth: number) => {
    const childFolders = folders
      .filter((f) => f.collectionId === colId && (f.parentId ?? null) === parentId)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const childRequests = requests
      .filter((r) => r.collectionId === colId && (r.folderId ?? null) === parentId)
      .filter((r) =>
        !query.trim()
          ? true
          : r.name.toLowerCase().includes(query.toLowerCase()) ||
            r.url.toLowerCase().includes(query.toLowerCase())
      )
      .sort((a, b) => a.sortOrder - b.sortOrder);

    return (
      <div className="flex flex-col">
        {childFolders.map((folder) => {
          const open = isFolderExpanded(folder.id);
          return (
            <div key={folder.id} style={{ paddingLeft: `${depth * 10}px` }}>
              <div className="group flex items-center gap-1 rounded px-2 py-1 text-xs hover:bg-forge-hover/60">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedFolders((s) => ({ ...s, [folder.id]: !open }))
                  }
                  className="text-forge-muted"
                >
                  {open ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
                <FolderIcon className="h-3.5 w-3.5 text-amber-400" />
                <span className="flex-1 truncate font-medium text-forge-text">{folder.name}</span>
                <div className="hidden items-center gap-0.5 group-hover:flex">
                  <button
                    type="button"
                    title="Add nested folder"
                    onClick={() => {
                      const name = window.prompt('Nested folder name:');
                      if (name?.trim()) void createFolder(colId, name.trim(), folder.id);
                    }}
                    className="rounded p-0.5 text-forge-muted hover:text-forge-text"
                  >
                    <FolderPlus className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="Rename folder"
                    onClick={() => {
                      const name = window.prompt('Rename folder:', folder.name);
                      if (name?.trim()) void updateFolder({ ...folder, name: name.trim() });
                    }}
                    className="rounded p-0.5 text-forge-muted hover:text-forge-text"
                  >
                    <Edit3 className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="Delete folder"
                    onClick={() => void deleteFolder(folder.id)}
                    className="rounded p-0.5 text-forge-muted hover:text-red-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
              {open && renderFolderTree(colId, folder.id, depth + 1)}
            </div>
          );
        })}

        {childRequests.map((req) => (
          <div
            key={req.id}
            style={{ paddingLeft: `${depth * 10 + 14}px` }}
            onClick={() => openRequestInTab(req)}
            className="group flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs hover:bg-forge-hover/70"
          >
            <span className={`w-11 shrink-0 font-mono text-[10px] font-bold method-${req.method}`}>
              {req.method}
            </span>
            <span className="flex-1 truncate text-forge-text">{req.name}</span>
            <div
              className="hidden items-center gap-0.5 group-hover:flex"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                title="Move up"
                onClick={() => void reorderRequest(req.id, 'up')}
                className="rounded p-0.5 text-forge-muted hover:text-forge-text"
              >
                <ArrowUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Move down"
                onClick={() => void reorderRequest(req.id, 'down')}
                className="rounded p-0.5 text-forge-muted hover:text-forge-text"
              >
                <ArrowDown className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Duplicate request"
                onClick={() => void duplicateRequest(req)}
                className="rounded p-0.5 text-forge-muted hover:text-forge-text"
              >
                <Copy className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Move to folder/collection"
                onClick={() => {
                  setMovingReq(req);
                  setMoveColId(req.collectionId);
                  setMoveFolderId(req.folderId || '');
                }}
                className="rounded p-0.5 text-forge-muted hover:text-forge-text"
              >
                <MoreHorizontal className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Delete request"
                onClick={() => void deleteRequest(req.id)}
                className="rounded p-0.5 text-forge-muted hover:text-red-400"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-forge-border px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-forge-muted">
          Collections
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={openNewTab}
            title="New Request"
            className="rounded p-1 text-forge-muted hover:bg-forge-hover hover:text-forge-text"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCreatingCol(true)}
            title="New Collection (Ctrl+Shift+N)"
            className="rounded bg-blue-600/20 px-2 py-0.5 text-[11px] font-medium text-blue-400 hover:bg-blue-600/30"
          >
            + Collection
          </button>
        </div>
      </div>

      <div className="p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-forge-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter collections & requests..."
            className="h-7 w-full rounded-md border border-forge-border bg-forge-bg pl-7 pr-2 text-xs text-forge-text outline-none focus:border-blue-500"
          />
        </div>

        {creatingCol && (
          <form onSubmit={handleCreateCol} className="mt-2 flex items-center gap-1">
            <input
              autoFocus
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="Collection name"
              className="h-7 flex-1 rounded border border-blue-500 bg-forge-bg px-2 text-xs outline-none"
            />
            <button
              type="submit"
              className="h-7 rounded bg-blue-600 px-2 text-xs font-medium text-white"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setCreatingCol(false)}
              className="h-7 rounded px-1.5 text-xs text-forge-muted hover:bg-forge-hover"
            >
              ✕
            </button>
          </form>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-1.5 pb-4">
        {wsCollections.length === 0 ? (
          <div className="p-4 text-center text-xs text-forge-muted">
            No collections in this workspace yet.
          </div>
        ) : (
          wsCollections.map((col) => {
            const open = isColExpanded(col.id);
            return (
              <div key={col.id} className="mb-1.5">
                <div className="group flex items-center gap-1 rounded-md px-2 py-1.5 text-xs hover:bg-forge-hover/60">
                  <button
                    type="button"
                    onClick={() => setExpandedCols((s) => ({ ...s, [col.id]: !open }))}
                    className="text-forge-muted"
                  >
                    {open ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <span className="flex-1 truncate font-semibold text-forge-text">
                    {col.name}
                  </span>
                  {col.isSample && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-400">
                      Sample
                    </span>
                  )}
                  <div className="hidden items-center gap-0.5 group-hover:flex">
                    <button
                      type="button"
                      title="New folder"
                      onClick={() => {
                        const name = window.prompt('Folder name:');
                        if (name?.trim()) void createFolder(col.id, name.trim(), null);
                      }}
                      className="rounded p-0.5 text-forge-muted hover:text-forge-text"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Collection settings, auth, headers & variables"
                      onClick={() => {
                        setEditingCol(structuredClone(col));
                        setColModalTab('general');
                      }}
                      className="rounded p-0.5 text-forge-muted hover:text-forge-text"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete collection"
                      onClick={() => void deleteCollection(col.id)}
                      className="rounded p-0.5 text-forge-muted hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {open && <div className="mt-0.5">{renderFolderTree(col.id, null, 1)}</div>}
              </div>
            );
          })
        )}
      </div>

      {/* Collection Editor Modal */}
      {editingCol && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-forge-border bg-forge-surface p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Edit Collection: {editingCol.name}</h3>
              <button
                type="button"
                onClick={() => setEditingCol(null)}
                className="text-forge-muted hover:text-forge-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-3 flex gap-1 border-b border-forge-border">
              {(['general', 'auth', 'headers', 'variables'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setColModalTab(t)}
                  className={`border-b-2 px-3 py-1.5 text-xs capitalize ${
                    colModalTab === t
                      ? 'border-blue-500 font-medium text-blue-400'
                      : 'border-transparent text-forge-muted'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="min-h-[260px] flex-1 overflow-auto">
              {colModalTab === 'general' && (
                <div className="grid gap-3 text-xs">
                  <div>
                    <label className="mb-1 block text-forge-muted">Collection Name</label>
                    <input
                      value={editingCol.name}
                      onChange={(e) => setEditingCol({ ...editingCol, name: e.target.value })}
                      className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2.5 text-forge-text outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-forge-muted">Description</label>
                    <textarea
                      rows={4}
                      value={editingCol.description}
                      onChange={(e) =>
                        setEditingCol({ ...editingCol, description: e.target.value })
                      }
                      className="w-full rounded border border-forge-border bg-forge-bg p-2.5 text-forge-text outline-none"
                    />
                  </div>
                </div>
              )}
              {colModalTab === 'auth' && (
                <AuthEditor
                  auth={editingCol.auth}
                  allowInherit={false}
                  onChange={(auth) => setEditingCol({ ...editingCol, auth })}
                />
              )}
              {colModalTab === 'headers' && (
                <KeyValueEditor
                  items={editingCol.headers}
                  onChange={(headers) => setEditingCol({ ...editingCol, headers })}
                  keyPlaceholder="Collection Header"
                  valuePlaceholder="Value"
                  showSecretToggle
                />
              )}
              {colModalTab === 'variables' && (
                <KeyValueEditor
                  items={editingCol.variables}
                  onChange={(variables) => setEditingCol({ ...editingCol, variables })}
                  keyPlaceholder="Variable Key"
                  valuePlaceholder="Value"
                  showSecretToggle
                />
              )}
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCol(null)}
                className="rounded-md border border-forge-border px-3 py-1.5 text-xs text-forge-muted hover:bg-forge-hover"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await updateCollection(editingCol);
                  setEditingCol(null);
                }}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
              >
                Save Collection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Move Request Modal */}
      {movingReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-forge-border bg-forge-surface p-4 shadow-2xl">
            <h3 className="mb-3 text-sm font-semibold">Move "{movingReq.name}"</h3>
            <div className="grid gap-3 text-xs">
              <div>
                <label className="mb-1 block text-forge-muted">Target Collection</label>
                <select
                  value={moveColId}
                  onChange={(e) => {
                    setMoveColId(e.target.value);
                    setMoveFolderId('');
                  }}
                  className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 text-forge-text"
                >
                  {wsCollections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-forge-muted">Target Folder</label>
                <select
                  value={moveFolderId}
                  onChange={(e) => setMoveFolderId(e.target.value)}
                  className="h-8 w-full rounded border border-forge-border bg-forge-bg px-2 text-forge-text"
                >
                  <option value="">Collection Root</option>
                  {folders
                    .filter((f) => f.collectionId === moveColId)
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMovingReq(null)}
                  className="rounded border border-forge-border px-3 py-1.5 text-forge-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await moveRequest(movingReq.id, moveColId, moveFolderId || null);
                    setMovingReq(null);
                  }}
                  className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white"
                >
                  Move
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
