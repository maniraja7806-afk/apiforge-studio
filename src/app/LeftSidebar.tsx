import React from 'react';
import {
  BookOpen,
  Braces,
  Clock,
  FlaskConical,
  FolderKanban,
  Globe,
  Layers,
  Radio,
  Server,
  Settings,
  Variable,
  Webhook,
  Wrench,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { ProtocolWorkspaceMode, SidebarSection } from '../types';
import { CollectionsPanel } from '../features/collections/CollectionsPanel';

const NAV_ITEMS: { id: SidebarSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'collections', label: 'Collections', icon: FolderKanban },
  { id: 'apis', label: 'APIs', icon: Globe },
  { id: 'environments', label: 'Environments', icon: Layers },
  { id: 'history', label: 'History', icon: Clock },
  { id: 'variables', label: 'Variables', icon: Variable },
  { id: 'mock-servers', label: 'Mock Servers', icon: Server },
  { id: 'test-suites', label: 'Test Suites', icon: FlaskConical },
  { id: 'documentation', label: 'Docs', icon: BookOpen },
  { id: 'utilities', label: 'Utilities', icon: Wrench },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const LeftSidebar: React.FC = () => {
  const { sidebarSection, setSidebarSection, protocolMode, setProtocolMode } = useAppStore();

  const showCollectionsDrawer = sidebarSection === 'collections' || sidebarSection === 'apis';

  return (
    <aside className="flex h-full shrink-0 border-r border-forge-border bg-forge-surface">
      {/* Primary Icon Rail */}
      <nav
        aria-label="Primary Sidebar"
        className="flex w-16 flex-col items-center gap-1 overflow-y-auto border-r border-forge-border bg-forge-bg/50 py-2"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = sidebarSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSidebarSection(id)}
              title={label}
              className={`flex w-14 flex-col items-center justify-center gap-1 rounded-lg py-2 text-[10px] transition-colors ${
                active
                  ? 'bg-blue-600/20 font-semibold text-blue-400'
                  : 'text-forge-muted hover:bg-forge-hover hover:text-forge-text'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-[52px]">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Secondary Context Drawer */}
      {showCollectionsDrawer && (
        <div className="flex w-72 flex-col overflow-hidden bg-forge-surface">
          {sidebarSection === 'apis' && (
            <div className="border-b border-forge-border p-2">
              <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-forge-muted">
                API Protocols
              </div>
              <div className="grid grid-cols-2 gap-1 text-xs">
                {(
                  [
                    ['http', 'HTTP / REST', Globe],
                    ['websocket', 'WebSocket', Webhook],
                    ['graphql', 'GraphQL', Braces],
                    ['sse', 'SSE / Stream', Radio],
                  ] as [ProtocolWorkspaceMode, string, React.ComponentType<{ className?: string }>][]
                ).map(([mode, label, PIcon]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setProtocolMode(mode)}
                    className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-left ${
                      protocolMode === mode
                        ? 'border-blue-500/50 bg-blue-500/15 font-medium text-blue-400'
                        : 'border-forge-border bg-forge-bg text-forge-muted hover:text-forge-text'
                    }`}
                  >
                    <PIcon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-hidden">
            <CollectionsPanel />
          </div>
        </div>
      )}
    </aside>
  );
};
