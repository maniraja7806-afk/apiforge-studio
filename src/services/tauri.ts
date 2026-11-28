import { invoke } from '@tauri-apps/api/core';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';

import type {
  Collection,
  DocumentationGroup,
  Environment,
  Folder,
  HistoryEntry,
  HttpExecutionRequest,
  HttpExecutionResponse,
  KeyValueItem,
  MockIncomingLog,
  MockRoute,
  MockServerConfig,
  SavedRequest,
  ScriptExecutionResult,
  TestRunRecord,
  Variable,
  Workspace,
  WorkspaceBundle,
} from '../types';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export const tauriApi = {
  loadWorkspaceBundle: () => invoke<WorkspaceBundle>('load_workspace_bundle'),

  upsertWorkspace: (workspace: Workspace) => invoke<void>('upsert_workspace', { workspace }),
  deleteWorkspace: (id: string) => invoke<void>('delete_workspace', { id }),

  upsertCollection: (collection: Collection) => invoke<void>('upsert_collection', { collection }),
  deleteCollection: (id: string) => invoke<void>('delete_collection', { id }),

  upsertFolder: (folder: Folder) => invoke<void>('upsert_folder', { folder }),
  deleteFolder: (id: string) => invoke<void>('delete_folder', { id }),

  upsertRequest: (request: SavedRequest) => invoke<void>('upsert_request', { request }),
  deleteRequest: (id: string) => invoke<void>('delete_request', { id }),

  upsertEnvironment: (environment: Environment) =>
    invoke<void>('upsert_environment', { environment }),
  deleteEnvironment: (id: string) => invoke<void>('delete_environment', { id }),

  upsertVariable: (variable: Variable) => invoke<void>('upsert_variable', { variable }),
  deleteVariable: (workspaceId: string, id: string) =>
    invoke<void>('delete_variable', { workspaceId, id }),

  insertHistory: (entry: HistoryEntry, maxEntries: number) =>
    invoke<void>('insert_history', { entry, maxEntries }),
  deleteHistoryEntry: (id: string) => invoke<void>('delete_history_entry', { id }),
  clearHistory: (workspaceId: string) => invoke<void>('clear_history', { workspaceId }),

  insertTestRun: (run: TestRunRecord) => invoke<void>('insert_test_run', { run }),

  upsertMockServer: (server: MockServerConfig) => invoke<void>('upsert_mock_server', { server }),
  deleteMockServer: (id: string) => invoke<void>('delete_mock_server', { id }),
  upsertMockRoute: (route: MockRoute) => invoke<void>('upsert_mock_route', { route }),
  deleteMockRoute: (serverId: string, id: string) =>
    invoke<void>('delete_mock_route', { serverId, id }),
  startMockServer: (serverId: string) => invoke<number>('start_mock_server', { serverId }),
  stopMockServer: (serverId: string) => invoke<void>('stop_mock_server', { serverId }),
  getMockLogs: (serverId: string) => invoke<MockIncomingLog[]>('get_mock_logs', { serverId }),
  clearMockLogs: (serverId: string) => invoke<void>('clear_mock_logs', { serverId }),

  upsertDocumentationGroup: (group: DocumentationGroup) =>
    invoke<void>('upsert_documentation_group', { group }),
  deleteDocumentationGroup: (id: string) => invoke<void>('delete_documentation_group', { id }),

  saveAppState: (key: string, value: unknown) => invoke<void>('save_app_state', { key, value }),
  saveAppSettings: (settings: unknown) => invoke<void>('save_app_settings', { settings }),

  executeHttpRequest: (request: HttpExecutionRequest) =>
    invoke<HttpExecutionResponse>('execute_http_request', { request }),
  cancelHttpRequest: (requestId: string) => invoke<boolean>('cancel_http_request', { requestId }),

  executeScript: (input: {
    script: string;
    phase: 'pre_request' | 'test';
    envVars: Record<string, string>;
    globalVars: Record<string, string>;
    collectionVars: Record<string, string>;
    localVars: Record<string, string>;
    request: HttpExecutionRequest;
    response: HttpExecutionResponse | null;
  }) => invoke<ScriptExecutionResult>('execute_script', { input }),

  oauthClientCredentials: (params: {
    tokenUrl: string;
    clientId: string;
    clientSecret: string;
    scope: string;
    verifySsl: boolean;
  }) =>
    invoke<{
      accessToken: string;
      refreshToken?: string;
      tokenType: string;
      expiresIn?: number;
      scope?: string;
    }>('oauth_client_credentials', params),

  oauthPkceAuthorize: (params: {
    authUrl: string;
    tokenUrl: string;
    clientId: string;
    clientSecret: string;
    scope: string;
    verifySsl: boolean;
  }) =>
    invoke<{
      accessToken: string;
      refreshToken?: string;
      tokenType: string;
      expiresIn?: number;
      scope?: string;
    }>('oauth_pkce_authorize', params),

  oauthRefreshToken: (params: {
    tokenUrl: string;
    clientId: string;
    clientSecret: string;
    refreshToken: string;
    verifySsl: boolean;
  }) =>
    invoke<{
      accessToken: string;
      refreshToken?: string;
      tokenType: string;
      expiresIn?: number;
      scope?: string;
    }>('oauth_refresh_token', params),

  wsConnect: (connectionId: string, url: string, headers: KeyValueItem[]) =>
    invoke<void>('ws_connect', { connectionId, url, headers }),
  wsSend: (connectionId: string, message: string) =>
    invoke<void>('ws_send', { connectionId, message }),
  wsDisconnect: (connectionId: string) => invoke<boolean>('ws_disconnect', { connectionId }),

  startStream: (params: {
    streamId: string;
    url: string;
    method: string;
    headers: KeyValueItem[];
    body: string | null;
    mode: 'sse' | 'http_stream';
    verifySsl: boolean;
  }) => invoke<void>('start_stream', params),
  stopStream: (streamId: string) => invoke<boolean>('stop_stream', { streamId }),

  listBackups: () => invoke<string[]>('list_backups'),
  createBackup: () => invoke<string>('create_backup'),
  restoreBackup: (backupFile: string) => invoke<void>('restore_backup', { backupFile }),

  readTextFile: (path: string) => invoke<string>('read_text_file', { path }),
  writeTextFile: (path: string, content: string) =>
    invoke<void>('write_text_file', { path, content }),
  writeBinaryBase64File: (path: string, base64Data: string) =>
    invoke<void>('write_binary_base64_file', { path, base64Data }),

  pickOpenFile: async (filters?: { name: string; extensions: string[] }[]) => {
    if (!isTauriRuntime()) return null;
    const selected = await openDialog({ multiple: false, filters });
    return typeof selected === 'string' ? selected : null;
  },

  pickSaveFile: async (defaultPath: string, filters?: { name: string; extensions: string[] }[]) => {
    if (!isTauriRuntime()) return null;
    return await saveDialog({ defaultPath, filters });
  },

  listenEvent: async <T>(eventName: string, handler: (payload: T) => void): Promise<UnlistenFn> => {
    if (!isTauriRuntime()) return () => {};
    return await listen<T>(eventName, (ev) => handler(ev.payload));
  },

  windowMinimize: async () => {
    if (isTauriRuntime()) await getCurrentWindow().minimize();
  },
  windowToggleMaximize: async () => {
    if (isTauriRuntime()) await getCurrentWindow().toggleMaximize();
  },
  windowClose: async () => {
    if (isTauriRuntime()) await getCurrentWindow().close();
  },
  windowIsMaximized: async () => {
    if (!isTauriRuntime()) return false;
    return await getCurrentWindow().isMaximized();
  },
};
