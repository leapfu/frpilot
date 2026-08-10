use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigBackupInfo {
    pub profile_id: String,
    pub file_name: String,
    pub path: String,
    pub size_bytes: u64,
    pub modified_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigRestoreResult {
    pub profile_id: String,
    pub restored_from: String,
    pub config_path: String,
    pub message: String,
}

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

pub fn list_config_backups(
    db: &Database,
    app_data_dir: &Path,
    profile_id: &str,
) -> AppResult<Vec<ConfigBackupInfo>> {
    let _ = profile_service::get_profile(db, profile_id)?;
    let backup_dir = paths::profile_backup_dir(app_data_dir, profile_id);
    if !backup_dir.exists() {
        return Ok(Vec::new());
    }

    let mut backups = fs::read_dir(&backup_dir)
        .map_err(io_error)?
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            let file_name = path.file_name()?.to_str()?.to_string();
            if !(file_name.starts_with("frpc.r") && file_name.ends_with(".toml")) {
                return None;
            }
            let meta = entry.metadata().ok()?;
            if !meta.is_file() {
                return None;
            }
            let modified_at = meta.modified().ok().map(|time| {
                let datetime: chrono::DateTime<chrono::Utc> = time.into();
                datetime.to_rfc3339()
            });
            Some(ConfigBackupInfo {
                profile_id: profile_id.to_string(),
                file_name,
                path: path.to_string_lossy().to_string(),
                size_bytes: meta.len(),
                modified_at,
            })
        })
        .collect::<Vec<_>>();

    backups.sort_by(|left, right| right.file_name.cmp(&left.file_name));
    Ok(backups)
}

pub fn restore_config_backup(
    db: &Database,
    app_data_dir: &Path,
    profile_id: &str,
    file_name: &str,
) -> AppResult<ConfigRestoreResult> {
    let mut profile = profile_service::get_profile(db, profile_id)?;
    let safe_name = Path::new(file_name)
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| AppError::Validation("invalid backup file name".into()))?;
    if safe_name != file_name
        || !(safe_name.starts_with("frpc.r") && safe_name.ends_with(".toml"))
    {
        return Err(AppError::Validation(
            "backup file name must look like frpc.rN.timestamp.toml".into(),
        ));
    }

    let backup_dir = paths::profile_backup_dir(app_data_dir, profile_id);
    let backup_path = backup_dir.join(safe_name);
    if !backup_path.is_file() {
        return Err(AppError::NotFound(format!(
            "config backup not found: {safe_name}"
        )));
    }

    let profile_dir = paths::profile_dir(app_data_dir, profile_id);
    fs::create_dir_all(&profile_dir).map_err(io_error)?;
    fs::create_dir_all(&backup_dir).map_err(io_error)?;

    let final_path = paths::profile_config_path(app_data_dir, profile_id);
    if final_path.exists() {
        let backup_name = format!(
            "frpc.r{}.{}.toml",
            profile.config_revision,
            chrono::Utc::now().format("%Y%m%d%H%M%S")
        );
        fs::copy(&final_path, backup_dir.join(backup_name)).map_err(io_error)?;
    }

    let content = fs::read(&backup_path).map_err(io_error)?;
    let temp_path = profile_dir.join(format!("frpc.restore.{}.toml", Uuid::new_v4()));
    fs::write(&temp_path, &content).map_err(io_error)?;
    fs::rename(&temp_path, &final_path).map_err(io_error)?;

    profile.config_revision += 1;
    profile.updated_at = now_rfc3339();
    profile_repo::update(db.connection(), &profile)?;
    crate::application::runtime_switch_service::prune_config_backups(
        app_data_dir,
        profile_id,
        5,
    );

    Ok(ConfigRestoreResult {
        profile_id: profile_id.to_string(),
        restored_from: safe_name.to_string(),
        config_path: final_path.to_string_lossy().to_string(),
        message: format!("已从备份 {safe_name} 恢复配置"),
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
