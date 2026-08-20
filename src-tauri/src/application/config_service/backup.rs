use std::fs;
use std::path::Path;

use crate::application::profile_service;
use crate::error::{AppError, AppResult};
use crate::i18n::{tf, Locale};
use crate::infrastructure::database::Database;
use crate::infrastructure::paths;
use crate::infrastructure::time::now_rfc3339;

use super::io::{harden_secret_file, io_error, write_secret_file};
use super::types::{ConfigBackupInfo, ConfigDeleteBackupResult, ConfigRestoreResult};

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
    locale: Locale,
) -> AppResult<ConfigRestoreResult> {
    let mut profile = profile_service::get_profile(db, profile_id)?;
    let safe_name = validated_backup_file_name(file_name)?;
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
        let backup_out = backup_dir.join(backup_name);
        fs::copy(&final_path, &backup_out).map_err(io_error)?;
        harden_secret_file(&backup_out)?;
    }

    let content = fs::read(&backup_path).map_err(io_error)?;
    let temp_path = profile_dir.join(format!("frpc.restore.{}.toml", uuid::Uuid::new_v4()));
    write_secret_file(&temp_path, &content)?;
    if let Err(error) = fs::rename(&temp_path, &final_path) {
        let _ = fs::remove_file(&temp_path);
        return Err(io_error(error));
    }
    harden_secret_file(&final_path)?;

    profile.config_revision += 1;
    profile.updated_at = now_rfc3339();
    crate::infrastructure::database::profile_repo::update(db.connection(), &profile)?;
    crate::application::runtime_switch_service::prune_config_backups(app_data_dir, profile_id, 5);

    Ok(ConfigRestoreResult {
        profile_id: profile_id.to_string(),
        restored_from: safe_name.to_string(),
        config_path: final_path.to_string_lossy().to_string(),
        message: tf(locale, "config.restored", &[("name", safe_name)]),
    })
}

pub fn delete_config_backup(
    db: &Database,
    app_data_dir: &Path,
    profile_id: &str,
    file_name: &str,
    locale: Locale,
) -> AppResult<ConfigDeleteBackupResult> {
    let _ = profile_service::get_profile(db, profile_id)?;
    let safe_name = validated_backup_file_name(file_name)?;
    let backup_path = paths::profile_backup_dir(app_data_dir, profile_id).join(safe_name);
    if !backup_path.is_file() {
        return Err(AppError::NotFound(format!(
            "config backup not found: {safe_name}"
        )));
    }
    fs::remove_file(&backup_path).map_err(io_error)?;
    Ok(ConfigDeleteBackupResult {
        profile_id: profile_id.to_string(),
        file_name: safe_name.to_string(),
        message: tf(locale, "config.deleted", &[("name", safe_name)]),
    })
}

fn validated_backup_file_name(file_name: &str) -> AppResult<&str> {
    let safe_name = Path::new(file_name)
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| AppError::Validation("invalid backup file name".into()))?;
    if safe_name != file_name || !is_backup_file_name(safe_name) {
        return Err(AppError::Validation(
            "backup file name must look like frpc.rN.timestamp.toml".into(),
        ));
    }
    Ok(safe_name)
}

fn is_backup_file_name(name: &str) -> bool {
    name.starts_with("frpc.r") && name.ends_with(".toml") && !name.contains("..")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_backup_names_outside_backup_dir() {
        assert!(validated_backup_file_name("../frpc.r1.x.toml").is_err());
        assert!(validated_backup_file_name("frpc.r1.20260101000000.toml").is_ok());
        assert!(validated_backup_file_name("notes.txt").is_err());
    }
}
