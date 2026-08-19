use serde::Deserialize;

use crate::domain::proxy::ProxyType;
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone)]
pub struct ParsedFrpcConfig {
    pub server_addr: String,
    pub server_port: u16,
    pub token: Option<String>,
    pub proxies: Vec<ParsedProxy>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct ParsedProxy {
    pub name: String,
    pub proxy_type: ProxyType,
    pub enabled: bool,
    pub local_ip: String,
    pub local_port: u16,
    pub remote_port: Option<u16>,
    pub custom_domains: Option<Vec<String>>,
    pub subdomain: Option<String>,
    pub locations: Option<Vec<String>>,
    pub secret_key: Option<String>,
    pub role: Option<String>,
    pub server_name: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawConfig {
    #[serde(rename = "serverAddr", alias = "server_addr")]
    server_addr: String,
    #[serde(rename = "serverPort", alias = "server_port")]
    server_port: u16,
    #[serde(default)]
    auth: Option<RawAuth>,
    #[serde(default)]
    proxies: Vec<RawProxy>,
}

#[derive(Debug, Deserialize)]
struct RawAuth {
    #[serde(default)]
    method: Option<String>,
    #[serde(default)]
    token: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawProxy {
    name: String,
    #[serde(rename = "type")]
    proxy_type: String,
    #[serde(default = "default_true")]
    enabled: bool,
    #[serde(rename = "localIP", alias = "local_ip", default = "default_local_ip")]
    local_ip: String,
    #[serde(rename = "localPort", alias = "local_port", default)]
    local_port: Option<u16>,
    #[serde(rename = "remotePort", alias = "remote_port", default)]
    remote_port: Option<u16>,
    #[serde(rename = "customDomains", alias = "custom_domains", default)]
    custom_domains: Option<Vec<String>>,
    #[serde(default)]
    subdomain: Option<String>,
    #[serde(default)]
    locations: Option<Vec<String>>,
    #[serde(default)]
    role: Option<String>,
    #[serde(rename = "secretKey", alias = "secret_key", default)]
    secret_key: Option<String>,
    #[serde(rename = "serverName", alias = "server_name", default)]
    server_name: Option<String>,
    #[serde(rename = "bindAddr", alias = "bind_addr", default)]
    bind_addr: Option<String>,
    #[serde(rename = "bindPort", alias = "bind_port", default)]
    bind_port: Option<u16>,
}

fn default_true() -> bool {
    true
}

fn default_local_ip() -> String {
    "127.0.0.1".into()
}

pub fn parse_toml(content: &str) -> AppResult<ParsedFrpcConfig> {
    let raw: RawConfig = toml::from_str(content)
        .map_err(|error| AppError::Validation(format!("invalid frpc TOML: {error}")))?;

    let server_addr = raw.server_addr.trim().to_string();
    if server_addr.is_empty() {
        return Err(AppError::Validation("serverAddr is required".into()));
    }
    if raw.server_port == 0 {
        return Err(AppError::Validation("serverPort must be 1-65535".into()));
    }

    let mut warnings = Vec::new();
    let token = raw
        .auth
        .as_ref()
        .and_then(|auth| auth.token.as_ref())
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty() && value != "***");

    if let Some(auth) = &raw.auth {
        if let Some(method) = &auth.method {
            if method != "token" {
                warnings.push(format!(
                    "unsupported auth method '{method}', expected token"
                ));
            }
        }
    } else {
        warnings.push("auth section missing".into());
    }

    if raw.proxies.is_empty() {
        warnings.push("no proxies found in TOML".into());
    }

    let mut proxies = Vec::new();
    for item in raw.proxies {
        let name = item.name.trim().to_string();
        if name.is_empty() {
            warnings.push("skipped proxy with empty name".into());
            continue;
        }
        let Some(proxy_type) = ProxyType::parse(item.proxy_type.trim()) else {
            warnings.push(format!(
                "skipped proxy '{name}': unsupported type '{}'",
                item.proxy_type
            ));
            continue;
        };

        if proxy_type.requires_secret_key() {
            let secret_key = item
                .secret_key
                .as_ref()
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty() && value != "***");
            let Some(secret_key) = secret_key else {
                warnings.push(format!(
                    "skipped proxy '{name}': secretKey is required for {proxy_type:?}"
                ));
                continue;
            };
            let role = item
                .role
                .as_ref()
                .map(|value| value.trim().to_ascii_lowercase())
                .filter(|value| !value.is_empty())
                .unwrap_or_else(|| "server".into());
            let is_visitor = role == "visitor";
            let server_name = item
                .server_name
                .as_ref()
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty());
            if is_visitor && server_name.is_none() {
                warnings.push(format!(
                    "skipped proxy '{name}': serverName is required for visitor role"
                ));
                continue;
            }
            let local_ip = if is_visitor {
                item.bind_addr
                    .as_ref()
                    .map(|value| value.trim().to_string())
                    .filter(|value| !value.is_empty())
                    .unwrap_or_else(|| "127.0.0.1".into())
            } else {
                item.local_ip.trim().to_string()
            };
            let local_port = if is_visitor {
                item.bind_port.unwrap_or(0)
            } else {
                item.local_port.unwrap_or(0)
            };
            if local_port == 0 {
                warnings.push(format!(
                    "skipped proxy '{name}': {} is required",
                    if is_visitor { "bindPort" } else { "localPort" }
                ));
                continue;
            }
            proxies.push(ParsedProxy {
                name,
                proxy_type,
                enabled: item.enabled,
                local_ip,
                local_port,
                remote_port: None,
                custom_domains: None,
                subdomain: None,
                locations: None,
                secret_key: Some(secret_key),
                role: Some(role),
                server_name,
            });
            continue;
        }

        if proxy_type.requires_remote_port() && item.remote_port.unwrap_or(0) == 0 {
            warnings.push(format!(
                "skipped proxy '{name}': remotePort is required for {proxy_type:?}"
            ));
            continue;
        }
        let local_port = item.local_port.unwrap_or(0);
        if local_port == 0 {
            warnings.push(format!("skipped proxy '{name}': localPort is required"));
            continue;
        }
        if proxy_type.requires_http_routing() {
            let domains = item
                .custom_domains
                .clone()
                .unwrap_or_default()
                .into_iter()
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty())
                .collect::<Vec<_>>();
            let subdomain = item
                .subdomain
                .as_ref()
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty());
            let locations = item
                .locations
                .clone()
                .unwrap_or_default()
                .into_iter()
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty())
                .collect::<Vec<_>>();
            if domains.is_empty() && subdomain.is_none() {
                warnings.push(format!(
                    "skipped proxy '{name}': customDomains or subdomain required for {proxy_type:?}"
                ));
                continue;
            }
            proxies.push(ParsedProxy {
                name,
                proxy_type,
                enabled: item.enabled,
                local_ip: item.local_ip.trim().to_string(),
                local_port,
                remote_port: None,
                custom_domains: if domains.is_empty() {
                    None
                } else {
                    Some(domains)
                },
                subdomain,
                locations: if locations.is_empty() {
                    None
                } else {
                    Some(locations)
                },
                secret_key: None,
                role: None,
                server_name: None,
            });
            continue;
        }

        proxies.push(ParsedProxy {
            name,
            proxy_type,
            enabled: item.enabled,
            local_ip: item.local_ip.trim().to_string(),
            local_port,
            remote_port: item.remote_port,
            custom_domains: None,
            subdomain: None,
            locations: None,
            secret_key: None,
            role: None,
            server_name: None,
        });
    }

    Ok(ParsedFrpcConfig {
        server_addr,
        server_port: raw.server_port,
        token,
        proxies,
        warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_tcp_and_http_toml() {
        let toml = r#"
serverAddr = "frps.example.com"
serverPort = 7000

[auth]
method = "token"
token = "secret-token"

[[proxies]]
name = "ssh"
type = "tcp"
localIP = "127.0.0.1"
localPort = 22
remotePort = 6000

[[proxies]]
name = "web"
type = "http"
localIP = "127.0.0.1"
localPort = 8080
customDomains = ["app.example.com"]
"#;
        let parsed = parse_toml(toml).unwrap();
        assert_eq!(parsed.server_addr, "frps.example.com");
        assert_eq!(parsed.token.as_deref(), Some("secret-token"));
        assert_eq!(parsed.proxies.len(), 2);
        assert_eq!(parsed.proxies[0].proxy_type, ProxyType::Tcp);
        assert_eq!(parsed.proxies[1].proxy_type, ProxyType::Http);
    }

    #[test]
    fn parses_stcp_visitor() {
        let toml = r#"
serverAddr = "frps.example.com"
serverPort = 7000

[auth]
method = "token"
token = "secret-token"

[[proxies]]
name = "secret_ssh_visitor"
type = "stcp"
role = "visitor"
serverName = "secret_ssh"
secretKey = "shared-key"
bindAddr = "127.0.0.1"
bindPort = 9001
"#;
        let parsed = parse_toml(toml).unwrap();
        assert_eq!(parsed.proxies.len(), 1);
        let proxy = &parsed.proxies[0];
        assert_eq!(proxy.proxy_type, ProxyType::Stcp);
        assert_eq!(proxy.role.as_deref(), Some("visitor"));
        assert_eq!(proxy.server_name.as_deref(), Some("secret_ssh"));
        assert_eq!(proxy.local_port, 9001);
        assert_eq!(proxy.secret_key.as_deref(), Some("shared-key"));
    }
}
