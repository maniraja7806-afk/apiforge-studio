export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS'
  | string;

export interface KeyValueItem {
  id: string;
  key: string;
  value: string;
  description: string;
  enabled: boolean;
  isSecret?: boolean;
}

export interface FormDataItem {
  id: string;
  key: string;
  value: string;
  fieldType: 'text' | 'file';
  filePath: string;
  enabled: boolean;
}

export type BodyMode =
  | 'none'
  | 'json'
  | 'text'
  | 'xml'
  | 'html'
  | 'urlencoded'
  | 'formdata'
  | 'binary';

export interface RequestBodyConfig {
  mode: BodyMode;
  raw: string;
  urlEncoded: KeyValueItem[];
  formData: FormDataItem[];
  binaryFilePath: string;
}

export type AuthType =
  | 'inherit'
  | 'none'
  | 'basic'
  | 'bearer'
  | 'apikey'
  | 'oauth2'
  | 'digest';

export interface OAuth2Config {
  grantType: 'client_credentials' | 'authorization_code_pkce' | 'manual' | string;
  authUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  scope: string;
  redirectUri: string;
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresAt?: number | null;
}

export interface AuthConfig {
  authType: AuthType;
  username: string;
  password: string;
  token: string;
  apiKeyName: string;
  apiKeyValue: string;
  apiKeyIn: 'header' | 'query';
  oauth2: OAuth2Config;
}

export interface RequestSettings {
  timeoutMs: number;
  followRedirects: boolean;
  maxRedirects: number;
  verifySsl: boolean;
  proxyUrl: string;
}

export interface HttpExecutionRequest {
  requestId: string;
  method: string;
  url: string;
  params: KeyValueItem[];
  headers: KeyValueItem[];
  cookies: KeyValueItem[];
  body: RequestBodyConfig;
  auth: AuthConfig;
  settings: RequestSettings;
}

export interface RedirectHop {
  url: string;
  status: number;
}

export interface TimingBreakdown {
  dnsMs: number;
  tcpMs: number;
  ttfbMs: number;
  downloadMs: number;
  totalMs: number;
}

export interface ResponseCookie {
  name: string;
  value: string;
  domain?: string | null;
  path?: string | null;
  expires?: string | null;
  httpOnly: boolean;
  secure: boolean;
}

