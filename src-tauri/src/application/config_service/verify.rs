use std::fs;
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::application::{profile_service, runtime_service};
use crate::domain::views::ConfigVerifyResult;
use crate::error::{AppError, AppResult};
use crate::frpc::{config_generator, config_validator};
use crate::infrastructure::credentials::CredentialStore;
use crate::infrastructure::database::{profile_repo, proxy_repo, Database};
use crate::infrastructure::paths;
use crate::infrastructure::time::now_rfc3339;

use super::io::{harden_secret_file, io_error, load_token, write_secret_file};
use super::types::VerifyDraft;

pub fn verify_and_save_config(
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &Path,
    profile_id: &str,
) -> AppResult<ConfigVerifyResult> {
    let draft = prepare_verify_config(db, credentials, app_data_dir, profile_id)?;
    let verify = match config_validator::verify_config(&draft.runtime_path, &draft.temp_path) {
        Ok(result) => result,
        Err(error) => {
            let _ = fs::remove_file(&draft.temp_path);
            return Err(error);
        }
    };
    finish_verify_config(db, app_data_dir, draft, verify)
}

pub fn prepare_verify_config(
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &Path,
    profile_id: &str,
) -> AppResult<VerifyDraft> {
    let profile = profile_service::get_profile(db, profile_id)?;
    let proxies = proxy_repo::list_by_profile(db.connection(), profile_id)?;
    let runtime = runtime_service::resolve_runtime_for_profile(
        db,
        &profile.runtime_policy,
        &profile.runtime_id,
    )?;
    let token =
        load_token(db, credentials, profile.credential_id.as_deref())?.ok_or_else(|| {
            AppError::Validation("profile token is required before verifying config".into())
        })?;

    let content = config_generator::generate(&profile, &proxies, Some(&token), false)?;
    let profile_dir = paths::profile_dir(app_data_dir, profile_id);
    let backup_dir = paths::profile_backup_dir(app_data_dir, profile_id);
    fs::create_dir_all(&profile_dir).map_err(io_error)?;
    fs::create_dir_all(&backup_dir).map_err(io_error)?;

    let temp_path = profile_dir.join(format!("frpc.verify.{}.toml", Uuid::new_v4()));
    write_secret_file(&temp_path, &content)?;

    Ok(VerifyDraft {
        profile_id: profile_id.to_string(),
        profile,
        runtime_id: runtime.id,
        runtime_version: runtime.version,
        runtime_path: PathBuf::from(runtime.managed_path),
        temp_path,
        content,
    })
}

pub fn finish_verify_config(
    db: &Database,
    app_data_dir: &Path,
    mut draft: VerifyDraft,
    verify: config_validator::VerifyOutput,
) -> AppResult<ConfigVerifyResult> {
    if !verify.valid {
        let _ = fs::remove_file(&draft.temp_path);
        draft.temp_path = PathBuf::new();
        return Ok(ConfigVerifyResult {
            valid: false,
            profile_id: draft.profile_id.clone(),
            runtime_id: draft.runtime_id.clone(),
            runtime_version: draft.runtime_version.clone(),
            config_path: None,
            config_revision: None,
            sha256: None,
            message: verify.message,
            raw_output: verify.raw_output,
            backup_created: false,
        });
    }

    let final_path = paths::profile_config_path(app_data_dir, &draft.profile_id);
    let backup_dir = paths::profile_backup_dir(app_data_dir, &draft.profile_id);
    let mut backup_created = false;
    if final_path.exists() {
        let existing = fs::read(&final_path).map_err(io_error)?;
        if existing == draft.content.as_bytes() {
            let _ = fs::remove_file(&draft.temp_path);
            draft.temp_path = PathBuf::new();
            let sha256 = hex::encode(Sha256::digest(draft.content.as_bytes()));
            return Ok(ConfigVerifyResult {
                valid: true,
                profile_id: draft.profile_id.clone(),
                runtime_id: draft.runtime_id.clone(),
                runtime_version: draft.runtime_version.clone(),
                config_path: Some(final_path.to_string_lossy().to_string()),
                config_revision: Some(draft.profile.config_revision),
                sha256: Some(sha256),
                message: "configuration is valid and unchanged".into(),
                raw_output: verify.raw_output,
                backup_created: false,
            });
        }
        let backup_name = format!(
            "frpc.r{}.{}.toml",
            draft.profile.config_revision,
            chrono::Utc::now().format("%Y%m%d%H%M%S")
        );
        let backup_path = backup_dir.join(backup_name);
        fs::copy(&final_path, &backup_path).map_err(io_error)?;
        harden_secret_file(&backup_path)?;
        backup_created = true;
    }

    fs::rename(&draft.temp_path, &final_path).map_err(io_error)?;
    draft.temp_path = PathBuf::new();
    harden_secret_file(&final_path)?;
    let sha256 = hex::encode(Sha256::digest(draft.content.as_bytes()));
    draft.profile.config_revision += 1;
    draft.profile.runtime_id = Some(draft.runtime_id.clone());
    draft.profile.updated_at = now_rfc3339();
    profile_repo::update(db.connection(), &draft.profile)?;
    crate::application::runtime_switch_service::prune_config_backups(
        app_data_dir,
        &draft.profile_id,
        5,
    );

    Ok(ConfigVerifyResult {
        valid: true,
        profile_id: draft.profile_id.clone(),
        runtime_id: draft.runtime_id.clone(),
        runtime_version: draft.runtime_version.clone(),
        config_path: Some(final_path.to_string_lossy().to_string()),
        config_revision: Some(draft.profile.config_revision),
        sha256: Some(sha256),
        message: verify.message,
        raw_output: verify.raw_output,
        backup_created,
    })
}

