export function formatJson(raw: string): { ok: boolean; formatted: string; error?: string } {
  try {
    const parsed = JSON.parse(raw);
    return { ok: true, formatted: JSON.stringify(parsed, null, 2) };
  } catch (err) {
    return {
      ok: false,
      formatted: raw,
      error: err instanceof Error ? err.message : 'Invalid JSON',
    };
  }
}

export function minifyJson(raw: string): { ok: boolean; formatted: string; error?: string } {
  try {
    const parsed = JSON.parse(raw);
    return { ok: true, formatted: JSON.stringify(parsed) };
  } catch (err) {
    return {
      ok: false,
      formatted: raw,
      error: err instanceof Error ? err.message : 'Invalid JSON',
    };
  }
}

export function jsonToTypeScript(raw: string, rootName = 'RootResponse'): string {
  const parsed = JSON.parse(raw);
  const interfaces: string[] = [];
  const seen = new Set<string>();

  function toPascal(s: string): string {
    const cleaned = s.replace(/[^a-zA-Z0-9]+(.)/g, (_, c: string) => c.toUpperCase());
    const out = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    return out || 'Item';
  }

  function inferType(val: unknown, nameHint: string): string {
    if (val === null) return 'null';
    if (Array.isArray(val)) {
      if (val.length === 0) return 'unknown[]';
      const inner = inferType(val[0], `${nameHint}Item`);
      return `${inner}[]`;
    }
    if (typeof val === 'object') {
      const ifaceName = toPascal(nameHint);
      if (!seen.has(ifaceName)) {
        seen.add(ifaceName);
        const obj = val as Record<string, unknown>;
        const lines = Object.entries(obj).map(([k, v]) => {
          const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
          return `  ${safeKey}: ${inferType(v, k)};`;
        });
        interfaces.push(`export interface ${ifaceName} {\n${lines.join('\n')}\n}`);
      }
      return ifaceName;
    }
    return typeof val;
  }

  const rootType = inferType(parsed, rootName);
  if (interfaces.length === 0) {
    return `export type ${toPascal(rootName)} = ${rootType};`;
  }
  return interfaces.reverse().join('\n\n');
}

export function decodeJwt(token: string): {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
  isExpired?: boolean;
} {
  const clean = token.trim().replace(/^Bearer\s+/i, '');
  const parts = clean.split('.');
  if (parts.length < 2) {
    throw new Error('JWT must contain at least header and payload segments');
  }
  const decodePart = (segment: string) => {
    const pad = segment.length % 4 === 0 ? '' : '='.repeat(4 - (segment.length % 4));
    const b64 = segment.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const json = decodeURIComponent(
      Array.from(atob(b64))
        .map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
        .join('')
    );
    return JSON.parse(json) as Record<string, unknown>;
  };

  const header = decodePart(parts[0]);
  const payload = decodePart(parts[1]);
  const exp = typeof payload.exp === 'number' ? payload.exp : undefined;
  return {
    header,
    payload,
    signature: parts[2] || '',
    isExpired: exp !== undefined ? Date.now() / 1000 > exp : undefined,
  };
}

export function evaluateJsonPath(data: unknown, pathExpr: string): unknown {
  const expr = pathExpr.trim();
  if (!expr || expr === '$') return data;
  let normalized = expr.startsWith('$.') ? expr.slice(2) : expr.startsWith('$') ? expr.slice(1) : expr;
  const tokens: (string | number)[] = [];
  const regex = /([^.[\]]+)|\[(\d+|'[^']*'|"[^"]*")]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(normalized)) !== null) {
    if (m[1] !== undefined) {
      tokens.push(m[1]);
    } else if (m[2] !== undefined) {
      const inner = m[2];
      if (/^\d+$/.test(inner)) tokens.push(Number(inner));
      else tokens.push(inner.slice(1, -1));
    }
  }
  let curr: unknown = data;
  for (const tok of tokens) {
    if (curr === null || curr === undefined) return undefined;
    if (Array.isArray(curr) && typeof tok === 'number') {
      curr = curr[tok];
    } else if (typeof curr === 'object') {
      curr = (curr as Record<string, unknown>)[String(tok)];
    } else {
      return undefined;
    }
  }
  return curr;
}

export const HTTP_STATUS_REFERENCE: { code: number; title: string; category: string; description: string }[] = [
  { code: 200, title: 'OK', category: '2xx Success', description: 'Standard response for successful HTTP requests.' },
  { code: 201, title: 'Created', category: '2xx Success', description: 'Request fulfilled and resulted in a new resource.' },
  { code: 202, title: 'Accepted', category: '2xx Success', description: 'Accepted for asynchronous processing.' },
  { code: 204, title: 'No Content', category: '2xx Success', description: 'Processed successfully with no response body.' },
  { code: 301, title: 'Moved Permanently', category: '3xx Redirection', description: 'Resource permanently relocated to Location header.' },
  { code: 302, title: 'Found', category: '3xx Redirection', description: 'Temporary redirect to another URI.' },
  { code: 304, title: 'Not Modified', category: '3xx Redirection', description: 'Cached version remains valid.' },
  { code: 307, title: 'Temporary Redirect', category: '3xx Redirection', description: 'Temporary redirect preserving HTTP method.' },
  { code: 400, title: 'Bad Request', category: '4xx Client Error', description: 'Malformed syntax or invalid parameters.' },
  { code: 401, title: 'Unauthorized', category: '4xx Client Error', description: 'Authentication credentials missing or invalid.' },
  { code: 403, title: 'Forbidden', category: '4xx Client Error', description: 'Authenticated user lacks permission.' },
  { code: 404, title: 'Not Found', category: '4xx Client Error', description: 'Target resource does not exist.' },
  { code: 405, title: 'Method Not Allowed', category: '4xx Client Error', description: 'HTTP method not supported for this endpoint.' },
  { code: 409, title: 'Conflict', category: '4xx Client Error', description: 'Request conflicts with current resource state.' },
  { code: 422, title: 'Unprocessable Entity', category: '4xx Client Error', description: 'Validation error on structured request body.' },
  { code: 429, title: 'Too Many Requests', category: '4xx Client Error', description: 'Rate limit exceeded.' },
  { code: 500, title: 'Internal Server Error', category: '5xx Server Error', description: 'Unexpected server-side exception.' },
  { code: 502, title: 'Bad Gateway', category: '5xx Server Error', description: 'Upstream server returned an invalid response.' },
  { code: 503, title: 'Service Unavailable', category: '5xx Server Error', description: 'Server temporarily overloaded or in maintenance.' },
  { code: 504, title: 'Gateway Timeout', category: '5xx Server Error', description: 'Upstream server failed to respond in time.' },
];