export interface HttpExecutionResponse {
  ok: boolean;
  status: number;
  statusText: string;
  headers: KeyValueItem[];
  cookies: ResponseCookie[];
  bodyText: string;
  bodyBase64?: string | null;
  isBinary: boolean;
  contentType: string;
  sizeBytes: number;
  timing: TimingBreakdown;
  redirects: RedirectHop[];
  resolvedUrl: string;
  remoteAddr?: string | null;
  tlsInfo?: string | null;
  error?: string | null;
  errorKind?: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface Collection {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  auth: AuthConfig;
  headers: KeyValueItem[];
  variables: KeyValueItem[];
  sortOrder: number;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Folder {
  id: string;
  collectionId: string;
  parentId?: string | null;
  name: string;
  description: string;
  auth: AuthConfig;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SavedRequest {
  id: string;
  collectionId: string;
  folderId?: string | null;
  name: string;
  description: string;
  method: string;
  url: string;
  params: KeyValueItem[];
  headers: KeyValueItem[];
  body: RequestBodyConfig;
  auth: AuthConfig;
  settings: RequestSettings;
  preRequestScript: string;
  testScript: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Environment {
  id: string;
  workspaceId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type VariableScope = 'global' | 'environment' | 'collection' | 'local';

export interface Variable {
  id: string;
  workspaceId: string;
  scope: VariableScope;
  scopeId: string;
  key: string;
  value: string;
  isSecret: boolean;
  enabled: boolean;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface HistoryEntry {
  id: string;
  workspaceId: string;
  method: string;
  url: string;
  requestSnapshotJson: string;
  statusCode?: number | null;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  collectionName: string;
  environmentName: string;
  errorMessage?: string | null;
  createdAt: string;
}

export interface TestAssertionResult {
  name: string;
  passed: boolean;
  error?: string | null;
}

export interface ScriptLogEntry {
  level: 'info' | 'warn' | 'error' | string;
  message: string;
}

export interface ScriptExecutionResult {
  ok: boolean;
  error?: string | null;
  logs: ScriptLogEntry[];
  assertions: TestAssertionResult[];
  updatedEnvVars: Record<string, string | null>;
  updatedGlobalVars: Record<string, string | null>;
  updatedCollectionVars: Record<string, string | null>;
  updatedLocalVars: Record<string, string | null>;
  modifiedRequest?: {
    url?: string;
    method?: string;
    addHeaders: Record<string, string>;
    removeHeaders: string[];
    bodyRaw?: string;
  } | null;
}

export interface TestRunItemResult {
  requestId: string;
  requestName: string;
  method: string;
  url: string;
  iteration: number;
  statusCode: number;
  durationMs: number;
  error?: string | null;
  assertions: TestAssertionResult[];
}

export interface TestRunRecord {
  id: string;
  workspaceId: string;
  targetType: string;
  targetId: string;
  targetName: string;
  iterations: number;
  totalRequests: number;
  passedAssertions: number;
  failedAssertions: number;
  durationMs: number;
  resultsJson: string;
  createdAt: string;
}

export interface MockServerConfig {
  id: string;
  workspaceId: string;
  name: string;
  port: number;
  isRunning: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MockRoute {
  id: string;
  serverId: string;
  method: string;
  path: string;
  statusCode: number;
  headers: KeyValueItem[];
  body: string;
  contentType: string;
  delayMs: number;
  enabled: boolean;
  sortOrder: number;
}

export interface MockIncomingLog {
  id: string;
  serverId: string;
  method: string;
  path: string;
  query: string;
  headers: Record<string, string>;
  body: string;
  matchedRouteId?: string | null;
  statusCode: number;
  timestamp: string;
}

export interface DocumentationGroup {
  id: string;
  workspaceId: string;
  collectionId?: string | null;
  name: string;
  description: string;
  version: string;
  baseUrl: string;
  authNotes: string;
  specJson: string;
  createdAt: string;
  updatedAt: string;
}

export interface RequestTabDraft {
  tabId: string;
  savedRequestId?: string;
  collectionId?: string;
  folderId?: string | null;
  name: string;
  description: string;
  method: string;
  url: string;
  params: KeyValueItem[];
  headers: KeyValueItem[];
  cookies: KeyValueItem[];
  body: RequestBodyConfig;
  auth: AuthConfig;
  settings: RequestSettings;
  preRequestScript: string;
  testScript: string;
  dirty: boolean;
  isSending?: boolean;
  activeSubTab: 'params' | 'auth' | 'headers' | 'body' | 'cookies' | 'pre' | 'tests' | 'settings';
  lastResponse?: HttpExecutionResponse | null;
  previousResponse?: HttpExecutionResponse | null;
  lastAssertions?: TestAssertionResult[];
  lastPreScriptError?: string | null;
  lastTestScriptError?: string | null;
}

export interface ConsoleLogEntry {
  id: string;
  timestamp: string;
  category: 'request' | 'script' | 'error' | 'network';
  level: 'info' | 'warn' | 'error' | 'success';
  title: string;
  detail: string;
}

export interface ShortcutMap {
  newRequest: string;
  saveRequest: string;
  sendRequest: string;
  newCollection: string;
  importFile: string;
  search: string;
  history: string;
  undo: string;
  redo: string;
  closeTab: string;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  defaultTimeoutMs: number;
  verifySslByDefault: boolean;
  followRedirectsByDefault: boolean;
  maxHistoryEntries: number;
  maxConcurrentRequests: number;
  shortcuts: ShortcutMap;
}

export interface WorkspaceBundle {
  workspaces: Workspace[];
  collections: Collection[];
  folders: Folder[];
  requests: SavedRequest[];
  environments: Environment[];
  variables: Variable[];
  history: HistoryEntry[];
  testRuns: TestRunRecord[];
  mockServers: MockServerConfig[];
  mockRoutes: MockRoute[];
  documentationGroups: DocumentationGroup[];
  appState: Record<string, unknown>;
  appSettings: Partial<AppSettings>;
}

export type SidebarSection =
  | 'collections'
  | 'apis'
  | 'environments'
  | 'history'
  | 'variables'
  | 'mock-servers'
  | 'test-suites'
  | 'documentation'
  | 'utilities'
  | 'settings';

export type ProtocolWorkspaceMode = 'http' | 'websocket' | 'graphql' | 'sse';