impl Drop for VerifyDraft {
    fn drop(&mut self) {
        if self.temp_path.exists() {
            let _ = fs::remove_file(&self.temp_path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::config_service::backup::{delete_config_backup, list_config_backups};
    use crate::domain::profile::{CreateProfileRequest, RuntimePolicy, ServerProfile};
    use crate::frpc::config_validator::VerifyOutput;
    use crate::i18n::Locale;
    use crate::infrastructure::credentials::MemoryCredentialStore;
    use crate::infrastructure::paths;
    use tempfile::tempdir;

    fn create_test_profile(db: &Database, credentials: &MemoryCredentialStore) -> ServerProfile {
        profile_service::create_profile(
            db,
            credentials,
            CreateProfileRequest {
                name: "Test".into(),
                server_addr: "127.0.0.1".into(),
                server_port: 7000,
                token: Some("secret".into()),
                runtime_policy: RuntimePolicy::Recommended,
                runtime_id: None,
                auto_start: false,
                start_delay_seconds: 0,
                connect_timeout_seconds: 10,
                reconnect_enabled: true,
                note: None,
            },
        )
        .unwrap()
    }

    fn draft_for(profile: &ServerProfile, app_data_dir: &Path, content: &str) -> VerifyDraft {
        let profile_dir = paths::profile_dir(app_data_dir, &profile.id);
        fs::create_dir_all(&profile_dir).unwrap();
        fs::create_dir_all(paths::profile_backup_dir(app_data_dir, &profile.id)).unwrap();
        let temp_path = profile_dir.join("frpc.verify.test.toml");
        fs::write(&temp_path, content).unwrap();
        VerifyDraft {
            profile_id: profile.id.clone(),
            profile: profile.clone(),
            runtime_id: "rt-1".into(),
            runtime_version: "0.70.1".into(),
            runtime_path: PathBuf::from("/tmp/frpc"),
            temp_path,
            content: content.to_string(),
        }
    }

    fn valid_verify() -> VerifyOutput {
        VerifyOutput {
            valid: true,
            message: "ok".into(),
            raw_output: String::new(),
        }
    }

    #[test]
    fn unchanged_config_does_not_create_backup_or_bump_revision() {
        let db = Database::open_in_memory().unwrap();
        let credentials = MemoryCredentialStore::new();
        let profile = create_test_profile(&db, &credentials);
        let root = tempdir().unwrap();
        let content = "serverAddr = \"127.0.0.1\"\n";
        let config_path = paths::profile_config_path(root.path(), &profile.id);
        fs::create_dir_all(config_path.parent().unwrap()).unwrap();
        fs::write(&config_path, content).unwrap();

        let result = finish_verify_config(
            &db,
            root.path(),
            draft_for(&profile, root.path(), content),
            valid_verify(),
        )
        .unwrap();

        assert!(result.valid);
        assert!(!result.backup_created);
        assert_eq!(result.config_revision, Some(0));
        let backups = list_config_backups(&db, root.path(), &profile.id).unwrap();
        assert!(backups.is_empty());
    }

    #[test]
    fn changed_config_creates_backup_and_delete_removes_it() {
        let db = Database::open_in_memory().unwrap();
        let credentials = MemoryCredentialStore::new();
        let profile = create_test_profile(&db, &credentials);
        let root = tempdir().unwrap();
        let config_path = paths::profile_config_path(root.path(), &profile.id);
        fs::create_dir_all(config_path.parent().unwrap()).unwrap();
        fs::write(&config_path, "old = 1\n").unwrap();

        let result = finish_verify_config(
            &db,
            root.path(),
            draft_for(&profile, root.path(), "new = 2\n"),
            valid_verify(),
        )
        .unwrap();

        assert!(result.backup_created);
        assert_eq!(result.config_revision, Some(1));
        let backups = list_config_backups(&db, root.path(), &profile.id).unwrap();
        assert_eq!(backups.len(), 1);

        let deleted = delete_config_backup(
            &db,
            root.path(),
            &profile.id,
            &backups[0].file_name,
            Locale::ZhCn,
        )
        .unwrap();
        assert!(deleted.message.contains("已删除"));
        assert!(list_config_backups(&db, root.path(), &profile.id)
            .unwrap()
            .is_empty());
    }
}
