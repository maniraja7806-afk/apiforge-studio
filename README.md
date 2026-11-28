# APIForge Studio

**APIForge Studio** is a native Windows desktop API development, testing, mocking, and documentation platform built with **Tauri 2 (Rust)**, **React**, **TypeScript**, **Vite**, **Tailwind CSS**, **Zustand**, **Framer Motion**, and **SQLite**.

---

## Key Features

- **Real Native HTTP Engine (`reqwest`)**: Supports `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`, and arbitrary custom HTTP methods; query parameters; headers; cookies; request cancellation; concurrency limiting; redirect hop tracking; DNS/TCP/TTFB/download timing breakdown; configurable timeouts; proxy URLs; and TLS verification enabled by default (with explicit testing-only opt-out).
- **Complete Body Modes**: None, JSON (with formatter), Text, XML, HTML, `application/x-www-form-urlencoded`, `multipart/form-data` (text & file uploads), and raw binary file uploads.
- **Response Inspector**: Pretty JSON tree with syntax highlighting, collapsible nodes, in-response search, and click-to-copy JSONPath; Raw, XML, HTML sandboxed preview, Image preview, Headers, Set-Cookie table, Test Assertions summary, Response comparison, Copy response, and Save/Download binary response.
- **Authentication Manager**: No Auth, Basic, Bearer Token, API Key (header or query), Digest (MD5 & SHA-256 challenge-response), OAuth 2.0 Client Credentials, OAuth 2.0 Authorization Code with PKCE (loopback `127.0.0.1` callback with CSRF `state` verification), Token Refresh, and Collection/Folder auth inheritance.
- **Collections & Workspaces**: Multi-workspace management, nested folders, collection-level auth/headers/variables, duplicate/move/reorder requests, and a clearly labeled starter sample collection.
- **Environments & Scoped Variables**: `Global` < `Environment` < `Collection` < `Local` < `Data` scopes, `{{variable}}` autocomplete, Windows Credential Manager secret storage (`keyring`), and automatic secret redaction in logs, history, and exports.
- **Sandboxed JavaScript Scripting (`boa_engine`)**: Pure-Rust JS engine with strict loop/recursion limits and zero OS, filesystem, or network access. Supports `pm.test`, `pm.expect`, `pm.request`, `pm.response`, `pm.environment`, `pm.globals`, `pm.collectionVariables`, and `console.log`.
- **Collection Test Runner**: Run entire collections, folders, or selected requests with iteration counts, JSON/CSV data files, inter-request delays, live progress, cancellation, SQLite run history, and JSON/Markdown report export.
- **Additional Protocols**: Dedicated WebSocket client (`tokio-tungstenite`), GraphQL client with query formatter, Server-Sent Events (SSE) & HTTP chunked stream inspector.
- **Local Mock API Server (`axum`)**: Self-hosted local HTTP mock servers with dynamic path matching (including `:param`), configurable status codes, headers, delays, route toggles, and live incoming request inspection.
- **API Documentation & Import/Export**: Import Postman Collection v2.1 JSON, OpenAPI 3.x / Swagger JSON & YAML, cURL commands, Environment JSON, and APIForge Project JSON. Export APIForge Projects, Postman Collections, Environments (secrets stripped), OpenAPI 3.0 JSON/YAML, Test Reports, and History (JSON/CSV).
- **Developer Utilities**: JSON formatter/validator, JSON-to-TypeScript converter, JSONPath explorer, JWT decoder, URL encode/decode, Base64 encode/decode, UUID generator, Timestamp converter, HTTP status reference, and cURL importer.
- **Code Snippet Generator**: cURL, JavaScript Fetch, Axios, Python Requests, Java `HttpClient`, PHP cURL, and Go `net/http`.

---

## Project Structure

