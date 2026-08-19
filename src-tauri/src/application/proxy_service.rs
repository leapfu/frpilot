use uuid::Uuid;

use crate::domain::proxy::{
    CreateProxyRequest, DomainOptions, PortOptions, ProxyRecord, ProxyType, SecretProxyOptions,
    UpdateProxyRequest,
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

pub fn create_proxy(db: &Database, request: CreateProxyRequest) -> AppResult<ProxyRecord> {
    ensure_profile_exists(db, &request.profile_id)?;
    validate_name(request.name.trim())?;
    validate_local_ip(request.local_ip.trim())?;
    validate_port(request.local_port, "localPort")?;
    let options = build_options(&request)?;

    if proxy_repo::name_exists(
        db.connection(),
        &request.profile_id,
        request.name.trim(),
        None,
    )? {
        return Err(AppError::Conflict(format!(
            "proxy name already exists in this profile: {}",
            request.name.trim()
        )));
    }

    let now = now_rfc3339();
    let proxy = ProxyRecord {
        id: Uuid::new_v4().to_string(),
        profile_id: request.profile_id,
        name: request.name.trim().to_string(),
        proxy_type: request.proxy_type,
        enabled: request.enabled,
        local_ip: request.local_ip.trim().to_string(),
        local_port: request.local_port,
        options,
        created_at: now.clone(),
        updated_at: now,
        deleted_at: None,
    };

    proxy_repo::insert(db.connection(), &proxy)?;
    Ok(proxy)
}

pub fn update_proxy(
    db: &Database,
    id: &str,
    request: UpdateProxyRequest,
) -> AppResult<ProxyRecord> {
    let mut proxy = get_proxy(db, id)?;
    proxy.options = merge_options(&proxy.proxy_type, proxy.options.clone(), &request)?;

    if let Some(name) = request.name {
        let name = name.trim().to_string();
        validate_name(&name)?;
        if proxy_repo::name_exists(db.connection(), &proxy.profile_id, &name, Some(&proxy.id))? {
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

    proxy.updated_at = now_rfc3339();
    proxy_repo::update(db.connection(), &proxy)?;
    Ok(proxy)
}

pub fn delete_proxy(db: &Database, id: &str) -> AppResult<()> {
    get_proxy(db, id)?;
    proxy_repo::soft_delete(db.connection(), id)
}

fn build_options(request: &CreateProxyRequest) -> AppResult<serde_json::Value> {
    if request.proxy_type.requires_remote_port() {
        let remote_port = request.remote_port.ok_or_else(|| {
            AppError::Validation("remotePort is required for TCP/UDP proxies".into())
        })?;
        validate_port(remote_port, "remotePort")?;
        return Ok(serde_json::to_value(PortOptions { remote_port })?);
    }

    if request.proxy_type.requires_secret_key() {
        return Ok(serde_json::to_value(normalize_secret_options(
            request.secret_key.clone(),
            request.role.clone(),
            request.server_name.clone(),
        )?)?);
    }

    let options = DomainOptions {
        custom_domains: normalize_domain_list(request.custom_domains.clone().unwrap_or_default()),
        subdomain: normalize_optional_text(request.subdomain.clone()),
        locations: normalize_optional_list(request.locations.clone()),
    };
    ensure_http_routing(&options)?;
    Ok(serde_json::to_value(options)?)
}

fn merge_options(
    proxy_type: &ProxyType,
    current: serde_json::Value,
    request: &UpdateProxyRequest,
) -> AppResult<serde_json::Value> {
    if proxy_type.requires_remote_port() {
        let mut options: PortOptions = serde_json::from_value(current)?;
        if let Some(remote_port) = request.remote_port {
            validate_port(remote_port, "remotePort")?;
            options.remote_port = remote_port;
        }
        return Ok(serde_json::to_value(options)?);
    }

    if proxy_type.requires_secret_key() {
        let mut options: SecretProxyOptions =
            serde_json::from_value(current).unwrap_or(SecretProxyOptions {
                secret_key: String::new(),
                role: "server".into(),
                server_name: None,
            });
        if let Some(secret_key) = &request.secret_key {
            options.secret_key = secret_key.trim().to_string();
        }
        if let Some(role) = &request.role {
            options.role = normalize_secret_role(role)?;
        }
        if let Some(server_name) = &request.server_name {
            options.server_name = normalize_optional_text(Some(server_name.clone()));
        }
        ensure_secret_options(&options)?;
        return Ok(serde_json::to_value(options)?);
    }

    let mut options: DomainOptions = serde_json::from_value(current).unwrap_or(DomainOptions {
        custom_domains: Vec::new(),
        subdomain: None,
        locations: None,
    });
    if let Some(custom_domains) = &request.custom_domains {
        options.custom_domains = normalize_domain_list(custom_domains.clone());
    }
    if let Some(subdomain) = &request.subdomain {
        options.subdomain = normalize_optional_text(Some(subdomain.clone()));
    }
    if let Some(locations) = &request.locations {
        options.locations = normalize_optional_list(Some(locations.clone()));
    }
    ensure_http_routing(&options)?;
    Ok(serde_json::to_value(options)?)
}

fn normalize_secret_options(
    secret_key: Option<String>,
    role: Option<String>,
    server_name: Option<String>,
) -> AppResult<SecretProxyOptions> {
    let secret_key = secret_key
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| AppError::Validation("secretKey is required for STCP/XTCP".into()))?;
    let options = SecretProxyOptions {
        secret_key,
        role: normalize_secret_role(role.as_deref().unwrap_or("server"))?,
        server_name: normalize_optional_text(server_name),
    };
    ensure_secret_options(&options)?;
    Ok(options)
}

fn normalize_secret_role(role: &str) -> AppResult<String> {
    match role.trim().to_ascii_lowercase().as_str() {
        "server" | "" => Ok("server".into()),
        "visitor" => Ok("visitor".into()),
        other => Err(AppError::Validation(format!(
            "role must be server or visitor, got '{other}'"
        ))),
    }
}

fn ensure_secret_options(options: &SecretProxyOptions) -> AppResult<()> {
    if options.secret_key.trim().is_empty() {
        return Err(AppError::Validation(
            "secretKey is required for STCP/XTCP".into(),
        ));
    }
    if options.is_visitor()
        && options
            .server_name
            .as_ref()
            .map(|value| value.trim().is_empty())
            .unwrap_or(true)
    {
        return Err(AppError::Validation(
            "serverName is required for STCP/XTCP visitor role".into(),
        ));
    }
    Ok(())
}

fn ensure_http_routing(options: &DomainOptions) -> AppResult<()> {
    let has_domains = !options.custom_domains.is_empty();
    let has_subdomain = options
        .subdomain
        .as_ref()
        .is_some_and(|value| !value.is_empty());
    if !has_domains && !has_subdomain {
        return Err(AppError::Validation(
            "HTTP/HTTPS proxies require customDomains or subdomain".into(),
        ));
    }
    Ok(())
}

fn normalize_domain_list(domains: Vec<String>) -> Vec<String> {
    domains
        .into_iter()
        .map(|domain| domain.trim().to_string())
        .filter(|domain| !domain.is_empty())
        .collect()
}

fn normalize_optional_text(value: Option<String>) -> Option<String> {
    value
        .map(|item| item.trim().to_string())
        .filter(|item| !item.is_empty())
}

fn normalize_optional_list(values: Option<Vec<String>>) -> Option<Vec<String>> {
    let cleaned = normalize_domain_list(values.unwrap_or_default());
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

fn ensure_profile_exists(db: &Database, profile_id: &str) -> AppResult<()> {
    profile_repo::get_active(db.connection(), profile_id)?
        .ok_or_else(|| AppError::NotFound(format!("profile not found: {profile_id}")))?;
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

        let created = create_proxy(
            &db,
            CreateProxyRequest {
                profile_id: profile_id.clone(),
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

        assert_eq!(created.proxy_type, ProxyType::Tcp);
        assert_eq!(
            created.options.get("remotePort").and_then(|v| v.as_u64()),
            Some(6000)
        );

        let updated = update_proxy(
            &db,
            &created.id,
            UpdateProxyRequest {
                name: Some("ssh-home".into()),
                local_ip: None,
                local_port: Some(2222),
                remote_port: Some(6001),
                custom_domains: None,
                subdomain: None,
                locations: None,
                secret_key: None,
                role: None,
                server_name: None,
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
    fn creates_http_proxy_with_domains() {
        let db = Database::open_in_memory().unwrap();
        let profile_id = seed_profile(&db);
        let created = create_proxy(
            &db,
            CreateProxyRequest {
                profile_id,
                name: "web".into(),
                proxy_type: ProxyType::Http,
                local_ip: "127.0.0.1".into(),
                local_port: 8080,
                remote_port: None,
                custom_domains: Some(vec!["app.example.com".into()]),
                subdomain: None,
                locations: None,
                secret_key: None,
                role: None,
                server_name: None,
                enabled: true,
            },
        )
        .unwrap();
        assert_eq!(created.proxy_type, ProxyType::Http);
        assert_eq!(
            created
                .options
                .get("customDomains")
                .and_then(|value| value.as_array())
                .map(|items| items.len()),
            Some(1)
        );
    }

    #[test]
    fn rejects_duplicate_proxy_names() {
        let db = Database::open_in_memory().unwrap();
        let profile_id = seed_profile(&db);

        create_proxy(
            &db,
            CreateProxyRequest {
                profile_id: profile_id.clone(),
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

        let error = create_proxy(
            &db,
            CreateProxyRequest {
                profile_id,
                name: "ssh".into(),
                proxy_type: ProxyType::Tcp,
                local_ip: "127.0.0.1".into(),
                local_port: 22,
                remote_port: Some(6001),
                custom_domains: None,
                subdomain: None,
                locations: None,
                secret_key: None,
                role: None,
                server_name: None,
                enabled: true,
            },
        )
        .unwrap_err();

        assert!(matches!(error, AppError::Conflict(_)));
    }

    #[test]
    fn creates_stcp_visitor_proxy() {
        let db = Database::open_in_memory().unwrap();
        let profile_id = seed_profile(&db);
        let created = create_proxy(
            &db,
            CreateProxyRequest {
                profile_id,
                name: "ssh-visitor".into(),
                proxy_type: ProxyType::Stcp,
                local_ip: "127.0.0.1".into(),
                local_port: 9001,
                remote_port: None,
                custom_domains: None,
                subdomain: None,
                locations: None,
                secret_key: Some("shared-key".into()),
                role: Some("visitor".into()),
                server_name: Some("secret_ssh".into()),
                enabled: true,
            },
        )
        .unwrap();
        assert_eq!(created.proxy_type, ProxyType::Stcp);
        assert_eq!(
            created.options.get("role").and_then(|value| value.as_str()),
            Some("visitor")
        );
        assert_eq!(
            created
                .options
                .get("serverName")
                .and_then(|value| value.as_str()),
            Some("secret_ssh")
        );
    }
}
