use keyring::Entry;

use crate::domain::secret::SecretString;
use crate::error::{AppError, AppResult};
use crate::infrastructure::credentials::CredentialStore;

const SERVICE_NAME: &str = "com.frpc.desktop";

pub struct SystemCredentialStore;

impl SystemCredentialStore {
    pub fn new() -> Self {
        Self
    }

    fn entry(id: &str) -> AppResult<Entry> {
        Entry::new(SERVICE_NAME, id).map_err(|error| {
            AppError::Internal(format!("failed to open system credential entry: {error}"))
        })
    }
}

impl Default for SystemCredentialStore {
    fn default() -> Self {
        Self::new()
    }
}

impl CredentialStore for SystemCredentialStore {
    fn set(&self, id: &str, secret: &SecretString) -> AppResult<()> {
        self::SystemCredentialStore::entry(id)?
            .set_password(secret.expose_secret())
            .map_err(|error| AppError::Internal(format!("failed to store credential: {error}")))
    }

    fn get(&self, id: &str) -> AppResult<SecretString> {
        let password = self::SystemCredentialStore::entry(id)?
            .get_password()
            .map_err(|error| match error {
                keyring::Error::NoEntry => {
                    AppError::NotFound(format!("credential not found: {id}"))
                }
                other => AppError::Internal(format!("failed to read credential: {other}")),
            })?;
        Ok(SecretString::new(password))
    }

    fn delete(&self, id: &str) -> AppResult<()> {
        match self::SystemCredentialStore::entry(id)?.delete_credential() {
            Ok(()) => Ok(()),
            Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(AppError::Internal(format!(
                "failed to delete credential: {error}"
            ))),
        }
    }
}
