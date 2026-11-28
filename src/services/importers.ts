import yaml from 'js-yaml';
import {
  AuthConfig,
  BodyMode,
  Collection,
  Environment,
  Folder,
  KeyValueItem,
  RequestBodyConfig,
  RequestSettings,
  SavedRequest,
  Variable,
  WorkspaceBundle,
} from '../types';

export interface ImportResult {
  kind: 'apiforge_project' | 'postman_collection' | 'openapi' | 'environment' | 'curl';
  collections: Collection[];
  folders: Folder[];
  requests: SavedRequest[];
  environments: Environment[];
  variables: Variable[];
  summary: string;
}

const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

function defaultAuth(): AuthConfig {
  return {
    authType: 'inherit',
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
    },
  };
}

function defaultSettings(): RequestSettings {
  return {
    timeoutMs: 30000,
    followRedirects: true,
    maxRedirects: 10,
    verifySsl: true,
    proxyUrl: '',
  };
}

export function parseImportPayload(rawContent: string, workspaceId: string): ImportResult {
  const trimmed = rawContent.trim();
  if (!trimmed) {
    throw new Error('Import content is empty.');
  }

  if (trimmed.toLowerCase().startsWith('curl ')) {
    const req = parseCurlCommand(trimmed, 'imported-curl');
    return {
      kind: 'curl',
      collections: [],
      folders: [],
      requests: [req],
      environments: [],
      variables: [],
      summary: `Imported cURL request (${req.method} ${req.url})`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    try {
      parsed = yaml.load(trimmed);
    } catch (yamlErr) {
      throw new Error(
        `Invalid JSON/YAML/cURL input: ${yamlErr instanceof Error ? yamlErr.message : 'parse error'}`
      );
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Imported document must be a JSON/YAML object or cURL command.');
  }
  const obj = parsed as Record<string, unknown>;

  // 1. APIForge project bundle
  if (obj.apiforgeVersion && obj.bundle && typeof obj.bundle === 'object') {
    const b = obj.bundle as Partial<WorkspaceBundle>;
    const cols = Array.isArray(b.collections) ? b.collections : [];
    const flds = Array.isArray(b.folders) ? b.folders : [];
    const reqs = Array.isArray(b.requests) ? b.requests : [];
    const envs = Array.isArray(b.environments) ? b.environments : [];
    const vars = Array.isArray(b.variables) ? b.variables : [];
    return {
      kind: 'apiforge_project',
      collections: cols.map((c) => ({ ...c, workspaceId })),
      folders: flds,
      requests: reqs,
      environments: envs.map((e) => ({ ...e, workspaceId, isActive: false })),
      variables: vars.map((v) => ({ ...v, workspaceId })),
      summary: `Imported APIForge project (${cols.length} collections, ${reqs.length} requests, ${envs.length} environments)`,
    };
  }

  // 2. OpenAPI 3.x or Swagger 2.0
  if (typeof obj.openapi === 'string' || typeof obj.swagger === 'string') {
    if (!obj.paths || typeof obj.paths !== 'object') {
      throw new Error('OpenAPI/Swagger document is missing a valid "paths" object.');
    }
    return importOpenApiDoc(obj, workspaceId);
  }

  // 3. Postman Collection v2.0 / v2.1
  if (obj.info && Array.isArray(obj.item)) {
    return importPostmanCollection(obj, workspaceId);
  }

  // 4. Environment JSON (Postman or APIForge)
  if (Array.isArray(obj.values) && typeof obj.name === 'string') {
    const envId = uid();
    const ts = now();
    const env: Environment = {
      id: envId,
      workspaceId,
      name: obj.name,
      isActive: false,
      createdAt: ts,
      updatedAt: ts,
    };
    const vars: Variable[] = (obj.values as Record<string, unknown>[])
      .filter((v) => typeof v.key === 'string')
      .map((v) => ({
        id: uid(),
        workspaceId,
        scope: 'environment',
        scopeId: envId,
        key: String(v.key),
        value: String(v.value ?? ''),
        isSecret: v.type === 'secret' || Boolean(v.isSecret),
        enabled: v.enabled !== false,
        description: String(v.description ?? ''),
        createdAt: ts,
        updatedAt: ts,
      }));
    return {
      kind: 'environment',
      collections: [],
      folders: [],
      requests: [],
      environments: [env],
      variables: vars,
      summary: `Imported environment "${env.name}" with ${vars.length} variables`,
    };
  }

  throw new Error(
    'Unrecognized import format. Supported: Postman Collection v2.1 JSON, OpenAPI 3.x / Swagger JSON or YAML, Environment JSON, APIForge Project JSON, or cURL.'
  );
}

function importPostmanCollection(doc: Record<string, unknown>, workspaceId: string): ImportResult {
  const info = doc.info as Record<string, unknown>;
  const ts = now();
  const colId = uid();
  const colVars: KeyValueItem[] = Array.isArray(doc.variable)
    ? (doc.variable as Record<string, unknown>[]).map((v) => ({
        id: uid(),
        key: String(v.key ?? ''),
        value: String(v.value ?? ''),
        description: '',
        enabled: !v.disabled,
      }))
    : [];

  const collection: Collection = {
    id: colId,
    workspaceId,
    name: String(info.name || 'Imported Postman Collection'),
    description: String(info.description || ''),
    auth: mapPostmanAuth(doc.auth as Record<string, unknown> | undefined, 'none'),
    headers: [],
    variables: colVars,
    sortOrder: 0,
    isSample: false,
    createdAt: ts,
    updatedAt: ts,
  };

  const folders: Folder[] = [];
  const requests: SavedRequest[] = [];

  function walkItems(items: unknown[], parentFolderId: string | null) {
    items.forEach((rawItem, idx) => {
      if (!rawItem || typeof rawItem !== 'object') return;
      const item = rawItem as Record<string, unknown>;
      if (Array.isArray(item.item)) {
        const fldId = uid();
        folders.push({
          id: fldId,
          collectionId: colId,
          parentId: parentFolderId,
          name: String(item.name || 'Folder'),
          description: String(item.description || ''),
          auth: mapPostmanAuth(item.auth as Record<string, unknown> | undefined, 'inherit'),
          sortOrder: idx,
          createdAt: ts,
          updatedAt: ts,
        });
        walkItems(item.item, fldId);
      } else if (item.request && typeof item.request === 'object') {
        const reqObj = item.request as Record<string, unknown>;
        const rawUrl =
          typeof reqObj.url === 'string'
            ? reqObj.url
            : ((reqObj.url as Record<string, unknown> | undefined)?.raw as string) || '';
        const queryArr =
          typeof reqObj.url === 'object' && reqObj.url !== null
            ? ((reqObj.url as Record<string, unknown>).query as Record<string, unknown>[] | undefined)
            : undefined;
        const params: KeyValueItem[] = Array.isArray(queryArr)
          ? queryArr.map((q) => ({
              id: uid(),
              key: String(q.key ?? ''),
              value: String(q.value ?? ''),
              description: String(q.description ?? ''),
              enabled: !q.disabled,
            }))
          : [];
        const headers: KeyValueItem[] = Array.isArray(reqObj.header)
          ? (reqObj.header as Record<string, unknown>[]).map((h) => ({
              id: uid(),
              key: String(h.key ?? ''),
              value: String(h.value ?? ''),
              description: String(h.description ?? ''),
              enabled: !h.disabled,
            }))
          : [];

        const body = mapPostmanBody(reqObj.body as Record<string, unknown> | undefined);
        const scripts = extractPostmanEvents(item.event as Record<string, unknown>[] | undefined);

        requests.push({
          id: uid(),
          collectionId: colId,
          folderId: parentFolderId,
          name: String(item.name || rawUrl || 'Request'),
          description: String(reqObj.description || ''),
          method: String(reqObj.method || 'GET').toUpperCase(),
          url: rawUrl,
          params,
          headers,
          body,
          auth: mapPostmanAuth(reqObj.auth as Record<string, unknown> | undefined, 'inherit'),
          settings: defaultSettings(),
          preRequestScript: scripts.pre,
          testScript: scripts.test,
          sortOrder: idx,
          createdAt: ts,
          updatedAt: ts,
        });
      }
    });
  }

  walkItems(doc.item as unknown[], null);

  return {
    kind: 'postman_collection',
    collections: [collection],
    folders,
    requests,
    environments: [],
    variables: [],
    summary: `Imported Postman collection "${collection.name}" (${folders.length} folders, ${requests.length} requests)`,
  };
}

function mapPostmanAuth(auth: Record<string, unknown> | undefined, fallbackType: 'none' | 'inherit'): AuthConfig {
  const base = defaultAuth();
  if (!auth || typeof auth.type !== 'string') {
    base.authType = fallbackType;
    return base;
  }
  const kvMap = (arr: unknown): Record<string, string> => {
    const out: Record<string, string> = {};
    if (Array.isArray(arr)) {
      for (const e of arr as Record<string, unknown>[]) {
        if (typeof e.key === 'string') out[e.key] = String(e.value ?? '');
      }
    }
    return out;
  };
  if (auth.type === 'bearer') {
    const m = kvMap(auth.bearer);
    base.authType = 'bearer';
    base.token = m.token || '';
  } else if (auth.type === 'basic') {
    const m = kvMap(auth.basic);
    base.authType = 'basic';
    base.username = m.username || '';
    base.password = m.password || '';
  } else if (auth.type === 'apikey') {
    const m = kvMap(auth.apikey);
    base.authType = 'apikey';
    base.apiKeyName = m.key || '';
    base.apiKeyValue = m.value || '';
    base.apiKeyIn = m.in === 'query' ? 'query' : 'header';
  } else if (auth.type === 'noauth') {
    base.authType = 'none';
  } else {
    base.authType = fallbackType;
  }
  return base;
}

function mapPostmanBody(body: Record<string, unknown> | undefined): RequestBodyConfig {
  const empty: RequestBodyConfig = {
    mode: 'none',
    raw: '',
    urlEncoded: [],
    formData: [],
    binaryFilePath: '',
  };
  if (!body || typeof body.mode !== 'string') return empty;
  if (body.mode === 'raw') {
    const lang = ((body.options as Record<string, unknown> | undefined)?.raw as Record<string, unknown> | undefined)?.language;
    const mode: BodyMode = lang === 'xml' ? 'xml' : lang === 'html' ? 'html' : lang === 'text' ? 'text' : 'json';
    return { ...empty, mode, raw: String(body.raw ?? '') };
  }
  if (body.mode === 'urlencoded' && Array.isArray(body.urlencoded)) {
    return {
      ...empty,
      mode: 'urlencoded',
      urlEncoded: (body.urlencoded as Record<string, unknown>[]).map((u) => ({
        id: uid(),
        key: String(u.key ?? ''),
        value: String(u.value ?? ''),
        description: String(u.description ?? ''),
        enabled: !u.disabled,
      })),
    };
  }
  if (body.mode === 'formdata' && Array.isArray(body.formdata)) {
    return {
      ...empty,
      mode: 'formdata',
      formData: (body.formdata as Record<string, unknown>[]).map((f) => ({
        id: uid(),
        key: String(f.key ?? ''),
        value: String(f.value ?? ''),
        fieldType: f.type === 'file' ? 'file' : 'text',
        filePath: String(f.src ?? ''),
        enabled: !f.disabled,
      })),
    };
  }
  return empty;
}

function extractPostmanEvents(events: Record<string, unknown>[] | undefined): { pre: string; test: string } {
  let pre = '';
  let test = '';
  if (!Array.isArray(events)) return { pre, test };
  for (const ev of events) {
    const exec = (ev.script as Record<string, unknown> | undefined)?.exec;
    const code = Array.isArray(exec) ? exec.join('\n') : typeof exec === 'string' ? exec : '';
    if (ev.listen === 'prerequest') pre = code;
    if (ev.listen === 'test') test = code;
  }
  return { pre, test };
}

function importOpenApiDoc(doc: Record<string, unknown>, workspaceId: string): ImportResult {
  const ts = now();
  const info = (doc.info as Record<string, unknown> | undefined) || {};
  const servers = Array.isArray(doc.servers) ? (doc.servers as Record<string, unknown>[]) : [];
  let baseUrl = String(servers[0]?.url || '');
  if (!baseUrl && typeof doc.host === 'string') {
    const scheme = Array.isArray(doc.schemes) && doc.schemes[0] ? String(doc.schemes[0]) : 'https';
    baseUrl = `${scheme}://${doc.host}${doc.basePath ? String(doc.basePath) : ''}`;
  }
  if (!baseUrl) baseUrl = '{{baseUrl}}';

  const colId = uid();
  const collection: Collection = {
    id: colId,
    workspaceId,
    name: String(info.title || 'Imported OpenAPI Spec'),
    description: String(info.description || ''),
    auth: { ...defaultAuth(), authType: 'none' },
    headers: [],
    variables: [{ id: uid(), key: 'baseUrl', value: baseUrl, description: 'OpenAPI server URL', enabled: true }],
    sortOrder: 0,
    isSample: false,
    createdAt: ts,
    updatedAt: ts,
  };

  const folderByTag = new Map<string, string>();
  const folders: Folder[] = [];
  const requests: SavedRequest[] = [];
  const paths = doc.paths as Record<string, Record<string, unknown>>;
  const methods = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

  for (const [pathKey, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue;
    for (const m of methods) {
      const op = pathItem[m] as Record<string, unknown> | undefined;
      if (!op) continue;
      const tags = Array.isArray(op.tags) ? (op.tags as string[]) : [];
      let folderId: string | null = null;
      if (tags.length > 0) {
        const tag = tags[0];
        if (!folderByTag.has(tag)) {
          const fid = uid();
          folderByTag.set(tag, fid);
          folders.push({
            id: fid,
            collectionId: colId,
            parentId: null,
            name: tag,
            description: '',
            auth: defaultAuth(),
            sortOrder: folders.length,
            createdAt: ts,
            updatedAt: ts,
          });
        }
        folderId = folderByTag.get(tag) || null;
      }

      const rawParams = [
        ...(Array.isArray(pathItem.parameters) ? pathItem.parameters : []),
        ...(Array.isArray(op.parameters) ? op.parameters : []),
      ] as Record<string, unknown>[];

      const queryParams: KeyValueItem[] = [];
      const headers: KeyValueItem[] = [];
      for (const p of rawParams) {
        if (p.in === 'query') {
          queryParams.push({
            id: uid(),
            key: String(p.name || ''),
            value: String(p.example ?? ''),
            description: String(p.description || ''),
            enabled: Boolean(p.required),
          });
        } else if (p.in === 'header') {
          headers.push({
            id: uid(),
            key: String(p.name || ''),
            value: String(p.example ?? ''),
            description: String(p.description || ''),
            enabled: Boolean(p.required),
          });
        }
      }

      let body: RequestBodyConfig = {
        mode: 'none',
        raw: '',
        urlEncoded: [],
        formData: [],
        binaryFilePath: '',
      };
      const reqBody = op.requestBody as Record<string, unknown> | undefined;
      const content = reqBody?.content as Record<string, Record<string, unknown>> | undefined;
      if (content?.['application/json']) {
        const media = content['application/json'];
        const sample = media.example ?? synthesizeExampleFromSchema(media.schema as Record<string, unknown> | undefined);
        body = {
          ...body,
          mode: 'json',
          raw: sample ? JSON.stringify(sample, null, 2) : '{}',
        };
        headers.push({ id: uid(), key: 'Content-Type', value: 'application/json', description: '', enabled: true });
      }

      const normalizedPath = pathKey.replace(/\{([^}]+)\}/g, ':$1');
      requests.push({
        id: uid(),
        collectionId: colId,
        folderId,
        name: String(op.summary || op.operationId || `${m.toUpperCase()} ${pathKey}`),
        description: String(op.description || ''),
        method: m.toUpperCase(),
        url: `{{baseUrl}}${normalizedPath.startsWith('/') ? '' : '/'}${normalizedPath}`,
        params: queryParams,
        headers,
        body,
        auth: defaultAuth(),
        settings: defaultSettings(),
        preRequestScript: '',
        testScript: '',
        sortOrder: requests.length,
        createdAt: ts,
        updatedAt: ts,
      });
    }
  }

  return {
    kind: 'openapi',
    collections: [collection],
    folders,
    requests,
    environments: [],
    variables: [],
    summary: `Imported OpenAPI "${collection.name}" (${folders.length} groups, ${requests.length} endpoints)`,
  };
}

function synthesizeExampleFromSchema(schema: Record<string, unknown> | undefined): unknown {
  if (!schema) return undefined;
  if (schema.example !== undefined) return schema.example;
  if (schema.type === 'object' && schema.properties && typeof schema.properties === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(schema.properties as Record<string, Record<string, unknown>>)) {
      out[k] = synthesizeExampleFromSchema(v) ?? '';
    }
    return out;
  }
  if (schema.type === 'array') {
    const item = synthesizeExampleFromSchema(schema.items as Record<string, unknown> | undefined);
    return item !== undefined ? [item] : [];
  }
  if (schema.type === 'number' || schema.type === 'integer') return 0;
  if (schema.type === 'boolean') return true;
  if (schema.type === 'string') return schema.format === 'email' ? 'user@example.com' : 'string';
  return {};
}

export function parseCurlCommand(rawCmd: string, collectionId: string): SavedRequest {
  const normalized = rawCmd.replace(/\\\r?\n/g, ' ').trim();
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (quote) {
      if (ch === quote && normalized[i - 1] !== '\\') {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) tokens.push(current);

  let method = 'GET';
  let methodExplicit = false;
  let url = '';
  const headers: KeyValueItem[] = [];
  let bodyRaw = '';
  let hasBody = false;
  let verifySsl = true;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'curl') continue;
    if ((t === '-X' || t === '--request') && tokens[i + 1]) {
      method = tokens[++i].toUpperCase();
      methodExplicit = true;
    } else if ((t === '-H' || t === '--header') && tokens[i + 1]) {
      const hdr = tokens[++i];
      const idx = hdr.indexOf(':');
      if (idx > 0) {
        headers.push({
          id: uid(),
          key: hdr.slice(0, idx).trim(),
          value: hdr.slice(idx + 1).trim(),
          description: '',
          enabled: true,
        });
      }
    } else if ((t === '-d' || t === '--data' || t === '--data-raw' || t === '--data-binary') && tokens[i + 1]) {
      bodyRaw = tokens[++i];
      hasBody = true;
      if (!methodExplicit) method = 'POST';
    } else if (t === '-k' || t === '--insecure') {
      verifySsl = false;
    } else if (!t.startsWith('-') && !url && (t.startsWith('http://') || t.startsWith('https://') || t.includes('.'))) {
      url = t;
    }
  }

  if (!url) {
    throw new Error('Could not find a target URL in cURL command.');
  }

  const ts = now();
  let params: KeyValueItem[] = [];
  try {
    const u = new URL(url);
    params = Array.from(u.searchParams.entries()).map(([k, v]) => ({
      id: uid(),
      key: k,
      value: v,
      description: '',
      enabled: true,
    }));
    url = `${u.origin}${u.pathname}`;
  } catch {
    // keep raw url if templated
  }

  let bodyMode: BodyMode = 'none';
  if (hasBody) {
    try {
      JSON.parse(bodyRaw);
      bodyMode = 'json';
    } catch {
      bodyMode = 'text';
    }
  }

  return {
    id: uid(),
    collectionId,
    folderId: null,
    name: `${method} ${url}`,
    description: 'Imported from cURL command',
    method,
    url,
    params,
    headers,
    body: {
      mode: bodyMode,
      raw: bodyRaw,
      urlEncoded: [],
      formData: [],
      binaryFilePath: '',
    },
    auth: { ...defaultAuth(), authType: 'none' },
    settings: { ...defaultSettings(), verifySsl },
    preRequestScript: '',
    testScript: '',
    sortOrder: 0,
    createdAt: ts,
    updatedAt: ts,
  };
}
