import { describe, expect, it } from 'vitest';
import {
  buildResolvedExecutionPayload,
  collectScopedVariables,
  interpolateString,
  redactSecretsInText,
  redactSnapshotForHistory,
} from '../src/utils/variables';
import { generateCodeSnippet } from '../src/services/codegen';
import { parseCurlCommand, parseImportPayload } from '../src/services/importers';
import {
  exportCollectionPostmanJson,
  exportEnvironmentJson,
  exportOpenApi,
} from '../src/services/exporters';
import { decodeJwt, evaluateJsonPath, formatJson, jsonToTypeScript } from '../src/utils/jsonTools';
import { createNewTabDraft } from '../src/stores/useAppStore';
import { Collection, Environment, Variable } from '../src/types';

describe('Variable scoping, interpolation & secret redaction', () => {
  const vars: Variable[] = [
    {
      id: 'v1',
      workspaceId: 'ws1',
      scope: 'global',
      scopeId: '',
      key: 'baseUrl',
      value: 'http://global.test',
      isSecret: false,
      enabled: true,
      description: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'v2',
      workspaceId: 'ws1',
      scope: 'environment',
      scopeId: 'env1',
      key: 'baseUrl',
      value: 'http://127.0.0.1:4010',
      isSecret: false,
      enabled: true,
      description: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'v3',
      workspaceId: 'ws1',
      scope: 'environment',
      scopeId: 'env1',
      key: 'apiToken',
      value: 'secret-token-xyz',
      isSecret: true,
      enabled: true,
      description: '',
      createdAt: '',
      updatedAt: '',
    },
  ];

  it('resolves environment scope over global and interpolates templates', () => {
    const scoped = collectScopedVariables({
      variables: vars,
      workspaceId: 'ws1',
      activeEnvironmentId: 'env1',
      dataRow: { userId: '42' },
    });
    expect(scoped.map.baseUrl).toBe('http://127.0.0.1:4010');
    expect(interpolateString('{{baseUrl}}/users/{{userId}}', scoped.map)).toBe(
      'http://127.0.0.1:4010/users/42'
    );
    expect(redactSecretsInText('Bearer secret-token-xyz', scoped.secrets)).toBe('Bearer ••••••••');
  });

  it('scrubs secrets from request history snapshots', () => {
    const draft = createNewTabDraft();
    draft.url = 'http://127.0.0.1:4010/test?k=secret-token-xyz';
    draft.auth.authType = 'bearer';
    draft.auth.token = 'my-bearer-secret';
    const snapshot = JSON.parse(redactSnapshotForHistory(draft, ['secret-token-xyz']));
    expect(snapshot.auth.token).toBe('••••••••');
    expect(snapshot.url).not.toContain('secret-token-xyz');
  });
});

describe('Code snippet generation', () => {
  it('generates cURL, Fetch, Axios, Python, Java, PHP, and Go snippets matching request', () => {
    const draft = createNewTabDraft();
    draft.method = 'POST';
    draft.url = 'http://127.0.0.1:4010/api/users';
    draft.params = [{ id: 'p1', key: 'active', value: 'true', description: '', enabled: true }];
    draft.headers = [{ id: 'h1', key: 'X-App', value: 'Forge', description: '', enabled: true }];
    draft.body.mode = 'json';
    draft.body.raw = '{"name":"Ada"}';
    draft.auth.authType = 'bearer';
    draft.auth.token = 'tok_123';

    const payload = buildResolvedExecutionPayload(draft, {});
    expect(generateCodeSnippet(payload, 'curl')).toContain('Authorization: Bearer tok_123');
    expect(generateCodeSnippet(payload, 'fetch')).toContain('active=true');
    expect(generateCodeSnippet(payload, 'axios')).toContain('"name": "Ada"');
    expect(generateCodeSnippet(payload, 'python')).toContain('import requests');
    expect(generateCodeSnippet(payload, 'java')).toContain('HttpClient.newHttpClient()');
    expect(generateCodeSnippet(payload, 'php')).toContain('curl_init()');
    expect(generateCodeSnippet(payload, 'go')).toContain('http.NewRequest');
  });
});

describe('Import and export formats', () => {
  it('imports and exports Postman collection, OpenAPI YAML, Environment JSON, and cURL', () => {
    const curlReq = parseCurlCommand(
      `curl -X POST https://api.local/items -H "X-Key: abc" -d '{"ok":true}'`,
      'c1'
    );
    expect(curlReq.method).toBe('POST');
    expect(curlReq.url).toBe('https://api.local/items');
    expect(curlReq.body.mode).toBe('json');

    const openapiYaml = `
openapi: 3.0.3
info:
  title: Sample Orders API
  version: 1.0.0
servers:
  - url: http://127.0.0.1:4010
paths:
  /orders:
    get:
      summary: List Orders
      tags: [Orders]
`;
    const oaRes = parseImportPayload(openapiYaml, 'ws1');
    expect(oaRes.kind).toBe('openapi');
    expect(oaRes.collections[0].name).toBe('Sample Orders API');
    expect(oaRes.requests[0].method).toBe('GET');

    const col: Collection = oaRes.collections[0];
    const pmJson = exportCollectionPostmanJson(col, oaRes.folders, oaRes.requests);
    const reImported = parseImportPayload(pmJson, 'ws1');
    expect(reImported.kind).toBe('postman_collection');
    expect(reImported.requests.length).toBe(1);

    const exportedYaml = exportOpenApi(col, oaRes.folders, oaRes.requests, 'yaml');
    expect(exportedYaml).toContain('openapi: 3.0.3');

    const env: Environment = {
      id: 'e1',
      workspaceId: 'ws1',
      name: 'Dev',
      isActive: true,
      createdAt: '',
      updatedAt: '',
    };
    const envJson = exportEnvironmentJson(env, [
      {
        id: 'v1',
        workspaceId: 'ws1',
        scope: 'environment',
        scopeId: 'e1',
        key: 'apiKey',
        value: 'super-secret',
        isSecret: true,
        enabled: true,
        description: '',
        createdAt: '',
        updatedAt: '',
      },
    ]);
    expect(envJson).not.toContain('super-secret');
  });

  it('rejects invalid import content with clear validation error', () => {
    expect(() => parseImportPayload('{"hello":"world"}', 'ws1')).toThrow(/Unrecognized import format/);
  });
});

describe('Developer utilities', () => {
  it('formats JSON, converts to TypeScript interfaces, decodes JWT, and evaluates JSONPath', () => {
    const fmt = formatJson('{"a":1,"b":[2,3]}');
    expect(fmt.ok).toBe(true);
    expect(fmt.formatted).toContain('\n');

    const ts = jsonToTypeScript('{"id":1,"profile":{"email":"a@b.com"}}', 'User');
    expect(ts).toContain('export interface User');
    expect(ts).toContain('export interface Profile');

    const h = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const p = btoa(JSON.stringify({ sub: '123', role: 'admin' }));
    const jwt = decodeJwt(`${h}.${p}.sig`);
    expect(jwt.payload.role).toBe('admin');

    expect(evaluateJsonPath({ users: [{ name: 'Ada' }] }, '$.users[0].name')).toBe('Ada');
  });
});
