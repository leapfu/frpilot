use std::fs;
use std::path::Path;

use uuid::Uuid;

use crate::domain::credential::{CredentialKind, CredentialProvider, CredentialReference};
use crate::domain::profile::{
    CreateProfileRequest, RuntimePolicy, ServerProfile, UpdateProfileRequest,
};
use crate::domain::secret::SecretString;
use crate::error::{AppError, AppResult};
use crate::infrastructure::credentials::CredentialStore;
use crate::infrastructure::database::{credential_repo, profile_repo, proxy_repo, Database};
use crate::infrastructure::paths;
use crate::infrastructure::time::now_rfc3339;

pub fn list_profiles(db: &Database) -> AppResult<Vec<ServerProfile>> {
    profile_repo::list_active(db.connection())
}

pub fn get_profile(db: &Database, id: &str) -> AppResult<ServerProfile> {
    profile_repo::get_active(db.connection(), id)?
        .ok_or_else(|| AppError::NotFound(format!("profile not found: {id}")))
}

pub fn create_profile(
    db: &Database,
    credentials: &dyn CredentialStore,
    request: CreateProfileRequest,
) -> AppResult<ServerProfile> {
    validate_create(&request)?;

    let now = now_rfc3339();
    let mut profile = ServerProfile {
        id: Uuid::new_v4().to_string(),
        name: request.name.trim().to_string(),
        server_addr: request.server_addr.trim().to_string(),
        server_port: request.server_port,
        auth_type: "token".to_string(),
        credential_id: None,
        runtime_policy: request.runtime_policy,
        runtime_id: request.runtime_id,
        auto_start: request.auto_start,
        start_delay_seconds: request.start_delay_seconds,
        connect_timeout_seconds: request.connect_timeout_seconds,
        reconnect_enabled: request.reconnect_enabled,
        note: sanitize_optional_text(request.note),
        config_revision: 0,
        created_at: now.clone(),
        updated_at: now.clone(),
        deleted_at: None,
    };

    if let Some(token) = request.token {
        let secret = SecretString::new(token.trim());
        if !secret.is_empty() {
            let credential_id = store_token(db, credentials, &secret)?;
            profile.credential_id = Some(credential_id);
        }
    }

    profile_repo::insert(db.connection(), &profile)?;
    Ok(profile)
}

pub fn update_profile(
    db: &Database,
    id: &str,
    request: UpdateProfileRequest,
) -> AppResult<ServerProfile> {
    let mut profile = get_profile(db, id)?;

    if let Some(name) = request.name {
        let name = name.trim().to_string();
        validate_name(&name)?;
        profile.name = name;
    }
    if let Some(server_addr) = request.server_addr {
        let server_addr = server_addr.trim().to_string();
        validate_server_addr(&server_addr)?;
        profile.server_addr = server_addr;
    }
    if let Some(server_port) = request.server_port {
        validate_port(server_port, "serverPort")?;
        profile.server_port = server_port;
    }
    if let Some(runtime_policy) = request.runtime_policy {
        profile.runtime_policy = runtime_policy;
    }
    if let Some(runtime_id) = request.runtime_id {
        profile.runtime_id = runtime_id;
    }
    if let Some(auto_start) = request.auto_start {
        profile.auto_start = auto_start;
    }
    if let Some(start_delay_seconds) = request.start_delay_seconds {
        profile.start_delay_seconds = start_delay_seconds;
    }
    if let Some(connect_timeout_seconds) = request.connect_timeout_seconds {
        profile.connect_timeout_seconds = connect_timeout_seconds;
    }
    if let Some(reconnect_enabled) = request.reconnect_enabled {
        profile.reconnect_enabled = reconnect_enabled;
    }
    if let Some(note) = request.note {
        profile.note = sanitize_optional_text(note);
    }
    if let Some(credential_id) = request.credential_id {
        profile.credential_id = credential_id;
    }

    validate_runtime_binding(&profile.runtime_policy, &profile.runtime_id)?;
    profile.updated_at = now_rfc3339();
    profile_repo::update(db.connection(), &profile)?;
    Ok(profile)
}

