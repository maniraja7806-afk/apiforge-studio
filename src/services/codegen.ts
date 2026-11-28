import { HttpExecutionRequest } from '../types';

export type SnippetLanguage =
  | 'curl'
  | 'fetch'
  | 'axios'
  | 'python'
  | 'java'
  | 'php'
  | 'go';

function buildFinalUrl(req: HttpExecutionRequest): string {
  const base = req.url.trim() || 'http://localhost';
  const enabledParams = req.params.filter((p) => p.enabled && p.key.trim());
  const extras = [...enabledParams];
  if (req.auth.authType === 'apikey' && req.auth.apiKeyIn === 'query' && req.auth.apiKeyName) {
    extras.push({
      id: 'apikey-q',
      key: req.auth.apiKeyName,
      value: req.auth.apiKeyValue,
      description: '',
      enabled: true,
    });
  }
  if (extras.length === 0) return base;
  const qs = extras
    .map((p) => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value)}`)
    .join('&');
  return base.includes('?') ? `${base}&${qs}` : `${base}?${qs}`;
}

function buildEffectiveHeaders(req: HttpExecutionRequest): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const h of req.headers) {
    if (h.enabled && h.key.trim()) {
      headers[h.key.trim()] = h.value;
    }
  }
  if (req.auth.authType === 'basic') {
    const token = btoa(`${req.auth.username}:${req.auth.password}`);
    headers['Authorization'] = `Basic ${token}`;
  } else if (req.auth.authType === 'bearer' && req.auth.token) {
    headers['Authorization'] = `Bearer ${req.auth.token}`;
  } else if (req.auth.authType === 'oauth2' && req.auth.oauth2.accessToken) {
    headers['Authorization'] = `${req.auth.oauth2.tokenType || 'Bearer'} ${req.auth.oauth2.accessToken}`;
  } else if (req.auth.authType === 'apikey' && req.auth.apiKeyIn === 'header' && req.auth.apiKeyName) {
    headers[req.auth.apiKeyName] = req.auth.apiKeyValue;
  }

  if (req.body.mode === 'json' && !hasHeader(headers, 'content-type')) {
    headers['Content-Type'] = 'application/json';
  } else if (req.body.mode === 'xml' && !hasHeader(headers, 'content-type')) {
    headers['Content-Type'] = 'application/xml';
  } else if (req.body.mode === 'html' && !hasHeader(headers, 'content-type')) {
    headers['Content-Type'] = 'text/html';
  } else if (req.body.mode === 'text' && !hasHeader(headers, 'content-type')) {
    headers['Content-Type'] = 'text/plain';
  } else if (req.body.mode === 'urlencoded' && !hasHeader(headers, 'content-type')) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  return headers;
}

function hasHeader(headers: Record<string, string>, lowerName: string): boolean {
  return Object.keys(headers).some((k) => k.toLowerCase() === lowerName);
}

function getBodyString(req: HttpExecutionRequest): string | null {
  if (req.body.mode === 'none') return null;
  if (['json', 'text', 'xml', 'html'].includes(req.body.mode)) {
    return req.body.raw || '';
  }
  if (req.body.mode === 'urlencoded') {
    return req.body.urlEncoded
      .filter((i) => i.enabled && i.key)
      .map((i) => `${encodeURIComponent(i.key)}=${encodeURIComponent(i.value)}`)
      .join('&');
  }
  return null;
}

function escSingle(s: string): string {
  return s.replace(/'/g, "'\\''");
}

export function generateCodeSnippet(req: HttpExecutionRequest, lang: SnippetLanguage): string {
  const url = buildFinalUrl(req);
  const method = req.method.toUpperCase();
  const headers = buildEffectiveHeaders(req);
  const body = getBodyString(req);

  switch (lang) {
    case 'curl': {
      const parts = [`curl -X ${method} '${escSingle(url)}'`];
      for (const [k, v] of Object.entries(headers)) {
        parts.push(`  -H '${escSingle(k)}: ${escSingle(v)}'`);
      }
      if (req.body.mode === 'formdata') {
        for (const f of req.body.formData.filter((i) => i.enabled && i.key)) {
          if (f.fieldType === 'file') {
            parts.push(`  -F '${escSingle(f.key)}=@${escSingle(f.filePath)}'`);
          } else {
            parts.push(`  -F '${escSingle(f.key)}=${escSingle(f.value)}'`);
          }
        }
      } else if (req.body.mode === 'binary' && req.body.binaryFilePath) {
        parts.push(`  --data-binary '@${escSingle(req.body.binaryFilePath)}'`);
      } else if (body !== null && body.length > 0) {
        parts.push(`  -d '${escSingle(body)}'`);
      }
      if (!req.settings.verifySsl) parts.push('  -k');
      return parts.join(' \\\n');
    }

    case 'fetch': {
      const opts: Record<string, unknown> = { method, headers };
      if (body !== null && !['GET', 'HEAD'].includes(method)) {
        opts.body = body;
      }
      return `const response = await fetch(${JSON.stringify(url)}, ${JSON.stringify(opts, null, 2)});\nconst data = await response.text();\nconsole.log(response.status, data);`;
    }

    case 'axios': {
      const cfg: Record<string, unknown> = { method: method.toLowerCase(), url, headers };
      if (body !== null && !['GET', 'HEAD'].includes(method)) {
        if (req.body.mode === 'json') {
          try {
            cfg.data = JSON.parse(body);
          } catch {
            cfg.data = body;
          }
        } else {
          cfg.data = body;
        }
      }
      return `import axios from 'axios';\n\nconst response = await axios(${JSON.stringify(cfg, null, 2)});\nconsole.log(response.status, response.data);`;
    }

    case 'python': {
      const lines = [
        'import requests',
        '',
        `url = ${JSON.stringify(url)}`,
        `headers = ${JSON.stringify(headers, null, 4)}`,
      ];
      if (body !== null && !['GET', 'HEAD'].includes(method)) {
        lines.push(`payload = ${JSON.stringify(body)}`);
        lines.push(
          `response = requests.request(${JSON.stringify(method)}, url, headers=headers, data=payload, timeout=${Math.ceil(req.settings.timeoutMs / 1000)}, verify=${req.settings.verifySsl ? 'True' : 'False'})`
        );
      } else {
        lines.push(
          `response = requests.request(${JSON.stringify(method)}, url, headers=headers, timeout=${Math.ceil(req.settings.timeoutMs / 1000)}, verify=${req.settings.verifySsl ? 'True' : 'False'})`
        );
      }
      lines.push('print(response.status_code, response.text)');
      return lines.join('\n');
    }

    case 'java': {
      const headerCalls = Object.entries(headers)
        .map(([k, v]) => `    .header(${JSON.stringify(k)}, ${JSON.stringify(v)})`)
        .join('\n');
      const bodyPublisher =
        body !== null && !['GET', 'HEAD'].includes(method)
          ? `HttpRequest.BodyPublishers.ofString(${JSON.stringify(body)})`
          : 'HttpRequest.BodyPublishers.noBody()';
      return [
        'import java.net.URI;',
        'import java.net.http.HttpClient;',
        'import java.net.http.HttpRequest;',
        'import java.net.http.HttpResponse;',
        '',
        'HttpClient client = HttpClient.newHttpClient();',
        'HttpRequest request = HttpRequest.newBuilder()',
        `    .uri(URI.create(${JSON.stringify(url)}))`,
        ...(headerCalls ? [headerCalls] : []),
        `    .method(${JSON.stringify(method)}, ${bodyPublisher})`,
        '    .build();',
        'HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());',
        'System.out.println(response.statusCode() + " " + response.body());',
      ].join('\n');
    }

    case 'php': {
      const hdrArr = Object.entries(headers)
        .map(([k, v]) => `  ${JSON.stringify(`${k}: ${v}`)}`)
        .join(',\n');
      return [
        '<?php',
        '$curl = curl_init();',
        'curl_setopt_array($curl, [',
        `  CURLOPT_URL => ${JSON.stringify(url)},`,
        '  CURLOPT_RETURNTRANSFER => true,',
        `  CURLOPT_CUSTOMREQUEST => ${JSON.stringify(method)},`,
        ...(body !== null && !['GET', 'HEAD'].includes(method)
          ? [`  CURLOPT_POSTFIELDS => ${JSON.stringify(body)},`]
          : []),
        '  CURLOPT_HTTPHEADER => [',
        hdrArr,
        '  ],',
        ']);',
        '$response = curl_exec($curl);',
        'curl_close($curl);',
        'echo $response;',
      ].join('\n');
    }

    case 'go': {
      const hdrLines = Object.entries(headers)
        .map(([k, v]) => `  req.Header.Set(${JSON.stringify(k)}, ${JSON.stringify(v)})`)
        .join('\n');
      const bodyExpr =
        body !== null && !['GET', 'HEAD'].includes(method)
          ? `strings.NewReader(${JSON.stringify(body)})`
          : 'nil';
      return [
        'package main',
        '',
        'import (',
        '  "fmt"',
        '  "io"',
        '  "net/http"',
        ...(bodyExpr !== 'nil' ? ['  "strings"'] : []),
        ')',
        '',
        'func main() {',
        `  req, _ := http.NewRequest(${JSON.stringify(method)}, ${JSON.stringify(url)}, ${bodyExpr})`,
        ...(hdrLines ? [hdrLines] : []),
        '  resp, err := http.DefaultClient.Do(req)',
        '  if err != nil { panic(err) }',
        '  defer resp.Body.Close()',
        '  body, _ := io.ReadAll(resp.Body)',
        '  fmt.Println(resp.StatusCode, string(body))',
        '}',
      ].join('\n');
    }
  }
}
