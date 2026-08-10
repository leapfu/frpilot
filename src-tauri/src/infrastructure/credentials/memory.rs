use std::collections::HashMap;
use std::sync::Mutex;

use crate::domain::secret::SecretString;
use crate::error::{AppError, AppResult};
use crate::infrastructure::credentials::CredentialStore;

#[derive(Default)]
pub struct MemoryCredentialStore {
    secrets: Mutex<HashMap<String, String>>,
}

impl MemoryCredentialStore {
    pub fn new() -> Self {
        Self::default()
    }
}

impl CredentialStore for MemoryCredentialStore {
    fn set(&self, id: &str, secret: &SecretString) -> AppResult<()> {
        let mut guard = self
            .secrets
            .lock()
            .map_err(|_| AppError::Internal("credential store lock is poisoned".into()))?;
        guard.insert(id.to_string(), secret.expose_secret().to_string());
        Ok(())
    }

    fn get(&self, id: &str) -> AppResult<SecretString> {
        let guard = self
            .secrets
            .lock()
            .map_err(|_| AppError::Internal("credential store lock is poisoned".into()))?;
        guard
            .get(id)
            .map(|value| SecretString::new(value.clone()))
            .ok_or_else(|| AppError::NotFound(format!("credential not found: {id}")))
    }

    fn delete(&self, id: &str) -> AppResult<()> {
        let mut guard = self
            .secrets
            .lock()
            .map_err(|_| AppError::Internal("credential store lock is poisoned".into()))?;
        guard.remove(id);
        Ok(())
    }
}
