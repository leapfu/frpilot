#[cfg(test)]
mod memory;
mod system;

#[cfg(test)]
pub use memory::MemoryCredentialStore;
pub use system::SystemCredentialStore;

use crate::domain::secret::SecretString;
use crate::error::AppResult;

pub trait CredentialStore: Send + Sync {
    fn set(&self, id: &str, secret: &SecretString) -> AppResult<()>;
    fn get(&self, id: &str) -> AppResult<SecretString>;
    fn delete(&self, id: &str) -> AppResult<()>;
}
