import {
  AuthConfig,
  Collection,
  Folder,
  KeyValueItem,
  RequestTabDraft,
  Variable,
} from '../types';

export interface ResolvedVariableEntry {
  key: string;
  value: string;
  scope: string;
  isSecret: boolean;
}

export function collectScopedVariables(params: {
  variables: Variable[];
  workspaceId: string;
  activeEnvironmentId?: string;
  collection?: Collection;
  dataRow?: Record<string, string>;
}): {
  map: Record<string, string>;
  entries: ResolvedVariableEntry[];
  secrets: string[];
  globalVars: Record<string, string>;
  envVars: Record<string, string>;
  collectionVars: Record<string, string>;
  localVars: Record<string, string>;
} {
  const { variables, workspaceId, activeEnvironmentId, collection, dataRow } = params;
  const globalVars: Record<string, string> = {};
  const envVars: Record<string, string> = {};
  const collectionVars: Record<string, string> = {};
  const localVars: Record<string, string> = {};
  const secrets: string[] = [];
  const entriesByKey = new Map<string, ResolvedVariableEntry>();

  const wsVars = variables.filter((v) => v.workspaceId === workspaceId && v.enabled && v.key.trim());

  for (const v of wsVars) {
    if (v.isSecret && v.value) secrets.push(v.value);
    if (v.scope === 'global') {
      globalVars[v.key] = v.value;
      entriesByKey.set(v.key, { key: v.key, value: v.value, scope: 'global', isSecret: v.isSecret });
    }
  }

  if (activeEnvironmentId) {
    for (const v of wsVars) {
      if (v.scope === 'environment' && v.scopeId === activeEnvironmentId) {
        envVars[v.key] = v.value;
        entriesByKey.set(v.key, { key: v.key, value: v.value, scope: 'environment', isSecret: v.isSecret });
      }
    }
  }

  if (collection) {
    for (const cv of collection.variables || []) {
      if (cv.enabled && cv.key.trim()) {
        if (cv.isSecret && cv.value) secrets.push(cv.value);
        collectionVars[cv.key] = cv.value;
        entriesByKey.set(cv.key, { key: cv.key, value: cv.value, scope: 'collection', isSecret: !!cv.isSecret });
      }
    }
    for (const v of wsVars) {
      if (v.scope === 'collection' && v.scopeId === collection.id) {
        collectionVars[v.key] = v.value;
        entriesByKey.set(v.key, { key: v.key, value: v.value, scope: 'collection', isSecret: v.isSecret });
      }
    }
  }

  for (const v of wsVars) {
    if (v.scope === 'local') {
      localVars[v.key] = v.value;
      entriesByKey.set(v.key, { key: v.key, value: v.value, scope: 'local', isSecret: v.isSecret });
    }
  }

  if (dataRow) {
    for (const [k, val] of Object.entries(dataRow)) {
      localVars[k] = val;
      entriesByKey.set(k, { key: k, value: val, scope: 'data', isSecret: false });
    }
  }

  const map: Record<string, string> = {};
  for (const [k, entry] of entriesByKey.entries()) {
    map[k] = entry.value;
  }

  return {
    map,
    entries: Array.from(entriesByKey.values()),
    secrets,
    globalVars,
    envVars,
    collectionVars,
    localVars,
  };
}

export function interpolateString(input: string, vars: Record<string, string>): string {
  if (!input || !input.includes('{{')) return input;
  return input.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, name: string) => {
    if (Object.prototype.hasOwnProperty.call(vars, name)) {
      return vars[name];
    }
    if (name === '$guid' || name === '$uuid') {
      return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    }
    if (name === '$timestamp') {
      return String(Math.floor(Date.now() / 1000));
    }
    if (name === '$isoTimestamp') {
      return new Date().toISOString();
    }
    return match;
  });
}

export function interpolateKeyValues(items: KeyValueItem[], vars: Record<string, string>): KeyValueItem[] {
  return items.map((item) => ({
    ...item,
    key: interpolateString(item.key, vars),
    value: interpolateString(item.value, vars),
  }));
}

export function resolveEffectiveAuth(
  draftAuth: AuthConfig,
  collection?: Collection,
  folder?: Folder
): AuthConfig {
  if (draftAuth.authType !== 'inherit') return draftAuth;
  if (folder && folder.auth && folder.auth.authType !== 'inherit') return folder.auth;
  if (collection && collection.auth && collection.auth.authType !== 'inherit') return collection.auth;
  return { ...draftAuth, authType: 'none' };
}

