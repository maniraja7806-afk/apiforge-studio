import { create } from 'zustand';
import { tauriApi, isTauriRuntime } from '../services/tauri';
import {
  AppSettings,
  AuthConfig,
  Collection,
  ConsoleLogEntry,
  DocumentationGroup,
  Environment,
  Folder,
  HistoryEntry,
  HttpExecutionResponse,
  KeyValueItem,
  MockIncomingLog,
  MockRoute,
  MockServerConfig,
  ProtocolWorkspaceMode,
  RequestBodyConfig,
  RequestSettings,
  RequestTabDraft,
  SavedRequest,
  ShortcutMap,
  SidebarSection,
  TestRunRecord,
  Variable,
  VariableScope,
  Workspace,
  WorkspaceBundle,
} from '../types';
import {
  buildResolvedExecutionPayload,
  collectScopedVariables,
  redactSecretsInText,
  redactSnapshotForHistory,
} from '../utils/variables';

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  newRequest: 'Ctrl+N',
  saveRequest: 'Ctrl+S',
  sendRequest: 'Ctrl+Enter',
  newCollection: 'Ctrl+Shift+N',
  importFile: 'Ctrl+O',
  search: 'Ctrl+F',
  history: 'Ctrl+H',
  undo: 'Ctrl+Z',
  redo: 'Ctrl+Shift+Z',
  closeTab: 'Ctrl+W',
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'dark',
  defaultTimeoutMs: 30000,
  verifySslByDefault: true,
  followRedirectsByDefault: true,
  maxHistoryEntries: 500,
  maxConcurrentRequests: 16,
  shortcuts: DEFAULT_SHORTCUTS,
};

export function createEmptyAuth(authType: AuthConfig['authType'] = 'none'): AuthConfig {
  return {
    authType,
    username: '',
    password: '',
    token: '',
    apiKeyName: '',
    apiKeyValue: '',
    apiKeyIn: 'header',
    oauth2: {
      grantType: 'client_credentials',
      authUrl: '',
      tokenUrl: '',
      clientId: '',
      clientSecret: '',
      scope: '',
      redirectUri: '',
      accessToken: '',
      refreshToken: '',
      tokenType: 'Bearer',
      expiresAt: null,
    },
  };
}

export function createEmptyBody(): RequestBodyConfig {
  return {
    mode: 'none',
    raw: '',
    urlEncoded: [],
    formData: [],
    binaryFilePath: '',
  };
}

export function createEmptyRequestSettings(appSettings = DEFAULT_APP_SETTINGS): RequestSettings {
  return {
    timeoutMs: appSettings.defaultTimeoutMs,
    followRedirects: appSettings.followRedirectsByDefault,
    maxRedirects: 10,
    verifySsl: appSettings.verifySslByDefault,
    proxyUrl: '',
  };
}

export function createNewTabDraft(appSettings = DEFAULT_APP_SETTINGS): RequestTabDraft {
  return {
    tabId: crypto.randomUUID(),
    name: 'Untitled Request',
    description: '',
    method: 'GET',
    url: '',
    params: [],
    headers: [],
    cookies: [],
    body: createEmptyBody(),
    auth: createEmptyAuth('none'),
    settings: createEmptyRequestSettings(appSettings),
    preRequestScript: '',
    testScript: '',
    dirty: false,
    isSending: false,
    activeSubTab: 'params',
    lastResponse: null,
    previousResponse: null,
    lastAssertions: [],
    lastPreScriptError: null,
    lastTestScriptError: null,
  };
}

export function savedRequestToTab(req: SavedRequest): RequestTabDraft {
  return {
    tabId: crypto.randomUUID(),
    savedRequestId: req.id,
    collectionId: req.collectionId,
    folderId: req.folderId ?? null,
    name: req.name,
    description: req.description,
    method: req.method,
    url: req.url,
    params: structuredClone(req.params),
    headers: structuredClone(req.headers),
    cookies: [],
    body: structuredClone(req.body),
    auth: structuredClone(req.auth),
    settings: structuredClone(req.settings),
    preRequestScript: req.preRequestScript,
    testScript: req.testScript,
    dirty: false,
    isSending: false,
    activeSubTab: 'params',
    lastResponse: null,
    previousResponse: null,
    lastAssertions: [],
  };
}

interface AppStoreState {
  initialized: boolean;
  loadingError: string | null;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  collections: Collection[];
  folders: Folder[];
  requests: SavedRequest[];
  environments: Environment[];
  variables: Variable[];
  history: HistoryEntry[];
  testRuns: TestRunRecord[];
  mockServers: MockServerConfig[];
  mockRoutes: MockRoute[];
  mockLogs: MockIncomingLog[];
  documentationGroups: DocumentationGroup[];
  settings: AppSettings;

  sidebarSection: SidebarSection;
  protocolMode: ProtocolWorkspaceMode;
  tabs: RequestTabDraft[];
  activeTabId: string;
  undoStack: Record<string, RequestTabDraft[]>;
  redoStack: Record<string, RequestTabDraft[]>;

  consoleOpen: boolean;
  consoleLogs: ConsoleLogEntry[];
  importModalOpen: boolean;
  exportModalOpen: boolean;

  initApp: () => Promise<void>;
  persistSessionState: () => void;

