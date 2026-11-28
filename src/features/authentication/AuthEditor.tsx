import React, { useState } from 'react';
import { KeyRound, RefreshCw, ShieldAlert } from 'lucide-react';
import { AuthConfig, AuthType } from '../../types';
import { tauriApi } from '../../services/tauri';
import { VariableInput } from '../../components/VariableInput';

interface AuthEditorProps {
  auth: AuthConfig;
  allowInherit?: boolean;
  verifySsl?: boolean;
  onChange: (next: AuthConfig) => void;
}

export const AuthEditor: React.FC<AuthEditorProps> = ({
  auth,
  allowInherit = true,
  verifySsl = true,
  onChange,
}) => {
  const [oauthBusy, setOauthBusy] = useState(false);
  const [oauthMessage, setOauthMessage] = useState<string | null>(null);

  const setType = (authType: AuthType) => onChange({ ...auth, authType });

  const handleOAuthFetch = async () => {
    setOauthBusy(true);
    setOauthMessage(null);
    try {
      const res =
        auth.oauth2.grantType === 'authorization_code_pkce'
          ? await tauriApi.oauthPkceAuthorize({
              authUrl: auth.oauth2.authUrl,
              tokenUrl: auth.oauth2.tokenUrl,
              clientId: auth.oauth2.clientId,
              clientSecret: auth.oauth2.clientSecret,
              scope: auth.oauth2.scope,
              verifySsl,
            })
          : await tauriApi.oauthClientCredentials({
              tokenUrl: auth.oauth2.tokenUrl,
              clientId: auth.oauth2.clientId,
              clientSecret: auth.oauth2.clientSecret,
              scope: auth.oauth2.scope,
              verifySsl,
            });
      onChange({
        ...auth,
        oauth2: {
          ...auth.oauth2,
          accessToken: res.accessToken,
          refreshToken: res.refreshToken || auth.oauth2.refreshToken,
          tokenType: res.tokenType || 'Bearer',
          expiresAt: res.expiresIn ? Date.now() + res.expiresIn * 1000 : null,
        },
      });
      setOauthMessage('Access token acquired successfully.');
    } catch (err) {
      setOauthMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setOauthBusy(false);
    }
  };

  const handleOAuthRefresh = async () => {
    if (!auth.oauth2.refreshToken) return;
    setOauthBusy(true);
    setOauthMessage(null);
    try {
      const res = await tauriApi.oauthRefreshToken({
        tokenUrl: auth.oauth2.tokenUrl,
        clientId: auth.oauth2.clientId,
        clientSecret: auth.oauth2.clientSecret,
        refreshToken: auth.oauth2.refreshToken,
        verifySsl,
      });
      onChange({
        ...auth,
        oauth2: {
          ...auth.oauth2,
          accessToken: res.accessToken,
          refreshToken: res.refreshToken || auth.oauth2.refreshToken,
          tokenType: res.tokenType || 'Bearer',
          expiresAt: res.expiresIn ? Date.now() + res.expiresIn * 1000 : null,
        },
      });
      setOauthMessage('Access token refreshed.');
    } catch (err) {
      setOauthMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setOauthBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 text-xs">
      <div className="flex items-center gap-3">
        <label className="w-28 font-medium text-forge-muted">Auth Type</label>
        <select
          aria-label="Authorization type"
          value={auth.authType}
          onChange={(e) => setType(e.target.value as AuthType)}
          className="h-8 w-64 rounded-md border border-forge-border bg-forge-bg px-2.5 text-xs text-forge-text outline-none focus:border-blue-500"
        >
          {allowInherit && <option value="inherit">Inherit auth from parent</option>}
          <option value="none">No Auth</option>
          <option value="basic">Basic Auth</option>
          <option value="bearer">Bearer Token</option>
          <option value="apikey">API Key</option>
          <option value="oauth2">OAuth 2.0</option>
          <option value="digest">Digest Auth</option>
        </select>
      </div>

      {auth.authType === 'inherit' && (
        <div className="rounded-lg border border-forge-border bg-forge-elevated/40 p-3 text-forge-muted">
          This request inherits authorization settings from its parent folder or collection.
        </div>
      )}

      {auth.authType === 'none' && (
        <div className="rounded-lg border border-forge-border bg-forge-elevated/40 p-3 text-forge-muted">
          No authentication headers or parameters will be attached to this request.
        </div>
      )}

      {(auth.authType === 'basic' || auth.authType === 'digest') && (
        <div className="grid max-w-lg gap-3">
          <div className="flex items-center gap-3">
            <label className="w-28 text-forge-muted">Username</label>
            <VariableInput
              value={auth.username}
              onChange={(username) => onChange({ ...auth, username })}
              placeholder="{{username}}"
              className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex items-center gap-3">
            <label className="w-28 text-forge-muted">Password</label>
            <VariableInput
              type="password"
              value={auth.password}
              onChange={(password) => onChange({ ...auth, password })}
              placeholder="{{password}}"
              className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
            />
          </div>
          {auth.authType === 'digest' && (
            <p className="text-[11px] text-forge-muted">
              Supports RFC 2617 / 7616 MD5 and SHA-256 Digest challenge-response automatically.
            </p>
          )}
        </div>
      )}

      {auth.authType === 'bearer' && (
        <div className="flex max-w-xl items-center gap-3">
          <label className="w-28 text-forge-muted">Bearer Token</label>
          <VariableInput
            type="password"
            value={auth.token}
            onChange={(token) => onChange({ ...auth, token })}
            placeholder="{{apiToken}}"
            className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
          />
        </div>
      )}

      {auth.authType === 'apikey' && (
        <div className="grid max-w-lg gap-3">
          <div className="flex items-center gap-3">
            <label className="w-28 text-forge-muted">Key Name</label>
            <VariableInput
              value={auth.apiKeyName}
              onChange={(apiKeyName) => onChange({ ...auth, apiKeyName })}
              placeholder="X-API-Key"
              className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex items-center gap-3">
            <label className="w-28 text-forge-muted">Key Value</label>
            <VariableInput
              type="password"
              value={auth.apiKeyValue}
              onChange={(apiKeyValue) => onChange({ ...auth, apiKeyValue })}
              placeholder="{{apiKey}}"
              className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex items-center gap-3">
            <label className="w-28 text-forge-muted">Add To</label>
            <select
              value={auth.apiKeyIn}
              onChange={(e) => onChange({ ...auth, apiKeyIn: e.target.value as 'header' | 'query' })}
              className="h-8 w-44 rounded-md border border-forge-border bg-forge-bg px-2.5 text-xs text-forge-text outline-none"
            >
              <option value="header">Request Header</option>
              <option value="query">Query Parameter</option>
            </select>
          </div>
        </div>
      )}

      {auth.authType === 'oauth2' && (
        <div className="grid max-w-2xl gap-3 rounded-lg border border-forge-border bg-forge-surface/50 p-3">
          <div className="flex items-center gap-3">
            <label className="w-32 text-forge-muted">Grant Type</label>
            <select
              value={auth.oauth2.grantType}
              onChange={(e) =>
                onChange({ ...auth, oauth2: { ...auth.oauth2, grantType: e.target.value } })
              }
              className="h-8 w-64 rounded-md border border-forge-border bg-forge-bg px-2.5 text-xs text-forge-text outline-none"
            >
              <option value="client_credentials">Client Credentials</option>
              <option value="authorization_code_pkce">Authorization Code (PKCE)</option>
              <option value="manual">Manual Access Token</option>
            </select>
          </div>

          {auth.oauth2.grantType === 'authorization_code_pkce' && (
            <div className="flex items-center gap-3">
              <label className="w-32 text-forge-muted">Auth URL</label>
              <VariableInput
                value={auth.oauth2.authUrl}
                onChange={(authUrl) => onChange({ ...auth, oauth2: { ...auth.oauth2, authUrl } })}
                placeholder="https://auth.example.com/authorize"
                className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none"
              />
            </div>
          )}

          {auth.oauth2.grantType !== 'manual' && (
            <>
              <div className="flex items-center gap-3">
                <label className="w-32 text-forge-muted">Token URL</label>
                <VariableInput
                  value={auth.oauth2.tokenUrl}
                  onChange={(tokenUrl) => onChange({ ...auth, oauth2: { ...auth.oauth2, tokenUrl } })}
                  placeholder="https://auth.example.com/oauth/token"
                  className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none"
                />
              </div>
              <div className="flex items-center gap-3">
                <label className="w-32 text-forge-muted">Client ID</label>
                <VariableInput
                  value={auth.oauth2.clientId}
                  onChange={(clientId) => onChange({ ...auth, oauth2: { ...auth.oauth2, clientId } })}
                  placeholder="{{oauthClientId}}"
                  className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none"
                />
              </div>
              <div className="flex items-center gap-3">
                <label className="w-32 text-forge-muted">Client Secret</label>
                <VariableInput
                  type="password"
                  value={auth.oauth2.clientSecret}
                  onChange={(clientSecret) =>
                    onChange({ ...auth, oauth2: { ...auth.oauth2, clientSecret } })
                  }
                  placeholder="{{oauthClientSecret}}"
                  className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none"
                />
              </div>
              <div className="flex items-center gap-3">
                <label className="w-32 text-forge-muted">Scope</label>
                <VariableInput
                  value={auth.oauth2.scope}
                  onChange={(scope) => onChange({ ...auth, oauth2: { ...auth.oauth2, scope } })}
                  placeholder="read:users write:users"
                  className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none"
                />
              </div>
            </>
          )}

          <div className="flex items-center gap-3">
            <label className="w-32 text-forge-muted">Access Token</label>
            <VariableInput
              type="password"
              value={auth.oauth2.accessToken}
              onChange={(accessToken) =>
                onChange({ ...auth, oauth2: { ...auth.oauth2, accessToken } })
              }
              placeholder="Bearer access token"
              className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none"
            />
          </div>

          <div className="flex items-center gap-3">
            <label className="w-32 text-forge-muted">Refresh Token</label>
            <VariableInput
              type="password"
              value={auth.oauth2.refreshToken}
              onChange={(refreshToken) =>
                onChange({ ...auth, oauth2: { ...auth.oauth2, refreshToken } })
              }
              placeholder="Optional refresh token"
              className="h-8 w-full rounded-md border border-forge-border bg-forge-bg px-2.5 font-mono text-xs text-forge-text outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {auth.oauth2.grantType !== 'manual' && (
              <button
                type="button"
                disabled={oauthBusy}
                onClick={() => void handleOAuthFetch()}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {oauthBusy ? 'Authorizing...' : 'Get New Access Token'}
              </button>
            )}
            {auth.oauth2.refreshToken && (
              <button
                type="button"
                disabled={oauthBusy}
                onClick={() => void handleOAuthRefresh()}
                className="inline-flex items-center gap-1.5 rounded-md border border-forge-border bg-forge-elevated px-3 py-1.5 text-xs font-medium text-forge-text hover:bg-forge-hover"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Token
              </button>
            )}
            {oauthMessage && <span className="text-xs text-blue-300">{oauthMessage}</span>}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-forge-muted">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
            <span>
              PKCE flows bind a temporary loopback listener on 127.0.0.1 with CSRF state validation.
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
