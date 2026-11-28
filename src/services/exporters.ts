import yaml from 'js-yaml';
import {
  Collection,
  Environment,
  Folder,
  HistoryEntry,
  SavedRequest,
  TestRunItemResult,
  TestRunRecord,
  Variable,
  WorkspaceBundle,
} from '../types';

export function exportProjectJson(bundle: WorkspaceBundle, workspaceId: string): string {
  const sanitizedVars = bundle.variables
    .filter((v) => v.workspaceId === workspaceId)
    .map((v) => ({
      ...v,
      value: v.isSecret ? '' : v.value,
    }));
  const wsCols = bundle.collections.filter((c) => c.workspaceId === workspaceId);
  const colIds = new Set(wsCols.map((c) => c.id));
  const payload = {
    apiforgeVersion: '1.0.0',
    exportedAt: new Date().toISOString(),
    bundle: {
      workspaces: bundle.workspaces.filter((w) => w.id === workspaceId),
      collections: wsCols,
      folders: bundle.folders.filter((f) => colIds.has(f.collectionId)),
      requests: bundle.requests.filter((r) => colIds.has(r.collectionId)),
      environments: bundle.environments.filter((e) => e.workspaceId === workspaceId),
      variables: sanitizedVars,
      documentationGroups: bundle.documentationGroups.filter((d) => d.workspaceId === workspaceId),
    },
  };
  return JSON.stringify(payload, null, 2);
}

export function exportCollectionPostmanJson(
  collection: Collection,
  folders: Folder[],
  requests: SavedRequest[]
): string {
  const colFolders = folders.filter((f) => f.collectionId === collection.id);
  const colRequests = requests.filter((r) => r.collectionId === collection.id);

  function reqToPostmanItem(r: SavedRequest) {
    return {
      name: r.name,
      request: {
        method: r.method,
        header: r.headers.map((h) => ({
          key: h.key,
          value: h.isSecret ? '' : h.value,
          disabled: !h.enabled,
        })),
        url: {
          raw: r.url,
          query: r.params.map((p) => ({
            key: p.key,
            value: p.value,
            disabled: !p.enabled,
          })),
        },
        body:
          r.body.mode === 'none'
            ? undefined
            : {
                mode: r.body.mode === 'urlencoded' ? 'urlencoded' : r.body.mode === 'formdata' ? 'formdata' : 'raw',
                raw: r.body.raw,
              },
        description: r.description,
      },
      event: [
        ...(r.preRequestScript
          ? [{ listen: 'prerequest', script: { type: 'text/javascript', exec: r.preRequestScript.split('\n') } }]
          : []),
        ...(r.testScript
          ? [{ listen: 'test', script: { type: 'text/javascript', exec: r.testScript.split('\n') } }]
          : []),
      ],
    };
  }

  function buildFolderItems(parentId: string | null): unknown[] {
    const childFolders = colFolders
      .filter((f) => (f.parentId ?? null) === parentId)
      .map((f) => ({
        name: f.name,
        description: f.description,
        item: buildFolderItems(f.id),
      }));
    const childReqs = colRequests
      .filter((r) => (r.folderId ?? null) === parentId)
      .map(reqToPostmanItem);
    return [...childFolders, ...childReqs];
  }

  const doc = {
    info: {
      _postman_id: collection.id,
      name: collection.name,
      description: collection.description,
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    variable: collection.variables.map((v) => ({
      key: v.key,
      value: v.isSecret ? '' : v.value,
      disabled: !v.enabled,
    })),
    item: buildFolderItems(null),
  };
  return JSON.stringify(doc, null, 2);
}

export function exportEnvironmentJson(env: Environment, variables: Variable[]): string {
  const envVars = variables.filter((v) => v.scope === 'environment' && v.scopeId === env.id);
  return JSON.stringify(
    {
      id: env.id,
      name: env.name,
      values: envVars.map((v) => ({
        key: v.key,
        value: v.isSecret ? '' : v.value,
        type: v.isSecret ? 'secret' : 'default',
        enabled: v.enabled,
        description: v.description,
      })),
    },
    null,
    2
  );
}

export function collectionToOpenApiObject(
  collection: Collection,
  folders: Folder[],
  requests: SavedRequest[],
  baseUrl = 'https://api.example.com'
): Record<string, unknown> {
  const folderNameById = new Map(folders.map((f) => [f.id, f.name]));
  const paths: Record<string, Record<string, unknown>> = {};

  for (const r of requests.filter((req) => req.collectionId === collection.id)) {
    let pathStr = r.url.replace(/\{\{[^}]+\}\}/g, '');
    try {
      if (pathStr.startsWith('http://') || pathStr.startsWith('https://')) {
        pathStr = new URL(pathStr).pathname;
      }
    } catch {
      // keep relative path
    }
    if (!pathStr.startsWith('/')) pathStr = `/${pathStr}`;
    pathStr = pathStr.replace(/:([a-zA-Z0-9_]+)/g, '{$1}');

    const method = r.method.toLowerCase();
    if (!paths[pathStr]) paths[pathStr] = {};

    const parameters = [
      ...r.params
        .filter((p) => p.key)
        .map((p) => ({
          name: p.key,
          in: 'query',
          required: p.enabled,
          description: p.description || '',
          schema: { type: 'string' },
          example: p.value,
        })),
      ...r.headers
        .filter((h) => h.key && h.key.toLowerCase() !== 'content-type')
        .map((h) => ({
          name: h.key,
          in: 'header',
          required: h.enabled,
          schema: { type: 'string' },
        })),
    ];

    const op: Record<string, unknown> = {
      summary: r.name,
      description: r.description || '',
      tags: r.folderId && folderNameById.has(r.folderId) ? [folderNameById.get(r.folderId)] : [collection.name],
      parameters,
      responses: {
        '200': {
          description: 'Successful response',
        },
      },
    };

    if (['post', 'put', 'patch'].includes(method) && r.body.mode === 'json') {
      let example: unknown = undefined;
      try {
        example = JSON.parse(r.body.raw);
      } catch {
        example = r.body.raw;
      }
      op.requestBody = {
        content: {
          'application/json': {
            schema: { type: 'object' },
            example,
          },
        },
      };
    }

    paths[pathStr][method] = op;
  }

  return {
    openapi: '3.0.3',
    info: {
      title: collection.name,
      version: '1.0.0',
      description: collection.description || 'Generated by APIForge Studio',
    },
    servers: [{ url: baseUrl }],
    paths,
  };
}