```
APIForge-Studio/
├── src/
│   ├── app/                    # TopToolbar, LeftSidebar, BottomConsole
│   ├── components/             # KeyValueEditor, VariableInput, ImportExportModals
│   ├── features/
│   │   ├── authentication/     # Basic, Bearer, API Key, Digest, OAuth 2.0 (PKCE & Client Credentials)
│   │   ├── collections/        # Collections, nested folders, request CRUD & reordering
│   │   ├── documentation/      # OpenAPI 3.0 preview & JSON/YAML export
│   │   ├── environments/       # Multi-scope environment & secret variables manager
│   │   ├── graphql/            # Dedicated GraphQL query, variables & formatter tool
│   │   ├── history/            # Searchable/filterable history (secrets scrubbed)
│   │   ├── mock-server/        # Local Axum mock server manager & incoming request log
│   │   ├── request-builder/    # Multi-tab HTTP request editor & code snippet generator
│   │   ├── response-viewer/    # Pretty JSON tree, Raw, Preview, Headers, Cookies, Assertions, Diff
│   │   ├── settings/           # Theme, TLS/timeout defaults, shortcut editor, SQLite backup/restore
│   │   ├── sse/                # Server-Sent Events & HTTP chunked stream client
│   │   ├── test-runner/        # Collection/folder/selected runner with JSON/CSV data & reports
│   │   ├── utilities/          # JSON formatter, JSON-to-TS, JWT, URL/Base64, UUID, Timestamp, JSONPath
│   │   └── websocket/          # Dedicated WebSocket client
│   ├── hooks/                  # Global keyboard shortcut listener
│   ├── services/               # Tauri IPC bridge, importers, exporters, 7-language codegen
│   ├── stores/                 # Zustand workspace state & undo/redo stacks
│   ├── types/                  # TypeScript domain contracts
│   └── utils/                  # Scoped variable interpolation, secret redaction, JSON/TS tools
├── src-tauri/
│   ├── src/                    # Rust commands, reqwest HTTP, WS, SSE, SQLite, keyring, boa_engine, axum
│   ├── migrations/             # 001_initial.sql schema
│   ├── capabilities/           # Least-privilege Tauri 2 permissions
│   └── tests/                  # Rust integration tests against local Axum test server
├── tests/                      # Vitest + React Testing Library test suites
├── examples/                   # Sample Postman, OpenAPI YAML, and CSV test data fixtures
└── DEVELOPMENT_STATUS.md
```

---

## Keyboard Shortcuts (Customizable in Settings)

| Action | Default Shortcut |
| :--- | :--- |
| New Request Tab | `Ctrl+N` |
| Save Request | `Ctrl+S` |
| Send Request | `Ctrl+Enter` |
| New Collection | `Ctrl+Shift+N` |
| Open Import Modal | `Ctrl+O` |
| Focus Search | `Ctrl+F` |
| Open Request History | `Ctrl+H` |
| Undo Request Edit | `Ctrl+Z` |
| Redo Request Edit | `Ctrl+Shift+Z` |
| Close Active Tab | `Ctrl+W` |

---

## Import & Export Formats

| Format | Import | Export | Notes |
| :--- | :---: | :---: | :--- |
| **APIForge Project JSON** | Yes | Yes | Secret variables stripped on export |
| **Postman Collection v2.1 JSON** | Yes | Yes | Preserves nested folders, headers, query params, scripts |
| **OpenAPI 3.x / Swagger JSON & YAML** | Yes | Yes | Generates paths, tags, parameters, and JSON examples |
| **Environment JSON** | Yes | Yes | Secret values stripped before export |
| **cURL Command** | Yes | Yes | Also available in 7-language Code Snippet generator |
| **Test Reports (JSON / Markdown)** | — | Yes | Includes per-iteration assertion pass/fail breakdown |
| **Request History (JSON / CSV)** | — | Yes | Authorization secrets scrubbed |

---

## Architecture Diagram

```
+-------------------------------------------------------------------+
|                   Frontend (React + TypeScript)                   |
|  TopToolbar | LeftSidebar | RequestBuilder | ResponseViewer | ... |
|  Zustand Store  <-->  Tauri IPC Bridge (src/services/tauri.ts)    |
+----------------------------------+--------------------------------+
                                   |
                        Tauri 2 IPC + Events
                                   |
+----------------------------------v--------------------------------+
|                     Native Backend (Rust)                         |
|  commands/     -> IPC handlers                                    |
|  http/         -> Reqwest HTTP, Digest, OAuth2 PKCE, SSE Streams  |
|  websocket/    -> tokio-tungstenite WebSocket client manager      |
|  scripting/    -> boa_engine sandboxed JS runtime (no FS/OS/net)  |
|  mock_server/  -> Axum local mock HTTP server + request log       |
|  storage/      -> rusqlite (bundled SQLite) + versioned migrations|
|  security/     -> keyring (Windows Credential Manager) + redaction|
+-------------------------------------------------------------------+
```

---

## Technology Stack

- **Desktop Shell**: Tauri 2
- **Native Backend**: Rust (`reqwest`, `tokio`, `tokio-tungstenite`, `axum`, `rusqlite` bundled, `keyring`, `boa_engine`, `serde_json`, `serde_yaml`)
- **Frontend UI**: React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Zustand, Lucide React
- **Testing**: Vitest, React Testing Library, `cargo test` (local `axum` test server fixtures)