export function interpolateAuth(auth: AuthConfig, vars: Record<string, string>): AuthConfig {
  return {
    ...auth,
    username: interpolateString(auth.username, vars),
    password: interpolateString(auth.password, vars),
    token: interpolateString(auth.token, vars),
    apiKeyName: interpolateString(auth.apiKeyName, vars),
    apiKeyValue: interpolateString(auth.apiKeyValue, vars),
    oauth2: {
      ...auth.oauth2,
      authUrl: interpolateString(auth.oauth2.authUrl, vars),
      tokenUrl: interpolateString(auth.oauth2.tokenUrl, vars),
      clientId: interpolateString(auth.oauth2.clientId, vars),
      clientSecret: interpolateString(auth.oauth2.clientSecret, vars),
      scope: interpolateString(auth.oauth2.scope, vars),
      accessToken: interpolateString(auth.oauth2.accessToken, vars),
      refreshToken: interpolateString(auth.oauth2.refreshToken, vars),
    },
  };
}

export function buildResolvedExecutionPayload(
  draft: RequestTabDraft,
  vars: Record<string, string>,
  collection?: Collection,
  folder?: Folder
) {
  const effectiveAuth = interpolateAuth(resolveEffectiveAuth(draft.auth, collection, folder), vars);
  const collectionHeaders = (collection?.headers || []).filter((h) => h.enabled && h.key.trim());
  const mergedHeadersMap = new Map<string, KeyValueItem>();
  for (const h of collectionHeaders) {
    mergedHeadersMap.set(h.key.toLowerCase(), h);
  }
  for (const h of draft.headers) {
    mergedHeadersMap.set(h.key.toLowerCase(), h);
  }

  return {
    requestId: draft.tabId,
    method: draft.method,
    url: interpolateString(draft.url, vars),
    params: interpolateKeyValues(draft.params, vars),
    headers: interpolateKeyValues(Array.from(mergedHeadersMap.values()), vars),
    cookies: interpolateKeyValues(draft.cookies, vars),
    body: {
      ...draft.body,
      raw: interpolateString(draft.body.raw, vars),
      urlEncoded: interpolateKeyValues(draft.body.urlEncoded, vars),
      formData: draft.body.formData.map((fd) => ({
        ...fd,
        key: interpolateString(fd.key, vars),
        value: interpolateString(fd.value, vars),
      })),
    },
    auth: effectiveAuth,
    settings: {
      ...draft.settings,
      proxyUrl: interpolateString(draft.settings.proxyUrl, vars),
    },
  };
}

export function redactSecretsInText(input: string, secrets: string[]): string {
  let out = input;
  for (const s of secrets) {
    if (s && s.length >= 4) {
      out = out.split(s).join('••••••••');
    }
  }
  return out;
}

export function redactSnapshotForHistory(draft: RequestTabDraft, secrets: string[]): string {
  const sanitizedAuth: AuthConfig = {
    ...draft.auth,
    password: draft.auth.password ? '••••••••' : '',
    token: draft.auth.token ? '••••••••' : '',
    apiKeyValue: draft.auth.apiKeyValue ? '••••••••' : '',
    oauth2: {
      ...draft.auth.oauth2,
      clientSecret: draft.auth.oauth2.clientSecret ? '••••••••' : '',
      accessToken: draft.auth.oauth2.accessToken ? '••••••••' : '',
      refreshToken: draft.auth.oauth2.refreshToken ? '••••••••' : '',
    },
  };
  const sanitizedHeaders = draft.headers.map((h) => {
    const low = h.key.toLowerCase();
    if (h.isSecret || low === 'authorization' || low === 'x-api-key' || low === 'cookie') {
      return { ...h, value: h.value ? '••••••••' : '' };
    }
    return h;
  });
  const snapshot = {
    name: draft.name,
    method: draft.method,
    url: redactSecretsInText(draft.url, secrets),
    params: draft.params,
    headers: sanitizedHeaders,
    body: {
      ...draft.body,
      raw: redactSecretsInText(draft.body.raw, secrets),
    },
    auth: sanitizedAuth,
    settings: draft.settings,
  };
  return JSON.stringify(snapshot);
}