  setSidebarSection: (section: SidebarSection) => void;
  setProtocolMode: (mode: ProtocolWorkspaceMode) => void;
  setConsoleOpen: (open: boolean) => void;
  addConsoleLog: (entry: Omit<ConsoleLogEntry, 'id' | 'timestamp'>) => void;
  clearConsoleLogs: () => void;
  setImportModalOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean) => void;

  // Workspaces
  setActiveWorkspace: (id: string) => void;
  createWorkspace: (name: string, description?: string) => Promise<Workspace>;
  deleteWorkspace: (id: string) => Promise<void>;

  // Tabs & Undo/Redo
  openNewTab: () => void;
  openRequestInTab: (req: SavedRequest) => void;
  openTabDraft: (draft: RequestTabDraft) => void;
  setActiveTab: (tabId: string) => void;
  closeTab: (tabId: string) => void;
  updateActiveTab: (updater: (tab: RequestTabDraft) => RequestTabDraft, pushUndo?: boolean) => void;
  undoActiveTab: () => void;
  redoActiveTab: () => void;
  saveActiveTab: (targetCollectionId?: string, targetFolderId?: string | null) => Promise<SavedRequest | null>;

  // Execution
  sendActiveRequest: () => Promise<void>;
  cancelActiveRequest: () => Promise<void>;

  // Collections / Folders / Requests CRUD
  createCollection: (name: string, description?: string) => Promise<Collection>;
  updateCollection: (col: Collection) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;
  createFolder: (collectionId: string, name: string, parentId?: string | null) => Promise<Folder>;
  updateFolder: (folder: Folder) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  duplicateRequest: (req: SavedRequest) => Promise<SavedRequest>;
  moveRequest: (reqId: string, targetCollectionId: string, targetFolderId: string | null) => Promise<void>;
  reorderRequest: (reqId: string, direction: 'up' | 'down') => Promise<void>;
  deleteRequest: (id: string) => Promise<void>;

  // Environments & Variables
  createEnvironment: (name: string) => Promise<Environment>;
  setActiveEnvironment: (envId: string | null) => Promise<void>;
  deleteEnvironment: (id: string) => Promise<void>;
  upsertVariable: (params: {
    id?: string;
    scope: VariableScope;
    scopeId: string;
    key: string;
    value: string;
    isSecret: boolean;
    enabled?: boolean;
    description?: string;
  }) => Promise<void>;
  setScopedVariableValue: (scope: VariableScope, scopeId: string, key: string, value: string | null) => Promise<void>;
  deleteVariable: (id: string) => Promise<void>;

  // History
  deleteHistoryEntry: (id: string) => Promise<void>;
  clearHistory: () => Promise<void>;
  reopenHistoryEntry: (entry: HistoryEntry) => void;

  // Test Runs
  saveTestRun: (run: TestRunRecord) => Promise<void>;

  // Mock Servers
  createMockServer: (name: string, port: number) => Promise<MockServerConfig>;
  deleteMockServer: (id: string) => Promise<void>;
  upsertMockRoute: (route: MockRoute) => Promise<void>;
  deleteMockRoute: (serverId: string, id: string) => Promise<void>;
  startMockServer: (serverId: string) => Promise<number>;
  stopMockServer: (serverId: string) => Promise<void>;
  refreshMockLogs: (serverId: string) => Promise<void>;
  clearMockLogs: (serverId: string) => Promise<void>;
  pushMockIncomingLog: (log: MockIncomingLog) => void;

  // Documentation
  upsertDocumentationGroup: (group: DocumentationGroup) => Promise<void>;
  deleteDocumentationGroup: (id: string) => Promise<void>;

  // Settings
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;

  // Bulk import merge
  applyImportedData: (data: {
    collections: Collection[];
    folders: Folder[];
    requests: SavedRequest[];
    environments: Environment[];
    variables: Variable[];
  }) => Promise<void>;

  getBundleSnapshot: () => WorkspaceBundle;
}

const nowIso = () => new Date().toISOString();