export function exportOpenApi(
  collection: Collection,
  folders: Folder[],
  requests: SavedRequest[],
  format: 'json' | 'yaml',
  baseUrl?: string
): string {
  const spec = collectionToOpenApiObject(collection, folders, requests, baseUrl);
  return format === 'yaml' ? yaml.dump(spec, { noRefs: true }) : JSON.stringify(spec, null, 2);
}

export function exportTestRunReport(run: TestRunRecord, format: 'json' | 'markdown'): string {
  const items: TestRunItemResult[] = JSON.parse(run.resultsJson || '[]');
  if (format === 'json') {
    return JSON.stringify({ ...run, results: items }, null, 2);
  }
  const lines = [
    `# APIForge Studio Test Report — ${run.targetName}`,
    '',
    `- **Run ID:** ${run.id}`,
    `- **Executed At:** ${run.createdAt}`,
    `- **Iterations:** ${run.iterations}`,
    `- **Total Requests:** ${run.totalRequests}`,
    `- **Assertions Passed:** ${run.passedAssertions}`,
    `- **Assertions Failed:** ${run.failedAssertions}`,
    `- **Total Duration:** ${run.durationMs} ms`,
    '',
    '## Request Results',
    '',
  ];
  for (const item of items) {
    lines.push(
      `### [Iter ${item.iteration}] ${item.method} ${item.requestName} — ${item.statusCode || 'ERR'} (${item.durationMs} ms)`
    );
    lines.push(`URL: \`${item.url}\``);
    if (item.error) lines.push(`- Error: ${item.error}`);
    for (const a of item.assertions) {
      lines.push(`- ${a.passed ? 'PASS' : 'FAIL'}: ${a.name}${a.error ? ` (${a.error})` : ''}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function exportHistory(entries: HistoryEntry[], format: 'json' | 'csv'): string {
  if (format === 'json') {
    return JSON.stringify(entries, null, 2);
  }
  const esc = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const header = 'id,method,url,statusCode,statusText,durationMs,sizeBytes,collection,environment,createdAt';
  const rows = entries.map((e) =>
    [
      esc(e.id),
      esc(e.method),
      esc(e.url),
      esc(e.statusCode ?? ''),
      esc(e.statusText),
      esc(e.durationMs),
      esc(e.sizeBytes),
      esc(e.collectionName),
      esc(e.environmentName),
      esc(e.createdAt),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}
