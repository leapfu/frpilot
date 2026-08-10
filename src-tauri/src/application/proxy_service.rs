use uuid::Uuid;

use crate::domain::proxy::{
    CreateTcpProxyRequest, ProxyRecord, ProxyType, TcpOptions, UpdateTcpProxyRequest,
};
use crate::error::{AppError, AppResult};
use crate::infrastructure::database::{profile_repo, proxy_repo, Database};
use crate::infrastructure::time::now_rfc3339;

pub fn list_proxies(db: &Database, profile_id: &str) -> AppResult<Vec<ProxyRecord>> {
    ensure_profile_exists(db, profile_id)?;
    proxy_repo::list_by_profile(db.connection(), profile_id)
}

pub fn get_proxy(db: &Database, id: &str) -> AppResult<ProxyRecord> {
    proxy_repo::get_active(db.connection(), id)?
        .ok_or_else(|| AppError::NotFound(format!("proxy not found: {id}")))
}

pub fn create_tcp_proxy(
    db: &Database,
    request: CreateTcpProxyRequest,
) -> AppResult<ProxyRecord> {
    ensure_profile_exists(db, &request.profile_id)?;
    validate_name(request.name.trim())?;
    validate_local_ip(request.local_ip.trim())?;
    validate_port(request.local_port, "localPort")?;
    validate_port(request.remote_port, "remotePort")?;

    if proxy_repo::name_exists(db.connection(), &request.profile_id, request.name.trim(), None)?
    {
        return Err(AppError::Conflict(format!(
            "proxy name already exists in this profile: {}",
            request.name.trim()
        )));
    }

    let now = now_rfc3339();
    let options = TcpOptions {
        remote_port: request.remote_port,
    };
    let proxy = ProxyRecord {
        id: Uuid::new_v4().to_string(),
        profile_id: request.profile_id,
        name: request.name.trim().to_string(),
        proxy_type: ProxyType::Tcp,
        enabled: request.enabled,
        local_ip: request.local_ip.trim().to_string(),
        local_port: request.local_port,
        options: serde_json::to_value(options)?,
        created_at: now.clone(),
        updated_at: now,
        deleted_at: None,
    };

    proxy_repo::insert(db.connection(), &proxy)?;
    Ok(proxy)
}

pub fn update_tcp_proxy(
    db: &Database,
    id: &str,
    request: UpdateTcpProxyRequest,
) -> AppResult<ProxyRecord> {
    let mut proxy = get_proxy(db, id)?;
    if proxy.proxy_type != ProxyType::Tcp {
        return Err(AppError::Validation(
            "only TCP proxies can be updated by this command in v0.1".into(),
        ));
    }

    if let Some(name) = request.name {
        let name = name.trim().to_string();
        validate_name(&name)?;
        if proxy_repo::name_exists(
            db.connection(),
            &proxy.profile_id,
            &name,
            Some(&proxy.id),
        )? {
            return Err(AppError::Conflict(format!(
                "proxy name already exists in this profile: {name}"
            )));
        }
        proxy.name = name;
    }
    if let Some(local_ip) = request.local_ip {
        let local_ip = local_ip.trim().to_string();
        validate_local_ip(&local_ip)?;
        proxy.local_ip = local_ip;
    }
    if let Some(local_port) = request.local_port {
        validate_port(local_port, "localPort")?;
        proxy.local_port = local_port;
    }
    if let Some(enabled) = request.enabled {
        proxy.enabled = enabled;
    }

    let mut options: TcpOptions = serde_json::from_value(proxy.options.clone())?;
    if let Some(remote_port) = request.remote_port {
        validate_port(remote_port, "remotePort")?;
        options.remote_port = remote_port;
    }
    proxy.options = serde_json::to_value(options)?;
    proxy.updated_at = now_rfc3339();

    proxy_repo::update(db.connection(), &proxy)?;
    Ok(proxy)
}

pub fn delete_proxy(db: &Database, id: &str) -> AppResult<()> {
    get_proxy(db, id)?;
    proxy_repo::soft_delete(db.connection(), id)
}

fn ensure_profile_exists(db: &Database, profile_id: &str) -> AppResult<()> {
    profile_repo::get_active(db.connection(), profile_id)?.ok_or_else(|| {
        AppError::NotFound(format!("profile not found: {profile_id}"))
    })?;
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

fn validate_local_ip(local_ip: &str) -> AppResult<()> {
    if local_ip.is_empty() {
        return Err(AppError::Validation("localIp is required".into()));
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::profile_service;
    use crate::domain::profile::{CreateProfileRequest, RuntimePolicy};

    fn seed_profile(db: &Database) -> String {
        let credentials = crate::infrastructure::credentials::MemoryCredentialStore::new();
        profile_service::create_profile(
            db,
            &credentials,
            CreateProfileRequest {
                name: "Seed".into(),
                server_addr: "127.0.0.1".into(),
                server_port: 7000,
                token: None,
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
        .id
    }

    #[test]
    fn creates_and_updates_tcp_proxy() {
        let db = Database::open_in_memory().unwrap();
        let profile_id = seed_profile(&db);

        let created = create_tcp_proxy(
            &db,
            CreateTcpProxyRequest {
                profile_id: profile_id.clone(),
                name: "ssh".into(),
                local_ip: "127.0.0.1".into(),
                local_port: 22,
                remote_port: 6000,
                enabled: true,
            },
        )
        .unwrap();

        assert_eq!(created.proxy_type, ProxyType::Tcp);
        assert_eq!(
            created.options.get("remotePort").and_then(|v| v.as_u64()),
            Some(6000)
        );

        let updated = update_tcp_proxy(
            &db,
            &created.id,
            UpdateTcpProxyRequest {
                name: Some("ssh-home".into()),
                local_ip: None,
                local_port: Some(2222),
                remote_port: Some(6001),
                enabled: Some(false),
            },
        )
        .unwrap();

        assert_eq!(updated.name, "ssh-home");
        assert_eq!(updated.local_port, 2222);
        assert!(!updated.enabled);
        assert_eq!(list_proxies(&db, &profile_id).unwrap().len(), 1);
    }

    #[test]
    fn rejects_duplicate_proxy_names() {
        let db = Database::open_in_memory().unwrap();
        let profile_id = seed_profile(&db);

        create_tcp_proxy(
            &db,
            CreateTcpProxyRequest {
                profile_id: profile_id.clone(),
                name: "ssh".into(),
                local_ip: "127.0.0.1".into(),
                local_port: 22,
                remote_port: 6000,
                enabled: true,
            },
        )
        .unwrap();

        let error = create_tcp_proxy(
            &db,
            CreateTcpProxyRequest {
                profile_id,
                name: "ssh".into(),
                local_ip: "127.0.0.1".into(),
                local_port: 22,
                remote_port: 6001,
                enabled: true,
            },
        )
        .unwrap_err();

        assert!(matches!(error, AppError::Conflict(_)));
    }
}