pub fn set_profile_token(
    db: &Database,
    credentials: &dyn CredentialStore,
    profile_id: &str,
    token: &str,
) -> AppResult<ServerProfile> {
    let mut profile = get_profile(db, profile_id)?;
    let secret = SecretString::new(token.trim());
    if secret.is_empty() {
        return Err(AppError::Validation("token must not be empty".into()));
    }

    if let Some(existing_id) = profile.credential_id.clone() {
        credentials.set(&existing_id, &secret)?;
        profile.updated_at = now_rfc3339();
        profile_repo::update(db.connection(), &profile)?;
        return Ok(profile);
    }

    let credential_id = store_token(db, credentials, &secret)?;
    profile.credential_id = Some(credential_id);
    profile.updated_at = now_rfc3339();
    profile_repo::update(db.connection(), &profile)?;
    Ok(profile)
}

pub fn delete_profile(
    db: &mut Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &Path,
    id: &str,
) -> AppResult<()> {
    let profile = profile_repo::get_any(db.connection(), id)?
        .ok_or_else(|| AppError::NotFound(format!("profile not found: {id}")))?;

    let tx = db.connection().unchecked_transaction()?;
    proxy_repo::hard_delete_by_profile(&tx, id)?;
    profile_repo::hard_delete(&tx, id)?;
    if let Some(credential_id) = profile.credential_id.as_deref() {
        credential_repo::delete(&tx, credential_id)?;
    }
    tx.commit()?;

    if let Some(credential_id) = profile.credential_id.as_deref() {
        let _ = credentials.delete(credential_id);
    }

    let profile_dir = paths::profile_dir(app_data_dir, id);
    if profile_dir.exists() {
        let _ = fs::remove_dir_all(&profile_dir);
    }
    Ok(())
}

/// Remove leftover soft-deleted profiles from older app versions.
pub fn purge_soft_deleted_profiles(
    db: &mut Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &Path,
) -> AppResult<usize> {
    let deleted = profile_repo::list_deleted(db.connection())?;
    let count = deleted.len();
    for profile in deleted {
        delete_profile(db, credentials, app_data_dir, &profile.id)?;
    }
    Ok(count)
}

fn store_token(
    db: &Database,
    credentials: &dyn CredentialStore,
    secret: &SecretString,
) -> AppResult<String> {
    let now = now_rfc3339();
    let id = Uuid::new_v4().to_string();
    let reference = CredentialReference {
        id: id.clone(),
        kind: CredentialKind::FrpsToken,
        provider: CredentialProvider::platform_default(),
        provider_key: format!("frps-token:{id}"),
        created_at: now.clone(),
        updated_at: now,
    };

    credentials.set(&id, secret)?;
    if let Err(error) = credential_repo::insert(db.connection(), &reference) {
        let _ = credentials.delete(&id);
        return Err(error);
    }
    Ok(id)
}

fn validate_create(request: &CreateProfileRequest) -> AppResult<()> {
    validate_name(request.name.trim())?;
    validate_server_addr(request.server_addr.trim())?;
    validate_port(request.server_port, "serverPort")?;
    validate_runtime_binding(&request.runtime_policy, &request.runtime_id)?;
    Ok(())
}

fn validate_name(name: &str) -> AppResult<()> {
    if name.is_empty() || name.chars().count() > 80 {
        return Err(AppError::Validation(
            "name must be between 1 and 80 characters".into(),
        ));
    }
    Ok(())
}

fn validate_server_addr(addr: &str) -> AppResult<()> {
    if addr.is_empty() {
        return Err(AppError::Validation("serverAddr is required".into()));
    }
    let lower = addr.to_ascii_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") {
        return Err(AppError::Validation(
            "serverAddr must not include a protocol prefix".into(),
        ));
    }
    Ok(())
}

fn validate_port(port: u16, field: &str) -> AppResult<()> {
    if port == 0 {
        return Err(AppError::Validation(format!(
            "{field} must be between 1 and 65535"
        )));
    }
    Ok(())
}

fn validate_runtime_binding(policy: &RuntimePolicy, runtime_id: &Option<String>) -> AppResult<()> {
    if *policy == RuntimePolicy::Pinned
        && runtime_id
            .as_ref()
            .map(|value| value.trim().is_empty())
            .unwrap_or(true)
    {
        return Err(AppError::Validation(
            "runtimeId is required when runtimePolicy is pinned".into(),
        ));
    }
    Ok(())
}

