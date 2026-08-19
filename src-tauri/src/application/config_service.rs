use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::application::{profile_service, proxy_service, runtime_service};
use crate::domain::profile::{CreateProfileRequest, RuntimePolicy, ServerProfile};
use crate::domain::proxy::CreateProxyRequest;
use crate::domain::views::{ConfigPreview, ConfigVerifyResult};
use crate::error::{AppError, AppResult};
use crate::frpc::{config_generator, config_import, config_validator};
use crate::i18n::{tf, Locale};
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigDeleteBackupResult {
    pub profile_id: String,
    pub file_name: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportTomlRequest {
    pub content: String,
    pub name: Option<String>,
    #[serde(default = "default_true")]
    pub apply_token: bool,
    #[serde(default = "default_import_runtime_policy")]
    pub runtime_policy: RuntimePolicy,
    #[serde(default)]
    pub runtime_id: Option<String>,
}

fn default_import_runtime_policy() -> RuntimePolicy {
    RuntimePolicy::Recommended
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportProxyPreview {
    pub name: String,
    #[serde(rename = "type")]
    pub proxy_type: String,
    pub local_ip: String,
    pub local_port: u16,
    pub remote_port: Option<u16>,
    pub custom_domains: Option<Vec<String>>,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportTomlPreview {
    pub server_addr: String,
    pub server_port: u16,
    pub token_present: bool,
    pub proxies: Vec<ImportProxyPreview>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportTomlResult {
    pub profile: ServerProfile,
    pub proxy_count: usize,
    pub warnings: Vec<String>,
    pub token_applied: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportConfigResult {
    pub profile_id: String,
    pub file_name: String,
    pub content: String,
    pub redacted: bool,
    pub proxy_count: usize,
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

pub fn export_redacted_config(
    db: &Database,
    credentials: &dyn CredentialStore,
    profile_id: &str,
) -> AppResult<ExportConfigResult> {
    let preview = preview_config(db, credentials, profile_id)?;
    let profile = profile_service::get_profile(db, profile_id)?;
    let safe_name = profile
        .name
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
                ch
            } else {
                '_'
            }
        })
        .collect::<String>();
    let file_name = format!(
        "frpc-{}-redacted.toml",
        if safe_name.is_empty() {
            "profile"
        } else {
            &safe_name
        }
    );
    Ok(ExportConfigResult {
        profile_id: preview.profile_id,
        file_name,
        content: preview.content,
        redacted: true,
        proxy_count: preview.proxy_count,
    })
}

pub fn preview_import_toml(content: &str) -> AppResult<ImportTomlPreview> {
    let parsed = config_import::parse_toml(content)?;
    Ok(ImportTomlPreview {
        server_addr: parsed.server_addr,
        server_port: parsed.server_port,
        token_present: parsed.token.is_some(),
        proxies: parsed
            .proxies
            .into_iter()
            .map(|proxy| ImportProxyPreview {
                name: proxy.name,
                proxy_type: proxy.proxy_type.as_str().into(),
                local_ip: proxy.local_ip,
                local_port: proxy.local_port,
                remote_port: proxy.remote_port,
                custom_domains: proxy.custom_domains,
                enabled: proxy.enabled,
            })
            .collect(),
        warnings: parsed.warnings,
    })
}

pub fn import_profile_toml(
    db: &Database,
    credentials: &dyn CredentialStore,
    request: ImportTomlRequest,
) -> AppResult<ImportTomlResult> {
    let parsed = config_import::parse_toml(&request.content)?;
    let name = request
        .name
        .as_ref()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| format!("Imported {}", parsed.server_addr));

    let token = if request.apply_token {
        parsed.token.clone()
    } else {
        None
    };
    let token_applied = token.is_some();

    runtime_service::resolve_runtime_for_profile(db, &request.runtime_policy, &request.runtime_id)?;

    let profile = profile_service::create_profile(
        db,
        credentials,
        CreateProfileRequest {
            name,
            server_addr: parsed.server_addr,
            server_port: parsed.server_port,
            token,
            runtime_policy: request.runtime_policy,
            runtime_id: request.runtime_id,
            auto_start: false,
            start_delay_seconds: 0,
            connect_timeout_seconds: 10,
            reconnect_enabled: true,
            note: Some("imported from TOML".into()),
        },
    )?;

    let mut proxy_count = 0usize;
    let mut warnings = parsed.warnings;
    for proxy in parsed.proxies {
        match proxy_service::create_proxy(
            db,
            CreateProxyRequest {
                profile_id: profile.id.clone(),
                name: proxy.name.clone(),
                proxy_type: proxy.proxy_type,
                local_ip: proxy.local_ip,
                local_port: proxy.local_port,
                remote_port: proxy.remote_port,
                custom_domains: proxy.custom_domains,
                subdomain: proxy.subdomain,
                locations: proxy.locations,
                secret_key: proxy.secret_key,
                role: proxy.role,
                server_name: proxy.server_name,
                enabled: proxy.enabled,
            },
        ) {
            Ok(_) => proxy_count += 1,
            Err(error) => warnings.push(format!("proxy '{}': {error}", proxy.name)),
        }
    }

    if !token_applied {
        warnings.push("token was not applied; set it manually before connecting".into());
    }

    Ok(ImportTomlResult {
        profile,
        proxy_count,
        warnings,
        token_applied,
    })
}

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

#[derive(Debug)]
pub struct VerifyDraft {
    pub profile_id: String,
    pub profile: ServerProfile,
    pub runtime_id: String,
    pub runtime_version: String,
    pub runtime_path: PathBuf,
    pub temp_path: PathBuf,
    pub content: String,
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
    let temp_path = profile_dir.join(format!("frpc.restore.{}.toml", Uuid::new_v4()));
    write_secret_file(&temp_path, &content)?;
    if let Err(error) = fs::rename(&temp_path, &final_path) {
        let _ = fs::remove_file(&temp_path);
        return Err(io_error(error));
    }
    harden_secret_file(&final_path)?;

    profile.config_revision += 1;
    profile.updated_at = now_rfc3339();
    profile_repo::update(db.connection(), &profile)?;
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

impl Drop for VerifyDraft {
    fn drop(&mut self) {
        if self.temp_path.exists() {
            let _ = fs::remove_file(&self.temp_path);
        }
    }
}

fn write_secret_file(path: &Path, content: impl AsRef<[u8]>) -> AppResult<()> {
    let mut file = fs::File::create(path).map_err(io_error)?;
    file.write_all(content.as_ref()).map_err(io_error)?;
    file.sync_all().map_err(io_error)?;
    drop(file);
    harden_secret_file(path)
}

fn harden_secret_file(path: &Path) -> AppResult<()> {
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::profile::{CreateProfileRequest, RuntimePolicy};
    use crate::frpc::config_validator::VerifyOutput;
    use crate::infrastructure::credentials::MemoryCredentialStore;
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
    fn rejects_backup_names_outside_backup_dir() {
        assert!(validated_backup_file_name("../frpc.r1.x.toml").is_err());
        assert!(validated_backup_file_name("frpc.r1.20260101000000.toml").is_ok());
        assert!(validated_backup_file_name("notes.txt").is_err());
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
