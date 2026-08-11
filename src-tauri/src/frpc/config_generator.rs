use serde::Serialize;

use crate::domain::proxy::{
    DomainOptions, PortOptions, ProxyRecord, ProxyType,
};
use crate::domain::profile::ServerProfile;
use crate::domain::secret::SecretString;
use crate::error::{AppError, AppResult};

#[derive(Debug, Serialize)]
struct FrpcConfigFile {
    #[serde(rename = "serverAddr")]
    server_addr: String,
    #[serde(rename = "serverPort")]
    server_port: u16,
    auth: FrpcAuth,
    proxies: Vec<FrpcProxy>,
}

#[derive(Debug, Serialize)]
struct FrpcAuth {
    method: &'static str,
    token: String,
}

#[derive(Debug, Serialize)]
struct FrpcProxy {
    name: String,
    #[serde(rename = "type")]
    proxy_type: String,
    enabled: bool,
    #[serde(rename = "localIP")]
    local_ip: String,
    #[serde(rename = "localPort")]
    local_port: u16,
    #[serde(rename = "remotePort", skip_serializing_if = "Option::is_none")]
    remote_port: Option<u16>,
    #[serde(rename = "customDomains", skip_serializing_if = "Option::is_none")]
    custom_domains: Option<Vec<String>>,
    #[serde(rename = "subdomain", skip_serializing_if = "Option::is_none")]
    subdomain: Option<String>,
    #[serde(rename = "locations", skip_serializing_if = "Option::is_none")]
    locations: Option<Vec<String>>,
}

pub fn generate(
    profile: &ServerProfile,
    proxies: &[ProxyRecord],
    token: Option<&SecretString>,
    redact: bool,
) -> AppResult<String> {
    let token_value = if redact {
        "***".to_string()
    } else {
        token
            .map(|secret| secret.expose_secret().to_string())
            .filter(|value| !value.is_empty())
            .ok_or_else(|| {
                AppError::Validation("profile token is required before generating config".into())
            })?
    };

    let mut frpc_proxies = Vec::new();
    for proxy in proxies.iter().filter(|item| item.enabled) {
        frpc_proxies.push(map_proxy(proxy)?);
    }

    let config = FrpcConfigFile {
        server_addr: profile.server_addr.clone(),
        server_port: profile.server_port,
        auth: FrpcAuth {
            method: "token",
            token: token_value,
        },
        proxies: frpc_proxies,
    };

    toml::to_string_pretty(&config)
        .map_err(|error| AppError::Internal(format!("failed to serialize TOML: {error}")))
}

fn map_proxy(proxy: &ProxyRecord) -> AppResult<FrpcProxy> {
    match &proxy.proxy_type {
        ProxyType::Tcp | ProxyType::Udp => {
            let options: PortOptions = serde_json::from_value(proxy.options.clone())?;
            Ok(FrpcProxy {
                name: proxy.name.clone(),
                proxy_type: proxy.proxy_type.as_str().into(),
                enabled: proxy.enabled,
                local_ip: proxy.local_ip.clone(),
                local_port: proxy.local_port,
                remote_port: Some(options.remote_port),
                custom_domains: None,
                subdomain: None,
                locations: None,
            })
        }
        ProxyType::Http | ProxyType::Https => {
            let options: DomainOptions = serde_json::from_value(proxy.options.clone())?;
            let has_domains = !options.custom_domains.is_empty();
            let has_subdomain = options
                .subdomain
                .as_ref()
                .is_some_and(|value| !value.is_empty());
            if !has_domains && !has_subdomain {
                return Err(AppError::Validation(format!(
                    "proxy {} requires customDomains or subdomain",
                    proxy.name
                )));
            }
            Ok(FrpcProxy {
                name: proxy.name.clone(),
                proxy_type: proxy.proxy_type.as_str().into(),
                enabled: proxy.enabled,
                local_ip: proxy.local_ip.clone(),
                local_port: proxy.local_port,
                remote_port: None,
                custom_domains: if has_domains {
                    Some(options.custom_domains)
                } else {
                    None
                },
                subdomain: options.subdomain.filter(|value| !value.is_empty()),
                locations: options.locations.filter(|items| !items.is_empty()),
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::proxy::ProxyType;
    use crate::domain::profile::RuntimePolicy;

    fn sample_profile() -> ServerProfile {
        ServerProfile {
            id: "p1".into(),
            name: "Home".into(),
            server_addr: "frps.example.com".into(),
            server_port: 7000,
            auth_type: "token".into(),
            credential_id: Some("c1".into()),
            runtime_policy: RuntimePolicy::Recommended,
            runtime_id: None,
            auto_start: false,
            start_delay_seconds: 0,
            connect_timeout_seconds: 10,
            reconnect_enabled: true,
            note: None,
            config_revision: 0,
            created_at: "now".into(),
            updated_at: "now".into(),
            deleted_at: None,
        }
    }

    #[test]
    fn generates_tcp_toml_and_redacts_token() {
        let proxy = ProxyRecord {
            id: "x1".into(),
            profile_id: "p1".into(),
            name: "ssh".into(),
            proxy_type: ProxyType::Tcp,
            enabled: true,
            local_ip: "127.0.0.1".into(),
            local_port: 22,
            options: serde_json::json!({ "remotePort": 6000 }),
            created_at: "now".into(),
            updated_at: "now".into(),
            deleted_at: None,
        };
        let token = SecretString::new("super-secret-token");

        let raw = generate(&sample_profile(), &[proxy.clone()], Some(&token), false).unwrap();
        assert!(raw.contains("serverAddr = \"frps.example.com\""));
        assert!(raw.contains("remotePort = 6000"));
        assert!(raw.contains("super-secret-token"));

        let redacted = generate(&sample_profile(), &[proxy], Some(&token), true).unwrap();
        assert!(redacted.contains("token = \"***\""));
        assert!(!redacted.contains("super-secret-token"));
    }

    #[test]
    fn generates_http_custom_domains() {
        let proxy = ProxyRecord {
            id: "x2".into(),
            profile_id: "p1".into(),
            name: "web".into(),
            proxy_type: ProxyType::Http,
            enabled: true,
            local_ip: "127.0.0.1".into(),
            local_port: 8080,
            options: serde_json::json!({ "customDomains": ["app.example.com"] }),
            created_at: "now".into(),
            updated_at: "now".into(),
            deleted_at: None,
        };
        let token = SecretString::new("token");
        let raw = generate(&sample_profile(), &[proxy], Some(&token), true).unwrap();
        assert!(raw.contains("type = \"http\""));
        assert!(raw.contains("customDomains"));
        assert!(raw.contains("app.example.com"));
        assert!(!raw.contains("remotePort"));
    }
}