fn sanitize_optional_text(value: Option<String>) -> Option<String> {
    value.and_then(|text| {
        let trimmed = text.trim().to_string();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::proxy_service;
    use crate::domain::proxy::{CreateProxyRequest, ProxyType};
    use crate::infrastructure::credentials::MemoryCredentialStore;

    fn blank_request() -> CreateProfileRequest {
        CreateProfileRequest {
            name: "Home Lab".into(),
            server_addr: "frps.example.com".into(),
            server_port: 7000,
            token: None,
            runtime_policy: RuntimePolicy::Recommended,
            runtime_id: None,
            auto_start: false,
            start_delay_seconds: 0,
            connect_timeout_seconds: 10,
            reconnect_enabled: true,
            note: Some("  primary  ".into()),
        }
    }

    #[test]
    fn creates_lists_updates_and_hard_deletes_profile() {
        let mut db = Database::open_in_memory().unwrap();
        let credentials = MemoryCredentialStore::new();

        let mut request = blank_request();
        request.token = Some("token-value".into());
        let created = create_profile(&db, &credentials, request).unwrap();

        assert_eq!(created.note.as_deref(), Some("primary"));
        assert!(created.credential_id.is_some());
        assert_eq!(list_profiles(&db).unwrap().len(), 1);

        let updated = update_profile(
            &db,
            &created.id,
            UpdateProfileRequest {
                name: Some("Office".into()),
                server_addr: None,
                server_port: Some(7001),
                runtime_policy: Some(RuntimePolicy::Pinned),
                runtime_id: Some(Some("runtime-1".into())),
                auto_start: Some(true),
                start_delay_seconds: None,
                connect_timeout_seconds: None,
                reconnect_enabled: None,
                note: Some(None),
                credential_id: None,
            },
        )
        .unwrap();

        assert_eq!(updated.name, "Office");
        assert_eq!(updated.server_port, 7001);
        assert_eq!(updated.runtime_policy, RuntimePolicy::Pinned);
        assert!(updated.note.is_none());

        proxy_service::create_proxy(
            &db,
            CreateProxyRequest {
                profile_id: created.id.clone(),
                name: "ssh".into(),
                proxy_type: ProxyType::Tcp,
                local_ip: "127.0.0.1".into(),
                local_port: 22,
                remote_port: Some(6000),
                custom_domains: None,
                subdomain: None,
                locations: None,
                secret_key: None,
                role: None,
                server_name: None,
                enabled: true,
            },
        )
        .unwrap();

        let credential_id = created.credential_id.clone().unwrap();
        let app_data = tempfile::tempdir().unwrap();
        let profile_dir = paths::profile_dir(app_data.path(), &created.id);
        fs::create_dir_all(&profile_dir).unwrap();
        fs::write(profile_dir.join("frpc.toml"), "token = \"secret\"\n").unwrap();

        delete_profile(&mut db, &credentials, app_data.path(), &created.id).unwrap();
        assert!(list_profiles(&db).unwrap().is_empty());
        assert!(profile_repo::list_deleted(db.connection())
            .unwrap()
            .is_empty());
        assert!(credentials.get(&credential_id).is_err());
        assert!(!profile_dir.exists());
    }

    #[test]
    fn purge_soft_deleted_profiles_removes_rows_and_dirs() {
        let mut db = Database::open_in_memory().unwrap();
        let credentials = MemoryCredentialStore::new();
        let app_data = tempfile::tempdir().unwrap();

        let created = create_profile(&db, &credentials, blank_request()).unwrap();
        let profile_dir = paths::profile_dir(app_data.path(), &created.id);
        fs::create_dir_all(&profile_dir).unwrap();
        fs::write(profile_dir.join("frpc.toml"), "ok").unwrap();

        db.connection()
            .execute(
                "UPDATE profiles SET deleted_at = ?1 WHERE id = ?2",
                rusqlite::params!["2026-01-01T00:00:00Z", created.id],
            )
            .unwrap();

        assert_eq!(list_profiles(&db).unwrap().len(), 0);
        assert_eq!(
            profile_repo::list_deleted(db.connection()).unwrap().len(),
            1
        );

        let purged = purge_soft_deleted_profiles(&mut db, &credentials, app_data.path()).unwrap();
        assert_eq!(purged, 1);
        assert!(profile_repo::list_deleted(db.connection())
            .unwrap()
            .is_empty());
        assert!(!profile_dir.exists());
    }

    #[test]
    fn rejects_pinned_policy_without_runtime() {
        let db = Database::open_in_memory().unwrap();
        let credentials = MemoryCredentialStore::new();
        let mut request = blank_request();
        request.name = "Broken".into();
        request.server_addr = "127.0.0.1".into();
        request.note = None;
        request.runtime_policy = RuntimePolicy::Pinned;
        let error = create_profile(&db, &credentials, request).unwrap_err();
        assert!(matches!(error, AppError::Validation(_)));
    }
}
