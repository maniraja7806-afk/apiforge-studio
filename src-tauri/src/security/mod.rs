use std::collections::HashMap;
use std::sync::{Arc, Mutex};

const SERVICE_NAME: &str = "APIForge-Studio";
pub const SECRET_PLACEHOLDER: &str = "__KEYRING_SECRET__";

/// Abstraction over OS credential storage so tests can run cleanly with an in-memory vault
/// while production builds store secrets in Windows Credential Manager via `keyring`.
pub trait SecretVault: Send + Sync {
    fn set_secret(&self, key: &str, value: &str) -> Result<(), String>;
    fn get_secret(&self, key: &str) -> Result<Option<String>, String>;
    fn delete_secret(&self, key: &str) -> Result<(), String>;
}

pub struct OsKeyringVault;

impl SecretVault for OsKeyringVault {
    fn set_secret(&self, key: &str, value: &str) -> Result<(), String> {
        let entry = keyring::Entry::new(SERVICE_NAME, key).map_err(|e| e.to_string())?;
        entry.set_password(value).map_err(|e| e.to_string())
    }

    fn get_secret(&self, key: &str) -> Result<Option<String>, String> {
        let entry = keyring::Entry::new(SERVICE_NAME, key).map_err(|e| e.to_string())?;
        match entry.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    fn delete_secret(&self, key: &str) -> Result<(), String> {
        let entry = keyring::Entry::new(SERVICE_NAME, key).map_err(|e| e.to_string())?;
        match entry.delete_password() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

#[derive(Default)]
pub struct MemorySecretVault {
    entries: Mutex<HashMap<String, String>>,
}

impl SecretVault for MemorySecretVault {
    fn set_secret(&self, key: &str, value: &str) -> Result<(), String> {
        self.entries
            .lock()
            .map_err(|e| e.to_string())?
            .insert(key.to_string(), value.to_string());
        Ok(())
    }

    fn get_secret(&self, key: &str) -> Result<Option<String>, String> {
        Ok(self
            .entries
            .lock()
            .map_err(|e| e.to_string())?
            .get(key)
            .cloned())
    }

    fn delete_secret(&self, key: &str) -> Result<(), String> {
        self.entries
            .lock()
            .map_err(|e| e.to_string())?
            .remove(key);
        Ok(())
    }
}

pub type SharedVault = Arc<dyn SecretVault>;

pub fn default_vault() -> SharedVault {
    Arc::new(OsKeyringVault)
}

pub fn memory_vault() -> SharedVault {
    Arc::new(MemorySecretVault::default())
}

pub fn variable_secret_key(workspace_id: &str, var_id: &str) -> String {
    format!("var:{}:{}", workspace_id, var_id)
}

/// Redacts known secret values or sensitive header values from logs and history snapshots.
pub fn redact_text(input: &str, secrets: &[String]) -> String {
    let mut output = input.to_string();
    for secret in secrets {
        if secret.len() >= 4 {
            output = output.replace(secret, "••••••••");
        }
    }
    output
}

pub fn is_sensitive_header_name(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "authorization" | "proxy-authorization" | "x-api-key" | "cookie" | "set-cookie"
    )
}