function applyThemeToDocument(theme: 'dark' | 'light') {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.remove('dark', 'light');
  document.documentElement.classList.add(theme);
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  initialized: false,
  loadingError: null,
  workspaces: [],
  activeWorkspaceId: '',
  collections: [],
  folders: [],
  requests: [],
  environments: [],
  variables: [],
  history: [],
  testRuns: [],
  mockServers: [],
  mockRoutes: [],
  mockLogs: [],
  documentationGroups: [],
  settings: DEFAULT_APP_SETTINGS,

  sidebarSection: 'collections',
  protocolMode: 'http',
  tabs: [createNewTabDraft()],
  activeTabId: '',
  undoStack: {},
  redoStack: {},

  consoleOpen: false,
  consoleLogs: [],
  importModalOpen: false,
  exportModalOpen: false,

  initApp: async () => {
    try {
      if (!isTauriRuntime()) {
        // Fallback initialization when running pure Vitest / Vite browser preview
        const ts = nowIso();
        const ws: Workspace = {
          id: 'ws-browser',
          name: 'Default Workspace',
          description: 'Browser test workspace',
          createdAt: ts,
          updatedAt: ts,
        };
        const tab = createNewTabDraft();
        set({
          initialized: true,
          workspaces: [ws],
          activeWorkspaceId: ws.id,
          tabs: [tab],
          activeTabId: tab.tabId,
        });
        return;
      }

      const bundle = await tauriApi.loadWorkspaceBundle();
      const mergedSettings: AppSettings = {
        ...DEFAULT_APP_SETTINGS,
        ...(bundle.appSettings || {}),
        shortcuts: {
          ...DEFAULT_SHORTCUTS,
          ...((bundle.appSettings?.shortcuts as Partial<ShortcutMap>) || {}),
        },
      };
      applyThemeToDocument(mergedSettings.theme);

      const savedWsId = typeof bundle.appState?.activeWorkspaceId === 'string'
        ? bundle.appState.activeWorkspaceId
        : '';
      const activeWsId = bundle.workspaces.some((w) => w.id === savedWsId)
        ? savedWsId
        : bundle.workspaces[0]?.id || '';

      let restoredTabs: RequestTabDraft[] = [];
      if (Array.isArray(bundle.appState?.openTabs)) {
        restoredTabs = (bundle.appState.openTabs as RequestTabDraft[]).map((t) => ({
          ...t,
          isSending: false,
        }));
      }
      if (restoredTabs.length === 0) {
        const firstSample = bundle.requests[0];
        restoredTabs = [firstSample ? savedRequestToTab(firstSample) : createNewTabDraft(mergedSettings)];
      }
      const savedActiveTab = typeof bundle.appState?.activeTabId === 'string' ? bundle.appState.activeTabId : '';
      const activeTabId = restoredTabs.some((t) => t.tabId === savedActiveTab)
        ? savedActiveTab
        : restoredTabs[0].tabId;

      set({
        initialized: true,
        workspaces: bundle.workspaces,
        activeWorkspaceId: activeWsId,
        collections: bundle.collections,
        folders: bundle.folders,
        requests: bundle.requests,
        environments: bundle.environments,
        variables: bundle.variables,
        history: bundle.history,
        testRuns: bundle.testRuns,
        mockServers: bundle.mockServers,
        mockRoutes: bundle.mockRoutes,
        documentationGroups: bundle.documentationGroups,
        settings: mergedSettings,
        tabs: restoredTabs,
        activeTabId,
      });

      // Listen for incoming mock server logs
      await tauriApi.listenEvent<MockIncomingLog>('mock:request', (log) => {
        get().pushMockIncomingLog(log);
      });
    } catch (err) {
      set({
        initialized: true,
        loadingError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  persistSessionState: () => {
    if (!isTauriRuntime()) return;
    const { activeWorkspaceId, tabs, activeTabId } = get();
    const compactTabs = tabs.map((t) => ({
      ...t,
      lastResponse: undefined,
      previousResponse: undefined,
      isSending: false,
    }));
    void tauriApi.saveAppState('activeWorkspaceId', activeWorkspaceId);
    void tauriApi.saveAppState('openTabs', compactTabs);
    void tauriApi.saveAppState('activeTabId', activeTabId);
  },

  setSidebarSection: (sidebarSection) => set({ sidebarSection }),
  setProtocolMode: (protocolMode) => set({ protocolMode }),
  setConsoleOpen: (consoleOpen) => set({ consoleOpen }),
  setImportModalOpen: (importModalOpen) => set({ importModalOpen }),
  setExportModalOpen: (exportModalOpen) => set({ exportModalOpen }),

  addConsoleLog: (entry) =>
    set((s) => ({
      consoleLogs: [
        {
          ...entry,
          id: crypto.randomUUID(),
          timestamp: new Date().toLocaleTimeString(),
        },
        ...s.consoleLogs,
      ].slice(0, 400),
    })),

  clearConsoleLogs: () => set({ consoleLogs: [] }),

  setActiveWorkspace: (id) => {
    set({ activeWorkspaceId: id });
    get().persistSessionState();
  },

  createWorkspace: async (name, description = '') => {
    const ts = nowIso();
    const ws: Workspace = {
      id: crypto.randomUUID(),
      name: name.trim() || 'New Workspace',
      description,
      createdAt: ts,
      updatedAt: ts,
    };
    if (isTauriRuntime()) await tauriApi.upsertWorkspace(ws);
    set((s) => ({ workspaces: [...s.workspaces, ws], activeWorkspaceId: ws.id }));
    get().persistSessionState();
    return ws;
  },

  deleteWorkspace: async (id) => {
    const { workspaces } = get();
    if (workspaces.length <= 1) return;
    if (isTauriRuntime()) await tauriApi.deleteWorkspace(id);
    set((s) => {
      const remaining = s.workspaces.filter((w) => w.id !== id);
      return {
        workspaces: remaining,
        activeWorkspaceId: s.activeWorkspaceId === id ? remaining[0].id : s.activeWorkspaceId,
      };
    });
    get().persistSessionState();
  },

  openNewTab: () => {
    const draft = createNewTabDraft(get().settings);
    set((s) => ({
      tabs: [...s.tabs, draft],
      activeTabId: draft.tabId,
      protocolMode: 'http',
    }));
    get().persistSessionState();
  },

  openRequestInTab: (req) => {
    const existing = get().tabs.find((t) => t.savedRequestId === req.id);
    if (existing) {
      set({ activeTabId: existing.tabId, protocolMode: 'http' });
      get().persistSessionState();
      return;
    }
    const tab = savedRequestToTab(req);
    set((s) => ({
      tabs: [...s.tabs, tab],
      activeTabId: tab.tabId,
      protocolMode: 'http',
    }));
    get().persistSessionState();
  },

  openTabDraft: (draft) => {
    set((s) => ({
      tabs: [...s.tabs, draft],
      activeTabId: draft.tabId,
      protocolMode: 'http',
    }));
    get().persistSessionState();
  },

  setActiveTab: (activeTabId) => {
    set({ activeTabId });
    get().persistSessionState();
  },

  closeTab: (tabId) => {
    set((s) => {
      const idx = s.tabs.findIndex((t) => t.tabId === tabId);
      let nextTabs = s.tabs.filter((t) => t.tabId !== tabId);
      if (nextTabs.length === 0) {
        nextTabs = [createNewTabDraft(s.settings)];
      }
      const nextActive =
        s.activeTabId === tabId
          ? nextTabs[Math.max(0, Math.min(idx, nextTabs.length - 1))].tabId
          : s.activeTabId;
      return { tabs: nextTabs, activeTabId: nextActive };
    });
    get().persistSessionState();
  },

  updateActiveTab: (updater, pushUndo = true) => {
    const { activeTabId, tabs, undoStack } = get();
    const current = tabs.find((t) => t.tabId === activeTabId);
    if (!current) return;
    const updated = updater(current);
    set({
      tabs: tabs.map((t) => (t.tabId === activeTabId ? updated : t)),
      undoStack: pushUndo
        ? {
            ...undoStack,
            [activeTabId]: [...(undoStack[activeTabId] || []).slice(-29), current],
          }
        : undoStack,
      redoStack: pushUndo ? { ...get().redoStack, [activeTabId]: [] } : get().redoStack,
    });
  },

  undoActiveTab: () => {
    const { activeTabId, tabs, undoStack, redoStack } = get();
    const stack = undoStack[activeTabId] || [];
    if (stack.length === 0) return;
    const current = tabs.find((t) => t.tabId === activeTabId);
    if (!current) return;
    const prev = stack[stack.length - 1];
    set({
      tabs: tabs.map((t) => (t.tabId === activeTabId ? prev : t)),
      undoStack: { ...undoStack, [activeTabId]: stack.slice(0, -1) },
      redoStack: {
        ...redoStack,
        [activeTabId]: [...(redoStack[activeTabId] || []), current],
      },
    });
  },

  redoActiveTab: () => {
    const { activeTabId, tabs, undoStack, redoStack } = get();
    const stack = redoStack[activeTabId] || [];
    if (stack.length === 0) return;
    const current = tabs.find((t) => t.tabId === activeTabId);
    if (!current) return;
    const next = stack[stack.length - 1];
    set({
      tabs: tabs.map((t) => (t.tabId === activeTabId ? next : t)),
      redoStack: { ...redoStack, [activeTabId]: stack.slice(0, -1) },
      undoStack: {
        ...undoStack,
        [activeTabId]: [...(undoStack[activeTabId] || []), current],
      },
    });
  },

  saveActiveTab: async (targetCollectionId, targetFolderId) => {
    const state = get();
    const tab = state.tabs.find((t) => t.tabId === state.activeTabId);
    if (!tab) return null;

    let colId = targetCollectionId || tab.collectionId;
    if (!colId) {
      const wsCols = state.collections.filter((c) => c.workspaceId === state.activeWorkspaceId);
      if (wsCols.length > 0) {
        colId = wsCols[0].id;
      } else {
        const created = await state.createCollection('My Collection');
        colId = created.id;
      }
    }

    const ts = nowIso();
    const existing = tab.savedRequestId
      ? state.requests.find((r) => r.id === tab.savedRequestId)
      : undefined;

    const saved: SavedRequest = {
      id: existing?.id || crypto.randomUUID(),
      collectionId: colId,
      folderId: targetFolderId !== undefined ? targetFolderId : tab.folderId ?? null,
      name: tab.name.trim() || tab.url || 'Saved Request',
      description: tab.description,
      method: tab.method,
      url: tab.url,
      params: structuredClone(tab.params),
      headers: structuredClone(tab.headers),
      body: structuredClone(tab.body),
      auth: structuredClone(tab.auth),
      settings: structuredClone(tab.settings),
      preRequestScript: tab.preRequestScript,
      testScript: tab.testScript,
      sortOrder: existing?.sortOrder ?? state.requests.filter((r) => r.collectionId === colId).length,
      createdAt: existing?.createdAt || ts,
      updatedAt: ts,
    };

    if (isTauriRuntime()) {
      await tauriApi.upsertRequest(saved);
    }

    set((s) => ({
      requests: existing
        ? s.requests.map((r) => (r.id === saved.id ? saved : r))
        : [...s.requests, saved],
      tabs: s.tabs.map((t) =>
        t.tabId === tab.tabId
          ? {
              ...t,
              savedRequestId: saved.id,
              collectionId: saved.collectionId,
              folderId: saved.folderId ?? null,
              name: saved.name,
              dirty: false,
            }
          : t
      ),
    }));
    get().persistSessionState();
    return saved;
  },

  sendActiveRequest: async () => {
    const state = get();
    const tab = state.tabs.find((t) => t.tabId === state.activeTabId);
    if (!tab || !tab.url.trim()) return;

    const activeEnv = state.environments.find(
      (e) => e.workspaceId === state.activeWorkspaceId && e.isActive
    );
    const collection = state.collections.find((c) => c.id === tab.collectionId);
    const folder = state.folders.find((f) => f.id === tab.folderId);

    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.tabId === tab.tabId
          ? { ...t, isSending: true, lastPreScriptError: null, lastTestScriptError: null }
          : t
      ),
    }));

    try {
      let scoped = collectScopedVariables({
        variables: get().variables,
        workspaceId: state.activeWorkspaceId,
        activeEnvironmentId: activeEnv?.id,
        collection,
      });

      let payload = buildResolvedExecutionPayload(tab, scoped.map, collection, folder);

      // 1. Pre-request script in sandbox
      let preError: string | null = null;
      if (tab.preRequestScript.trim() && isTauriRuntime()) {
        const preRes = await tauriApi.executeScript({
          script: tab.preRequestScript,
          phase: 'pre_request',
          envVars: scoped.envVars,
          globalVars: scoped.globalVars,
          collectionVars: scoped.collectionVars,
          localVars: scoped.localVars,
          request: payload,
          response: null,
        });
        for (const l of preRes.logs) {
          get().addConsoleLog({
            category: 'script',
            level: l.level === 'error' ? 'error' : l.level === 'warn' ? 'warn' : 'info',
            title: `[Pre-request] ${tab.name}`,
            detail: redactSecretsInText(l.message, scoped.secrets),
          });
        }
        if (preRes.error) {
          preError = preRes.error;
          get().addConsoleLog({
            category: 'error',
            level: 'error',
            title: `Pre-request Script Error (${tab.name})`,
            detail: preRes.error,
          });
        }
        // Apply variable mutations
        for (const [k, v] of Object.entries(preRes.updatedEnvVars)) {
          if (activeEnv) await get().setScopedVariableValue('environment', activeEnv.id, k, v);
        }
        for (const [k, v] of Object.entries(preRes.updatedGlobalVars)) {
          await get().setScopedVariableValue('global', '', k, v);
        }
        for (const [k, v] of Object.entries(preRes.updatedCollectionVars)) {
          if (collection) await get().setScopedVariableValue('collection', collection.id, k, v);
        }
        for (const [k, v] of Object.entries(preRes.updatedLocalVars)) {
          await get().setScopedVariableValue('local', '', k, v);
        }

        // Re-resolve after pre-request script updates
        scoped = collectScopedVariables({
          variables: get().variables,
          workspaceId: state.activeWorkspaceId,
          activeEnvironmentId: activeEnv?.id,
          collection,
        });
        payload = buildResolvedExecutionPayload(tab, scoped.map, collection, folder);

        if (preRes.modifiedRequest) {
          if (preRes.modifiedRequest.url) payload.url = preRes.modifiedRequest.url;
          if (preRes.modifiedRequest.method) payload.method = preRes.modifiedRequest.method;
          if (preRes.modifiedRequest.bodyRaw !== undefined && preRes.modifiedRequest.bodyRaw !== null) {
            payload.body.raw = preRes.modifiedRequest.bodyRaw;
          }
          for (const rem of preRes.modifiedRequest.removeHeaders || []) {
            payload.headers = payload.headers.filter((h) => h.key.toLowerCase() !== rem.toLowerCase());
          }
          for (const [hk, hv] of Object.entries(preRes.modifiedRequest.addHeaders || {})) {
            const idx = payload.headers.findIndex((h) => h.key.toLowerCase() === hk.toLowerCase());
            if (idx >= 0) payload.headers[idx].value = hv;
            else payload.headers.push({ id: crypto.randomUUID(), key: hk, value: hv, description: '', enabled: true });
          }
        }
      }

      // 2. Real HTTP execution via Rust reqwest
      const response: HttpExecutionResponse = await tauriApi.executeHttpRequest(payload);

      const safeUrl = redactSecretsInText(payload.url, scoped.secrets);
      if (response.error) {
        get().addConsoleLog({
          category: 'error',
          level: 'error',
          title: `${payload.method} ${safeUrl} FAILED (${response.errorKind || 'error'})`,
          detail: redactSecretsInText(response.error, scoped.secrets),
        });
      } else {
        get().addConsoleLog({
          category: 'request',
          level: response.ok ? 'success' : 'warn',
          title: `${payload.method} ${safeUrl} -> ${response.status} ${response.statusText}`,
          detail: `${response.timing.totalMs} ms · ${response.sizeBytes} bytes`,
        });
        get().addConsoleLog({
          category: 'network',
          level: 'info',
          title: `Network Timing (${payload.method} ${safeUrl})`,
          detail: `DNS: ${response.timing.dnsMs}ms | TCP: ${response.timing.tcpMs}ms | TTFB: ${response.timing.ttfbMs}ms | Download: ${response.timing.downloadMs}ms | Remote: ${response.remoteAddr || 'N/A'} | TLS: ${response.tlsInfo || 'Plain HTTP'}${response.redirects.length ? ` | Redirects: ${response.redirects.map((r) => `${r.status}->${r.url}`).join(', ')}` : ''}`,
        });
      }

      // 3. Test script in sandbox
      let assertions = tab.lastAssertions || [];
      let testError: string | null = null;
      if (tab.testScript.trim() && isTauriRuntime()) {
        const testRes = await tauriApi.executeScript({
          script: tab.testScript,
          phase: 'test',
          envVars: scoped.envVars,
          globalVars: scoped.globalVars,
          collectionVars: scoped.collectionVars,
          localVars: scoped.localVars,
          request: payload,
          response,
        });
        assertions = testRes.assertions;
        testError = testRes.error ?? null;
        for (const l of testRes.logs) {
          get().addConsoleLog({
            category: 'script',
            level: l.level === 'error' ? 'error' : l.level === 'warn' ? 'warn' : 'info',
            title: `[Test Script] ${tab.name}`,
            detail: redactSecretsInText(l.message, scoped.secrets),
          });
        }
        if (testRes.error) {
          get().addConsoleLog({
            category: 'error',
            level: 'error',
            title: `Test Script Error (${tab.name})`,
            detail: testRes.error,
          });
        }
        for (const [k, v] of Object.entries(testRes.updatedEnvVars)) {
          if (activeEnv) await get().setScopedVariableValue('environment', activeEnv.id, k, v);
        }
        for (const [k, v] of Object.entries(testRes.updatedGlobalVars)) {
          await get().setScopedVariableValue('global', '', k, v);
        }
        for (const [k, v] of Object.entries(testRes.updatedCollectionVars)) {
          if (collection) await get().setScopedVariableValue('collection', collection.id, k, v);
        }
      } else {
        assertions = [];
      }

      // 4. Persist History (secrets scrubbed!)
      const histEntry: HistoryEntry = {
        id: crypto.randomUUID(),
        workspaceId: state.activeWorkspaceId,
        method: payload.method,
        url: safeUrl,
        requestSnapshotJson: redactSnapshotForHistory(tab, scoped.secrets),
        statusCode: response.status || null,
        statusText: response.statusText,
        durationMs: response.timing.totalMs,
        sizeBytes: response.sizeBytes,
        collectionName: collection?.name || '',
        environmentName: activeEnv?.name || '',
        errorMessage: response.error ? redactSecretsInText(response.error, scoped.secrets) : null,
        createdAt: nowIso(),
      };
      if (isTauriRuntime()) {
        await tauriApi.insertHistory(histEntry, state.settings.maxHistoryEntries);
      }

      set((s) => ({
        history: [histEntry, ...s.history].slice(0, s.settings.maxHistoryEntries),
        tabs: s.tabs.map((t) =>
          t.tabId === tab.tabId
            ? {
                ...t,
                isSending: false,
                previousResponse: t.lastResponse ?? t.previousResponse,
                lastResponse: response,
                lastAssertions: assertions,
                lastPreScriptError: preError,
                lastTestScriptError: testError,
              }
            : t
        ),
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      get().addConsoleLog({
        category: 'error',
        level: 'error',
        title: `Execution Error (${tab.name})`,
        detail: msg,
      });
      set((s) => ({
        tabs: s.tabs.map((t) => (t.tabId === tab.tabId ? { ...t, isSending: false } : t)),
      }));
    }
  },

  cancelActiveRequest: async () => {
    const { activeTabId } = get();
    if (isTauriRuntime() && activeTabId) {
      await tauriApi.cancelHttpRequest(activeTabId);
    }
  },

  createCollection: async (name, description = '') => {
    const ts = nowIso();
    const { activeWorkspaceId, collections } = get();
    const col: Collection = {
      id: crypto.randomUUID(),
      workspaceId: activeWorkspaceId,
      name: name.trim() || 'New Collection',
      description,
      auth: createEmptyAuth('none'),
      headers: [],
      variables: [],
      sortOrder: collections.length,
      isSample: false,
      createdAt: ts,
      updatedAt: ts,
    };
    if (isTauriRuntime()) await tauriApi.upsertCollection(col);
    set((s) => ({ collections: [...s.collections, col] }));
    return col;
  },

  updateCollection: async (col) => {
    const updated = { ...col, updatedAt: nowIso() };
    if (isTauriRuntime()) await tauriApi.upsertCollection(updated);
    set((s) => ({ collections: s.collections.map((c) => (c.id === updated.id ? updated : c)) }));
  },

  deleteCollection: async (id) => {
    if (isTauriRuntime()) await tauriApi.deleteCollection(id);
    set((s) => ({
      collections: s.collections.filter((c) => c.id !== id),
      folders: s.folders.filter((f) => f.collectionId !== id),
      requests: s.requests.filter((r) => r.collectionId !== id),
    }));
  },

  createFolder: async (collectionId, name, parentId = null) => {
    const ts = nowIso();
    const folder: Folder = {
      id: crypto.randomUUID(),
      collectionId,
      parentId,
      name: name.trim() || 'New Folder',
      description: '',
      auth: createEmptyAuth('inherit'),
      sortOrder: get().folders.filter((f) => f.collectionId === collectionId).length,
      createdAt: ts,
      updatedAt: ts,
    };
    if (isTauriRuntime()) await tauriApi.upsertFolder(folder);
    set((s) => ({ folders: [...s.folders, folder] }));
    return folder;
  },

  updateFolder: async (folder) => {
    const updated = { ...folder, updatedAt: nowIso() };
    if (isTauriRuntime()) await tauriApi.upsertFolder(updated);
    set((s) => ({ folders: s.folders.map((f) => (f.id === updated.id ? updated : f)) }));
  },

  deleteFolder: async (id) => {
    if (isTauriRuntime()) await tauriApi.deleteFolder(id);
    set((s) => ({
      folders: s.folders.filter((f) => f.id !== id && f.parentId !== id),
      requests: s.requests.filter((r) => r.folderId !== id),
    }));
  },

  duplicateRequest: async (req) => {
    const ts = nowIso();
    const copy: SavedRequest = {
      ...structuredClone(req),
      id: crypto.randomUUID(),
      name: `${req.name} (Copy)`,
      sortOrder: req.sortOrder + 1,
      createdAt: ts,
      updatedAt: ts,
    };
    if (isTauriRuntime()) await tauriApi.upsertRequest(copy);
    set((s) => ({ requests: [...s.requests, copy] }));
    return copy;
  },

  moveRequest: async (reqId, targetCollectionId, targetFolderId) => {
    const req = get().requests.find((r) => r.id === reqId);
    if (!req) return;
    const updated = {
      ...req,
      collectionId: targetCollectionId,
      folderId: targetFolderId,
      updatedAt: nowIso(),
    };
    if (isTauriRuntime()) await tauriApi.upsertRequest(updated);
    set((s) => ({ requests: s.requests.map((r) => (r.id === reqId ? updated : r)) }));
  },

  reorderRequest: async (reqId, direction) => {
    const { requests } = get();
    const target = requests.find((r) => r.id === reqId);
    if (!target) return;
    const siblings = requests
      .filter((r) => r.collectionId === target.collectionId && (r.folderId ?? null) === (target.folderId ?? null))
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = siblings.findIndex((r) => r.id === reqId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= siblings.length) return;

    const a = { ...siblings[idx], sortOrder: swapIdx, updatedAt: nowIso() };
    const b = { ...siblings[swapIdx], sortOrder: idx, updatedAt: nowIso() };
    if (isTauriRuntime()) {
      await tauriApi.upsertRequest(a);
      await tauriApi.upsertRequest(b);
    }
    set((s) => ({
      requests: s.requests.map((r) => (r.id === a.id ? a : r.id === b.id ? b : r)),
    }));
  },

  deleteRequest: async (id) => {
    if (isTauriRuntime()) await tauriApi.deleteRequest(id);
    set((s) => ({ requests: s.requests.filter((r) => r.id !== id) }));
  },

  createEnvironment: async (name) => {
    const ts = nowIso();
    const env: Environment = {
      id: crypto.randomUUID(),
      workspaceId: get().activeWorkspaceId,
      name: name.trim() || 'New Environment',
      isActive: false,
      createdAt: ts,
      updatedAt: ts,
    };
    if (isTauriRuntime()) await tauriApi.upsertEnvironment(env);
    set((s) => ({ environments: [...s.environments, env] }));
    return env;
  },

  setActiveEnvironment: async (envId) => {
    const { environments, activeWorkspaceId } = get();
    const next = environments.map((e) =>
      e.workspaceId === activeWorkspaceId ? { ...e, isActive: e.id === envId, updatedAt: nowIso() } : e
    );
    if (isTauriRuntime()) {
      for (const e of next.filter((x) => x.workspaceId === activeWorkspaceId)) {
        if (e.isActive) await tauriApi.upsertEnvironment(e);
      }
      if (envId === null) {
        const prevActive = environments.find((e) => e.workspaceId === activeWorkspaceId && e.isActive);
        if (prevActive) await tauriApi.upsertEnvironment({ ...prevActive, isActive: false, updatedAt: nowIso() });
      }
    }
    set({ environments: next });
  },

  deleteEnvironment: async (id) => {
    if (isTauriRuntime()) await tauriApi.deleteEnvironment(id);
    set((s) => ({
      environments: s.environments.filter((e) => e.id !== id),
      variables: s.variables.filter((v) => !(v.scope === 'environment' && v.scopeId === id)),
    }));
  },

  upsertVariable: async (params) => {
    const ts = nowIso();
    const { activeWorkspaceId, variables } = get();
    const existing = params.id ? variables.find((v) => v.id === params.id) : undefined;
    const variable: Variable = {
      id: existing?.id || crypto.randomUUID(),
      workspaceId: activeWorkspaceId,
      scope: params.scope,
      scopeId: params.scopeId,
      key: params.key,
      value: params.value,
      isSecret: params.isSecret,
      enabled: params.enabled ?? existing?.enabled ?? true,
      description: params.description ?? existing?.description ?? '',
      createdAt: existing?.createdAt || ts,
      updatedAt: ts,
    };
    if (isTauriRuntime()) await tauriApi.upsertVariable(variable);
    set((s) => ({
      variables: existing
        ? s.variables.map((v) => (v.id === variable.id ? variable : v))
        : [...s.variables, variable],
    }));
  },

  setScopedVariableValue: async (scope, scopeId, key, value) => {
    const { variables, activeWorkspaceId } = get();
    const existing = variables.find(
      (v) => v.workspaceId === activeWorkspaceId && v.scope === scope && v.scopeId === scopeId && v.key === key
    );
    if (value === null) {
      if (existing) await get().deleteVariable(existing.id);
      return;
    }
    await get().upsertVariable({
      id: existing?.id,
      scope,
      scopeId,
      key,
      value,
      isSecret: existing?.isSecret ?? false,
      enabled: true,
    });
  },

  deleteVariable: async (id) => {
    const { activeWorkspaceId } = get();
    if (isTauriRuntime()) await tauriApi.deleteVariable(activeWorkspaceId, id);
    set((s) => ({ variables: s.variables.filter((v) => v.id !== id) }));
  },

  deleteHistoryEntry: async (id) => {
    if (isTauriRuntime()) await tauriApi.deleteHistoryEntry(id);
    set((s) => ({ history: s.history.filter((h) => h.id !== id) }));
  },

  clearHistory: async () => {
    const { activeWorkspaceId } = get();
    if (isTauriRuntime()) await tauriApi.clearHistory(activeWorkspaceId);
    set((s) => ({ history: s.history.filter((h) => h.workspaceId !== activeWorkspaceId) }));
  },

  reopenHistoryEntry: (entry) => {
    try {
      const snap = JSON.parse(entry.requestSnapshotJson) as Partial<RequestTabDraft>;
      const draft: RequestTabDraft = {
        ...createNewTabDraft(get().settings),
        name: snap.name || `${entry.method} ${entry.url}`,
        method: snap.method || entry.method,
        url: snap.url || entry.url,
        params: snap.params || [],
        headers: snap.headers || [],
        body: snap.body || createEmptyBody(),
        auth: snap.auth || createEmptyAuth('none'),
        settings: snap.settings || createEmptyRequestSettings(get().settings),
      };
      get().openTabDraft(draft);
    } catch {
      const draft = createNewTabDraft(get().settings);
      draft.method = entry.method;
      draft.url = entry.url;
      get().openTabDraft(draft);
    }
  },

  saveTestRun: async (run) => {
    if (isTauriRuntime()) await tauriApi.insertTestRun(run);
    set((s) => ({ testRuns: [run, ...s.testRuns].slice(0, 100) }));
  },

  createMockServer: async (name, port) => {
    const ts = nowIso();
    const srv: MockServerConfig = {
      id: crypto.randomUUID(),
      workspaceId: get().activeWorkspaceId,
      name: name.trim() || 'Mock Server',
      port,
      isRunning: false,
      createdAt: ts,
      updatedAt: ts,
    };
    if (isTauriRuntime()) await tauriApi.upsertMockServer(srv);
    set((s) => ({ mockServers: [...s.mockServers, srv] }));
    return srv;
  },

  deleteMockServer: async (id) => {
    if (isTauriRuntime()) await tauriApi.deleteMockServer(id);
    set((s) => ({
      mockServers: s.mockServers.filter((m) => m.id !== id),
      mockRoutes: s.mockRoutes.filter((r) => r.serverId !== id),
    }));
  },

  upsertMockRoute: async (route) => {
    if (isTauriRuntime()) await tauriApi.upsertMockRoute(route);
    set((s) => {
      const exists = s.mockRoutes.some((r) => r.id === route.id);
      return {
        mockRoutes: exists
          ? s.mockRoutes.map((r) => (r.id === route.id ? route : r))
          : [...s.mockRoutes, route],
      };
    });
  },

  deleteMockRoute: async (serverId, id) => {
    if (isTauriRuntime()) await tauriApi.deleteMockRoute(serverId, id);
    set((s) => ({ mockRoutes: s.mockRoutes.filter((r) => r.id !== id) }));
  },

  startMockServer: async (serverId) => {
    const port = await tauriApi.startMockServer(serverId);
    set((s) => ({
      mockServers: s.mockServers.map((m) => (m.id === serverId ? { ...m, port, isRunning: true } : m)),
    }));
    return port;
  },

  stopMockServer: async (serverId) => {
    await tauriApi.stopMockServer(serverId);
    set((s) => ({
      mockServers: s.mockServers.map((m) => (m.id === serverId ? { ...m, isRunning: false } : m)),
    }));
  },

  refreshMockLogs: async (serverId) => {
    if (!isTauriRuntime()) return;
    const logs = await tauriApi.getMockLogs(serverId);
    set({ mockLogs: logs });
  },

  clearMockLogs: async (serverId) => {
    if (isTauriRuntime()) await tauriApi.clearMockLogs(serverId);
    set((s) => ({ mockLogs: s.mockLogs.filter((l) => l.serverId !== serverId) }));
  },

  pushMockIncomingLog: (log) =>
    set((s) => ({
      mockLogs: [log, ...s.mockLogs].slice(0, 200),
    })),

  upsertDocumentationGroup: async (group) => {
    if (isTauriRuntime()) await tauriApi.upsertDocumentationGroup(group);
    set((s) => {
      const exists = s.documentationGroups.some((d) => d.id === group.id);
      return {
        documentationGroups: exists
          ? s.documentationGroups.map((d) => (d.id === group.id ? group : d))
          : [...s.documentationGroups, group],
      };
    });
  },

  deleteDocumentationGroup: async (id) => {
    if (isTauriRuntime()) await tauriApi.deleteDocumentationGroup(id);
    set((s) => ({ documentationGroups: s.documentationGroups.filter((d) => d.id !== id) }));
  },

  updateSettings: async (patch) => {
    const next: AppSettings = {
      ...get().settings,
      ...patch,
      shortcuts: {
        ...get().settings.shortcuts,
        ...(patch.shortcuts || {}),
      },
    };
    applyThemeToDocument(next.theme);
    if (isTauriRuntime()) await tauriApi.saveAppSettings(next);
    set({ settings: next });
  },

  applyImportedData: async (data) => {
    if (isTauriRuntime()) {
      for (const c of data.collections) await tauriApi.upsertCollection(c);
      for (const f of data.folders) await tauriApi.upsertFolder(f);
      for (const r of data.requests) await tauriApi.upsertRequest(r);
      for (const e of data.environments) await tauriApi.upsertEnvironment(e);
      for (const v of data.variables) await tauriApi.upsertVariable(v);
    }
    set((s) => ({
      collections: [...s.collections, ...data.collections],
      folders: [...s.folders, ...data.folders],
      requests: [...s.requests, ...data.requests],
      environments: [...s.environments, ...data.environments],
      variables: [...s.variables, ...data.variables],
    }));
  },

  getBundleSnapshot: () => {
    const s = get();
    return {
      workspaces: s.workspaces,
      collections: s.collections,
      folders: s.folders,
      requests: s.requests,
      environments: s.environments,
      variables: s.variables,
      history: s.history,
      testRuns: s.testRuns,
      mockServers: s.mockServers,
      mockRoutes: s.mockRoutes,
      documentationGroups: s.documentationGroups,
      appState: {},
      appSettings: s.settings,
    };
  },
}));
