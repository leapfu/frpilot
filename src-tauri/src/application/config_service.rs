use std::fs;
use std::path::Path;

use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::application::{profile_service, runtime_service};
use crate::domain::views::{ConfigPreview, ConfigVerifyResult};
use crate::error::{AppError, AppResult};
use crate::frpc::{config_generator, config_validator};
use crate::infrastructure::credentials::CredentialStore;
use crate::infrastructure::database::{profile_repo, proxy_repo, Database};
use crate::infrastructure::paths;
use crate::infrastructure::time::now_rfc3339;

pub fn preview_config(
    db: &Database,
    credentials: &dyn CredentialStore,
    profile_id: &str,
) -> AppResult<ConfigPreview> {
    let profile = profile_service::get_profile(db, profile_id)?;
    let proxies = proxy_repo::list_by_profile(db.connection(), profile_id)?;
    let token = load_token(db, credentials, profile.credential_id.as_deref())?;
    let content = config_generator::generate(&profile, &proxies, token.as_ref(), true)?;

    Ok(ConfigPreview {
        profile_id: profile_id.to_string(),
        content,
        redacted: true,
        proxy_count: proxies.iter().filter(|proxy| proxy.enabled).count(),
    })
}

pub fn verify_and_save_config(
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &Path,
    profile_id: &str,
) -> AppResult<ConfigVerifyResult> {
    let mut profile = profile_service::get_profile(db, profile_id)?;
    let proxies = proxy_repo::list_by_profile(db.connection(), profile_id)?;
    let runtime = runtime_service::resolve_runtime_for_profile(
        db,
        &profile.runtime_policy,
        &profile.runtime_id,
    )?;
    let token = load_token(db, credentials, profile.credential_id.as_deref())?.ok_or_else(|| {
        AppError::Validation("profile token is required before verifying config".into())
    })?;

    let content = config_generator::generate(&profile, &proxies, Some(&token), false)?;
    let profile_dir = paths::profile_dir(app_data_dir, profile_id);
    let backup_dir = paths::profile_backup_dir(app_data_dir, profile_id);
    fs::create_dir_all(&profile_dir).map_err(io_error)?;
    fs::create_dir_all(&backup_dir).map_err(io_error)?;

    let temp_path = profile_dir.join(format!("frpc.verify.{}.toml", Uuid::new_v4()));
    fs::write(&temp_path, &content).map_err(io_error)?;

    let verify = config_validator::verify_config(Path::new(&runtime.managed_path), &temp_path);
    let verify = match verify {
        Ok(result) => result,
        Err(error) => {
            let _ = fs::remove_file(&temp_path);
            return Err(error);
        }
    };

    if !verify.valid {
        let _ = fs::remove_file(&temp_path);
        return Ok(ConfigVerifyResult {
            valid: false,
            profile_id: profile_id.to_string(),
            runtime_id: runtime.id,
            runtime_version: runtime.version,
            config_path: None,
            config_revision: None,
            sha256: None,
            message: verify.message,
            raw_output: verify.raw_output,
        });
    }

    let final_path = paths::profile_config_path(app_data_dir, profile_id);
    if final_path.exists() {
        let backup_name = format!(
            "frpc.r{}.{}.toml",
            profile.config_revision,
            chrono::Utc::now().format("%Y%m%d%H%M%S")
        );
        fs::copy(&final_path, backup_dir.join(backup_name)).map_err(io_error)?;
    }

    fs::rename(&temp_path, &final_path).map_err(io_error)?;
    let sha256 = hex::encode(Sha256::digest(content.as_bytes()));
    profile.config_revision += 1;
    profile.runtime_id = Some(runtime.id.clone());
    profile.updated_at = now_rfc3339();
    profile_repo::update(db.connection(), &profile)?;
    crate::application::runtime_switch_service::prune_config_backups(
        app_data_dir,
        profile_id,
        5,
    );

    Ok(ConfigVerifyResult {
        valid: true,
        profile_id: profile_id.to_string(),
        runtime_id: runtime.id,
        runtime_version: runtime.version,
        config_path: Some(final_path.to_string_lossy().to_string()),
        config_revision: Some(profile.config_revision),
        sha256: Some(sha256),
        message: verify.message,
        raw_output: verify.raw_output,
    })
}

fn load_token(
    _db: &Database,
    credentials: &dyn CredentialStore,
    credential_id: Option<&str>,
) -> AppResult<Option<crate::domain::secret::SecretString>> {
    match credential_id {
        Some(id) => Ok(Some(credentials.get(id)?)),
        None => Ok(None),
    }
}

fn io_error(error: std::io::Error) -> AppError {
    AppError::Internal(format!("filesystem error: {error}"))
}
