import { useEffect } from 'react';
import { useAppStore } from '../stores/useAppStore';

function matchesCombo(e: KeyboardEvent, combo: string): boolean {
  const parts = combo
    .toLowerCase()
    .split('+')
    .map((p) => p.trim());
  const needCtrl = parts.includes('ctrl') || parts.includes('cmd');
  const needShift = parts.includes('shift');
  const needAlt = parts.includes('alt');
  const keyPart = parts.find((p) => !['ctrl', 'cmd', 'shift', 'alt'].includes(p)) || '';

  const hasCtrl = e.ctrlKey || e.metaKey;
  if (hasCtrl !== needCtrl) return false;
  if (e.shiftKey !== needShift) return false;
  if (e.altKey !== needAlt) return false;
  return e.key.toLowerCase() === keyPart;
}

export function useKeyboardShortcuts() {
  const {
    settings,
    openNewTab,
    saveActiveTab,
    sendActiveRequest,
    createCollection,
    setImportModalOpen,
    setSidebarSection,
    undoActiveTab,
    redoActiveTab,
    closeTab,
    activeTabId,
  } = useAppStore();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const sc = settings.shortcuts;
      if (matchesCombo(e, sc.newRequest)) {
        e.preventDefault();
        openNewTab();
      } else if (matchesCombo(e, sc.saveRequest)) {
        e.preventDefault();
        void saveActiveTab();
      } else if (matchesCombo(e, sc.sendRequest)) {
        e.preventDefault();
        void sendActiveRequest();
      } else if (matchesCombo(e, sc.newCollection)) {
        e.preventDefault();
        const name = window.prompt('New Collection Name:');
        if (name?.trim()) void createCollection(name.trim());
      } else if (matchesCombo(e, sc.importFile)) {
        e.preventDefault();
        setImportModalOpen(true);
      } else if (matchesCombo(e, sc.history)) {
        e.preventDefault();
        setSidebarSection('history');
      } else if (matchesCombo(e, sc.redo)) {
        e.preventDefault();
        redoActiveTab();
      } else if (matchesCombo(e, sc.undo)) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          undoActiveTab();
        }
      } else if (matchesCombo(e, sc.closeTab)) {
        e.preventDefault();
        if (activeTabId) closeTab(activeTabId);
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [
    settings.shortcuts,
    openNewTab,
    saveActiveTab,
    sendActiveRequest,
    createCollection,
    setImportModalOpen,
    setSidebarSection,
    undoActiveTab,
    redoActiveTab,
    closeTab,
    activeTabId,
  ]);
}