---

## Windows Development Setup

### Prerequisites
- **Node.js** 20+ (`npm` 10+)
- **Rust** toolchain (`rustc` + `cargo` on `x86_64-pc-windows-msvc`)
- **Microsoft Visual Studio Build Tools** (Desktop development with C++)
- **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 10/11)
- **Windows Smart App Control**: Note that Windows 11 Smart App Control (`VerifiedAndReputablePolicyState = 1`) blocks execution of locally compiled unsigned binaries (including Cargo `build.rs` scripts and unsigned `.exe` outputs) with `os error 4551`. Native Rust compilation and Tauri bundling require an environment where locally built development binaries are permitted to run.

### Install Dependencies

```powershell
cd APIForge-Studio
npm install
```

### Run Development Mode

```powershell
# Frontend dev server only (for UI inspection)
npm run dev

# Full Tauri Windows desktop application
npm run tauri:dev
```

### Build Production Windows Installer (`.msi` / `.exe`)

```powershell
npm run tauri:build
```

Bundle outputs are written under `src-tauri/target/release/bundle/msi/` and `src-tauri/target/release/bundle/nsis/`.

---

## Database Structure

SQLite migrations reside in `src-tauri/migrations/001_initial.sql` and are tracked via `schema_migrations`:
- `workspaces`, `collections`, `folders`, `requests`
- `environments`, `variables` (secret variables store only `__KEYRING_SECRET__` in SQLite; real values live in Windows Credential Manager)
- `history_entries` (indexed by `workspace_id, created_at DESC`; authorization secrets redacted)
- `test_runs`
- `mock_servers`, `mock_routes`
- `documentation_groups`
- `app_state`, `app_settings`

Automatic hot backups are created on startup via `VACUUM INTO` in `<appDataDir>/backups/`, and manual backup/restore is available in **Settings**.

---

## API Request & Script Examples

### Pre-request Script
```javascript
console.log("Preparing request to", pm.variables.get("baseUrl"));
pm.environment.set("requestTimestamp", String(Date.now()));
pm.request.headers.upsert({ key: "X-Trace-Id", value: "trace-" + Date.now() });
```

### Test Assertions Script
```javascript
pm.test("Status code is 200", function () {
  pm.expect(pm.response.code).to.equal(200);
});

pm.test("Response contains users array", function () {
  const data = pm.response.json();
  pm.expect(data).to.have.property("users");
  pm.expect(data.users).to.be.an("array");
});

pm.test("Response time below 500ms", function () {
  pm.expect(pm.response.responseTime).to.be.below(500);
});
```

---

## Testing Instructions

```powershell
# Frontend unit & React Testing Library integration tests
npm test

# TypeScript + Vite production bundle check
npm run build

# Rust unit & local-server integration tests
cd src-tauri
cargo test
```

Fixture files for import and data-driven runner testing are located in `examples/`:
- `examples/sample-postman-collection.json`
- `examples/sample-openapi.yaml`
- `examples/sample-test-data.csv`

---

## Security Information

- **TLS Verification**: Enabled by default (`verifySsl: true`). Disabling TLS verification requires an explicit per-request or settings opt-in and displays a warning indicator.
- **Secret Storage**: Secret variables are stored via the OS `keyring` crate (Windows Credential Manager) and never written in plaintext to SQLite, history snapshots, console logs, or exported JSON files.
- **Sandboxed Scripts**: User scripts execute inside `boa_engine` with strict recursion (`128`), stack (`1024`), and loop iteration (`100000`) caps and zero access to filesystem, OS processes, or raw sockets.
- **OAuth 2.0 PKCE**: Uses S256 code challenge and validates CSRF `state` on a temporary `127.0.0.1` loopback listener.
- **Least-Privilege Tauri Capabilities**: Restricted to window controls and explicit user-approved Open/Save file dialogs (`src-tauri/capabilities/default.json`).

---

## Known Limitations

- On hosts with **Windows 11 Smart App Control** enforced (`VerifiedAndReputablePolicyState = 1`), locally compiled unsigned Rust build scripts (`build_script_build.exe`) and unsigned binaries are blocked by Windows Application Control (`os error 4551`), preventing `cargo test` and `tauri build` from running on that host without turning off Smart App Control or signing via a trusted publisher certificate.
- OAuth 2.0 PKCE relies on the provider redirecting back to `http://127.0.0.1:<port>/callback`.

---

## Roadmap & Contribution

Contributions are welcome via feature branches and pull requests with accompanying Vitest and `cargo test` coverage.

## License

MIT License
