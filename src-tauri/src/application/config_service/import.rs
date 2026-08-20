use crate::application::{profile_service, proxy_service, runtime_service};
use crate::domain::profile::CreateProfileRequest;
use crate::domain::proxy::CreateProxyRequest;
use crate::domain::views::ConfigPreview;
use crate::error::AppResult;
use crate::frpc::{config_generator, config_import};
use crate::infrastructure::credentials::CredentialStore;
use crate::infrastructure::database::{proxy_repo, Database};

use super::io::load_token;
use super::types::{
    ExportConfigResult, ImportProxyPreview, ImportTomlPreview, ImportTomlRequest, ImportTomlResult,
};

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
