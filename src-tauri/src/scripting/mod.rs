use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use boa_engine::vm::RuntimeLimits;
use boa_engine::{Context, Source};
use serde::{Deserialize, Serialize};

use crate::models::{HttpExecutionRequest, HttpExecutionResponse};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestAssertionResult {
    pub name: String,
    pub passed: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptLogEntry {
    pub level: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptExecutionResult {
    pub ok: bool,
    pub error: Option<String>,
    pub logs: Vec<ScriptLogEntry>,
    pub assertions: Vec<TestAssertionResult>,
    pub updated_env_vars: HashMap<String, Option<String>>,
    pub updated_global_vars: HashMap<String, Option<String>>,
    pub updated_collection_vars: HashMap<String, Option<String>>,
    pub updated_local_vars: HashMap<String, Option<String>>,
    pub modified_request: Option<ScriptRequestPatch>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ScriptRequestPatch {
    pub url: Option<String>,
    pub method: Option<String>,
    pub add_headers: HashMap<String, String>,
    pub remove_headers: Vec<String>,
    pub body_raw: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptInput {
    pub script: String,
    pub phase: String, // "pre_request" | "test"
    pub env_vars: HashMap<String, String>,
    pub global_vars: HashMap<String, String>,
    pub collection_vars: HashMap<String, String>,
    pub local_vars: HashMap<String, String>,
    pub request: HttpExecutionRequest,
    pub response: Option<HttpExecutionResponse>,
}

/// Executes user JS in an isolated `boa_engine` sandbox with strict recursion/loop limits
/// and zero OS, filesystem, or network access.
pub fn execute_sandboxed_script(input: ScriptInput) -> ScriptExecutionResult {
    if input.script.trim().is_empty() {
        return ScriptExecutionResult {
            ok: true,
            error: None,
            logs: vec![],
            assertions: vec![],
            updated_env_vars: HashMap::new(),
            updated_global_vars: HashMap::new(),
            updated_collection_vars: HashMap::new(),
            updated_local_vars: HashMap::new(),
            modified_request: None,
        };
    }

    let mut context = Context::default();
    let mut limits = RuntimeLimits::default();
    limits.set_loop_iteration_limit(100_000);
    limits.set_recursion_limit(128);
    limits.set_stack_size_limit(1024);
    context.set_runtime_limits(limits);

    let state_json = serde_json::json!({
        "phase": input.phase,
        "env": input.env_vars,
        "globals": input.global_vars,
        "collection": input.collection_vars,
        "local": input.local_vars,
        "request": {
            "url": input.request.url,
            "method": input.request.method,
            "headers": input.request.headers.iter().filter(|h| h.enabled).map(|h| (h.key.clone(), h.value.clone())).collect::<HashMap<String, String>>(),
            "body": input.request.body.raw,
        },
        "response": input.response.as_ref().map(|r| serde_json::json!({
            "code": r.status,
            "status": r.status_text,
            "responseTime": r.timing.total_ms,
            "size": r.size_bytes,
            "body": r.body_text,
            "headers": r.headers.iter().map(|h| (h.key.clone(), h.value.clone())).collect::<HashMap<String, String>>(),
        })),
    });

    let bootstrap = format!(
        r#"
        const __state = {state_json};
        const __logs = [];
        const __assertions = [];
        const __envUpdates = {{}};
        const __globalUpdates = {{}};
        const __collectionUpdates = {{}};
        const __localUpdates = {{}};
        const __reqPatch = {{ addHeaders: {{}}, removeHeaders: [] }};

        function __formatArg(a) {{
          if (a === undefined) return 'undefined';
          if (a === null) return 'null';
          if (typeof a === 'object') {{
            try {{ return JSON.stringify(a); }} catch (_) {{ return String(a); }}
          }}
          return String(a);
        }}

        const console = {{
          log: (...args) => __logs.push({{ level: 'info', message: args.map(__formatArg).join(' ') }}),
          info: (...args) => __logs.push({{ level: 'info', message: args.map(__formatArg).join(' ') }}),
          warn: (...args) => __logs.push({{ level: 'warn', message: args.map(__formatArg).join(' ') }}),
          error: (...args) => __logs.push({{ level: 'error', message: args.map(__formatArg).join(' ') }}),
        }};

        function __deepEqual(a, b) {{
          if (a === b) return true;
          try {{ return JSON.stringify(a) === JSON.stringify(b); }} catch (_) {{ return false; }}
        }}

        function __buildExpect(actual, negated) {{
          const check = (cond, msg) => {{
            const passed = negated ? !cond : cond;
            if (!passed) throw new Error(negated ? 'Expected NOT: ' + msg : msg);
          }};
          const api = {{
            equal: (expected) => check(actual === expected, 'Expected ' + JSON.stringify(actual) + ' to equal ' + JSON.stringify(expected)),
            eql: (expected) => check(__deepEqual(actual, expected), 'Expected ' + JSON.stringify(actual) + ' to deep equal ' + JSON.stringify(expected)),
            below: (n) => check(Number(actual) < Number(n), 'Expected ' + actual + ' to be below ' + n),
            above: (n) => check(Number(actual) > Number(n), 'Expected ' + actual + ' to be above ' + n),
            include: (sub) => {{
              if (typeof actual === 'string') return check(actual.includes(String(sub)), 'Expected string to include ' + sub);
              if (Array.isArray(actual)) return check(actual.includes(sub), 'Expected array to include ' + JSON.stringify(sub));
              if (actual && typeof actual === 'object') return check(Object.prototype.hasOwnProperty.call(actual, sub), 'Expected object to include key ' + sub);
              check(false, 'Value does not support include()');
            }},
            property: (prop, val) => {{
              const has = actual !== null && typeof actual === 'object' && Object.prototype.hasOwnProperty.call(actual, prop);
              check(has, 'Expected object to have property "' + prop + '"');
              if (arguments.length > 1 && has) {{
                check(__deepEqual(actual[prop], val), 'Expected property "' + prop + '" to equal ' + JSON.stringify(val));
              }}
            }},
            match: (re) => check(new RegExp(re).test(String(actual)), 'Expected ' + actual + ' to match ' + re),
            a: (typeName) => {{
              const t = String(typeName).toLowerCase();
              const actualType = Array.isArray(actual) ? 'array' : actual === null ? 'null' : typeof actual;
              check(actualType === t, 'Expected type ' + t + ' but got ' + actualType);
            }},
            an: (typeName) => api.a(typeName),
          }};
          Object.defineProperty(api, 'ok', {{
            get: () => check(Boolean(actual), 'Expected truthy value but got ' + JSON.stringify(actual))
          }});
          Object.defineProperty(api, 'true', {{
            get: () => check(actual === true, 'Expected true but got ' + JSON.stringify(actual))
          }});
          Object.defineProperty(api, 'false', {{
            get: () => check(actual === false, 'Expected false but got ' + JSON.stringify(actual))
          }});
          Object.defineProperty(api, 'null', {{
            get: () => check(actual === null, 'Expected null but got ' + JSON.stringify(actual))
          }});
          Object.defineProperty(api, 'undefined', {{
            get: () => check(actual === undefined, 'Expected undefined but got ' + JSON.stringify(actual))
          }});
          api.to = api;
          api.be = api;
          api.have = api;
          Object.defineProperty(api, 'not', {{
            get: () => __buildExpect(actual, !negated)
          }});
          return api;
        }}

        const __respHeadersLower = {{}};
        if (__state.response && __state.response.headers) {{
          for (const k of Object.keys(__state.response.headers)) {{
            __respHeadersLower[k.toLowerCase()] = __state.response.headers[k];
          }}
        }}

        const pm = {{
          environment: {{
            get: (k) => __state.env[k],
            set: (k, v) => {{ const s = String(v); __state.env[k] = s; __envUpdates[k] = s; }},
            unset: (k) => {{ delete __state.env[k]; __envUpdates[k] = null; }},
          }},
          globals: {{
            get: (k) => __state.globals[k],
            set: (k, v) => {{ const s = String(v); __state.globals[k] = s; __globalUpdates[k] = s; }},
            unset: (k) => {{ delete __state.globals[k]; __globalUpdates[k] = null; }},
          }},
          collectionVariables: {{
            get: (k) => __state.collection[k],
            set: (k, v) => {{ const s = String(v); __state.collection[k] = s; __collectionUpdates[k] = s; }},
            unset: (k) => {{ delete __state.collection[k]; __collectionUpdates[k] = null; }},
          }},
          variables: {{
            get: (k) => {{
              if (k in __state.local) return __state.local[k];
              if (k in __state.collection) return __state.collection[k];
              if (k in __state.env) return __state.env[k];
              return __state.globals[k];
            }},
            set: (k, v) => {{ const s = String(v); __state.local[k] = s; __localUpdates[k] = s; }},
          }},
          request: {{
            get url() {{ return __state.request.url; }},
            set url(u) {{ __state.request.url = String(u); __reqPatch.url = String(u); }},
            get method() {{ return __state.request.method; }},
            set method(m) {{ __state.request.method = String(m); __reqPatch.method = String(m); }},
            headers: {{
              get: (k) => __state.request.headers[k],
              upsert: (h) => {{
                if (h && h.key) {{
                  __state.request.headers[h.key] = String(h.value ?? '');
                  __reqPatch.addHeaders[h.key] = String(h.value ?? '');
                }}
              }},
              add: (h) => pm.request.headers.upsert(h),
              remove: (k) => {{ delete __state.request.headers[k]; __reqPatch.removeHeaders.push(String(k)); }},
            }},
            setBody: (raw) => {{ __state.request.body = String(raw); __reqPatch.bodyRaw = String(raw); }},
          }},
          response: __state.response ? {{
            code: __state.response.code,
            status: __state.response.status,
            responseTime: __state.response.responseTime,
            size: __state.response.size,
            text: () => __state.response.body,
            json: () => JSON.parse(__state.response.body),
            headers: {{
              get: (name) => __respHeadersLower[String(name).toLowerCase()],
              has: (name) => String(name).toLowerCase() in __respHeadersLower,
            }},
            to: {{
              have: {{
                status: (expected) => {{
                  if (__state.response.code !== expected) {{
                    throw new Error('Expected status ' + expected + ' but got ' + __state.response.code);
                  }}
                }},
                header: (name) => {{
                  if (!(String(name).toLowerCase() in __respHeadersLower)) {{
                    throw new Error('Expected header "' + name + '" to exist');
                  }}
                }},
              }},
            }},
          }} : null,
          test: (name, fn) => {{
            try {{
              fn();
              __assertions.push({{ name: String(name), passed: true, error: null }});
            }} catch (err) {{
              __assertions.push({{ name: String(name), passed: false, error: err && err.message ? err.message : String(err) }});
            }}
          }},
          expect: (val) => __buildExpect(val, false),
        }};
        const forge = pm;
        "#,
        state_json = state_json
    );

    if let Err(e) = context.eval(Source::from_bytes(bootstrap.as_bytes())) {
        return ScriptExecutionResult {
            ok: false,
            error: Some(format!("Sandbox bootstrap error: {}", e)),
            logs: vec![],
            assertions: vec![],
            updated_env_vars: HashMap::new(),
            updated_global_vars: HashMap::new(),
            updated_collection_vars: HashMap::new(),
            updated_local_vars: HashMap::new(),
            modified_request: None,
        };
    }

    let user_result = context.eval(Source::from_bytes(input.script.as_bytes()));
    let exec_error = user_result.err().map(|e| e.to_string());

    let extract_js = r#"
      JSON.stringify({
        logs: __logs,
        assertions: __assertions,
        updatedEnvVars: __envUpdates,
        updatedGlobalVars: __globalUpdates,
        updatedCollectionVars: __collectionUpdates,
        updatedLocalVars: __localUpdates,
        modifiedRequest: (__reqPatch.url !== undefined || __reqPatch.method !== undefined || __reqPatch.bodyRaw !== undefined || Object.keys(__reqPatch.addHeaders).length > 0 || __reqPatch.removeHeaders.length > 0) ? __reqPatch : null
      })
    "#;

    let extracted = context
        .eval(Source::from_bytes(extract_js.as_bytes()))
        .ok()
        .and_then(|v| v.to_string(&mut context).ok())
        .map(|js_str| js_str.to_std_string_escaped());

    if let Some(json_str) = extracted {
        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&json_str) {
            let logs = serde_json::from_value(parsed["logs"].clone()).unwrap_or_default();
            let assertions =
                serde_json::from_value(parsed["assertions"].clone()).unwrap_or_default();
            let updated_env_vars =
                serde_json::from_value(parsed["updatedEnvVars"].clone()).unwrap_or_default();
            let updated_global_vars =
                serde_json::from_value(parsed["updatedGlobalVars"].clone()).unwrap_or_default();
            let updated_collection_vars =
                serde_json::from_value(parsed["updatedCollectionVars"].clone()).unwrap_or_default();
            let updated_local_vars =
                serde_json::from_value(parsed["updatedLocalVars"].clone()).unwrap_or_default();
            let modified_request =
                serde_json::from_value(parsed["modifiedRequest"].clone()).unwrap_or(None);

            return ScriptExecutionResult {
                ok: exec_error.is_none(),
                error: exec_error,
                logs,
                assertions,
                updated_env_vars,
                updated_global_vars,
                updated_collection_vars,
                updated_local_vars,
                modified_request,
            };
        }
    }

    ScriptExecutionResult {
        ok: false,
        error: exec_error.or_else(|| Some("Failed to serialize script results".to_string())),
        logs: vec![],
        assertions: vec![],
        updated_env_vars: HashMap::new(),
        updated_global_vars: HashMap::new(),
        updated_collection_vars: HashMap::new(),
        updated_local_vars: HashMap::new(),
        modified_request: None,
    }
}
