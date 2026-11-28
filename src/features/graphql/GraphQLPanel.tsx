import React, { useState } from 'react';
import { Play, Sparkles } from 'lucide-react';
import { tauriApi } from '../../services/tauri';
import { HttpExecutionResponse, KeyValueItem } from '../../types';
import { KeyValueEditor } from '../../components/KeyValueEditor';
import { ResponseViewer } from '../response-viewer/ResponseViewer';
import { useAppStore } from '../../stores/useAppStore';
import { collectScopedVariables, interpolateKeyValues, interpolateString } from '../../utils/variables';

export const GraphQLPanel: React.FC = () => {
  const { variables, activeWorkspaceId, environments } = useAppStore();
  const [endpoint, setEndpoint] = useState('http://127.0.0.1:4010/graphql');
  const [query, setQuery] = useState(
    'query GetUsers($limit: Int) {\n  users(limit: $limit) {\n    id\n    name\n    role\n  }\n}'
  );
  const [varsJson, setVarsJson] = useState('{\n  "limit": 10\n}');
  const [headers, setHeaders] = useState<KeyValueItem[]>([
    { id: '1', key: 'Content-Type', value: 'application/json', description: '', enabled: true },
  ]);
  const [tab, setTab] = useState<'query' | 'headers'>('query');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<HttpExecutionResponse | null>(null);

  const formatGraphQL = () => {
    // Clean indentation formatter for GraphQL queries
    const lines = query
      .replace(/\{\s*/g, ' {\n')
      .replace(/\s*\}/g, '\n}')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    let indent = 0;
    const formatted = lines.map((line) => {
      if (line.startsWith('}')) indent = Math.max(0, indent - 1);
      const out = `${'  '.repeat(indent)}${line}`;
      if (line.endsWith('{')) indent++;
      return out;
    });
    setQuery(formatted.join('\n'));
  };

  const handleExecute = async () => {
    setLoading(true);
    try {
      const activeEnv = environments.find(
        (e) => e.workspaceId === activeWorkspaceId && e.isActive
      );
      const scoped = collectScopedVariables({
        variables,
        workspaceId: activeWorkspaceId,
        activeEnvironmentId: activeEnv?.id,
      });
      let parsedVars: Record<string, unknown> = {};
      if (varsJson.trim()) {
        try {
          parsedVars = JSON.parse(interpolateString(varsJson, scoped.map));
        } catch {
          parsedVars = {};
        }
      }
      const res = await tauriApi.executeHttpRequest({
        requestId: crypto.randomUUID(),
        method: 'POST',
        url: interpolateString(endpoint, scoped.map),
        params: [],
        headers: interpolateKeyValues(headers, scoped.map),
        cookies: [],
        body: {
          mode: 'json',
          raw: JSON.stringify({ query, variables: parsedVars }),
          urlEncoded: [],
          formData: [],
          binaryFilePath: '',
        },
        auth: {
          authType: 'none',
          username: '',
          password: '',
          token: '',
          apiKeyName: '',
          apiKeyValue: '',
          apiKeyIn: 'header',
          oauth2: {
            grantType: 'manual',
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
        },
        settings: {
          timeoutMs: 30000,
          followRedirects: true,
          maxRedirects: 10,
          verifySsl: true,
          proxyUrl: '',
        },
      });
      setResponse(res);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-forge-bg p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-forge-text">GraphQL Client</h2>
          <p className="text-xs text-forge-muted">
            Dedicated GraphQL query, variables, headers, formatting, and response workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={formatGraphQL}
          className="inline-flex items-center gap-1 rounded-md border border-forge-border bg-forge-surface px-2.5 py-1.5 text-xs hover:bg-forge-hover"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          Format Query
        </button>
      </div>

      <div className="mb-3 flex items-center gap-2">
        <input
          value={endpoint}
          onChange={(e) => setEndpoint(e.target.value)}
          placeholder="https://api.example.com/graphql"
          className="h-9 flex-1 rounded-lg border border-forge-border bg-forge-surface px-3 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
        />
        <button
          type="button"
          onClick={() => void handleExecute()}
          disabled={loading}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-purple-600 px-4 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          Execute Query
        </button>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="flex flex-col overflow-hidden rounded-xl border border-forge-border bg-forge-surface">
          <div className="flex border-b border-forge-border px-3">
            <button
              type="button"
              onClick={() => setTab('query')}
              className={`border-b-2 px-3 py-2 text-xs ${
                tab === 'query'
                  ? 'border-purple-500 font-medium text-purple-400'
                  : 'border-transparent text-forge-muted'
              }`}
            >
              Query & Variables
            </button>
            <button
              type="button"
              onClick={() => setTab('headers')}
              className={`border-b-2 px-3 py-2 text-xs ${
                tab === 'headers'
                  ? 'border-purple-500 font-medium text-purple-400'
                  : 'border-transparent text-forge-muted'
              }`}
            >
              Headers ({headers.length})
            </button>
          </div>
          {tab === 'query' ? (
            <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
              <label className="text-[11px] font-semibold uppercase text-forge-muted">
                GraphQL Query
              </label>
              <textarea
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="min-h-0 flex-[2] resize-none rounded-lg border border-forge-border bg-forge-bg p-2.5 font-mono text-xs outline-none focus:border-purple-500"
              />
              <label className="text-[11px] font-semibold uppercase text-forge-muted">
                Query Variables (JSON)
              </label>
              <textarea
                value={varsJson}
                onChange={(e) => setVarsJson(e.target.value)}
                className="min-h-0 flex-1 resize-none rounded-lg border border-forge-border bg-forge-bg p-2.5 font-mono text-xs outline-none focus:border-purple-500"
              />
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-auto p-3">
              <KeyValueEditor items={headers} onChange={setHeaders} />
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-forge-border bg-forge-surface">
          <ResponseViewer
            response={response}
            isSending={loading}
            onRetry={() => void handleExecute()}
          />
        </div>
      </div>
    </div>
  );
};
