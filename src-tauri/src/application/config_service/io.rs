use std::fs;
use std::io::Write;
use std::path::Path;

use crate::error::{AppError, AppResult};
use crate::infrastructure::credentials::CredentialStore;
use crate::infrastructure::database::Database;

pub(crate) fn write_secret_file(path: &Path, content: impl AsRef<[u8]>) -> AppResult<()> {
    let mut file = fs::File::create(path).map_err(io_error)?;
    file.write_all(content.as_ref()).map_err(io_error)?;
    file.sync_all().map_err(io_error)?;
    drop(file);
    harden_secret_file(path)
}

pub(crate) fn harden_secret_file(path: &Path) -> AppResult<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut permissions = fs::metadata(path).map_err(io_error)?.permissions();
        permissions.set_mode(0o600);
        fs::set_permissions(path, permissions).map_err(io_error)?;
    }
    let _ = path;
    Ok(())
}

pub(crate) fn load_token(
    _db: &Database,
    credentials: &dyn CredentialStore,
    credential_id: Option<&str>,
) -> AppResult<Option<crate::domain::secret::SecretString>> {
    match credential_id {
        Some(id) => Ok(Some(credentials.get(id)?)),
        None => Ok(None),
    }
}

pub(crate) fn io_error(error: std::io::Error) -> AppError {
    AppError::Internal(format!("filesystem error: {error}"))
}
