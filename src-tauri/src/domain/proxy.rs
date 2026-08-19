use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ProxyType {
    Tcp,
    Udp,
    Http,
    Https,
    Stcp,
    Xtcp,
}

impl ProxyType {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Tcp => "tcp",
            Self::Udp => "udp",
            Self::Http => "http",
            Self::Https => "https",
            Self::Stcp => "stcp",
            Self::Xtcp => "xtcp",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "tcp" => Some(Self::Tcp),
            "udp" => Some(Self::Udp),
            "http" => Some(Self::Http),
            "https" => Some(Self::Https),
            "stcp" => Some(Self::Stcp),
            "xtcp" => Some(Self::Xtcp),
            _ => None,
        }
    }

    pub fn requires_remote_port(&self) -> bool {
        matches!(self, Self::Tcp | Self::Udp)
    }

    pub fn requires_http_routing(&self) -> bool {
        matches!(self, Self::Http | Self::Https)
    }

    pub fn requires_secret_key(&self) -> bool {
        matches!(self, Self::Stcp | Self::Xtcp)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PortOptions {
    pub remote_port: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DomainOptions {
    #[serde(default)]
    pub custom_domains: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subdomain: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub locations: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SecretProxyOptions {
    pub secret_key: String,
    /// `server` exposes a local service; `visitor` binds locally to reach a remote STCP/XTCP.
    #[serde(default = "default_secret_role")]
    pub role: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub server_name: Option<String>,
}

fn default_secret_role() -> String {
    "server".into()
}

impl SecretProxyOptions {
    pub fn is_visitor(&self) -> bool {
        self.role.eq_ignore_ascii_case("visitor")
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyRecord {
    pub id: String,
    pub profile_id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub proxy_type: ProxyType,
    pub enabled: bool,
    pub local_ip: String,
    pub local_port: u16,
    pub options: serde_json::Value,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProxyRequest {
    pub profile_id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub proxy_type: ProxyType,
    #[serde(default = "default_local_ip")]
    pub local_ip: String,
    pub local_port: u16,
    pub remote_port: Option<u16>,
    #[serde(default)]
    pub custom_domains: Option<Vec<String>>,
    #[serde(default)]
    pub subdomain: Option<String>,
    #[serde(default)]
    pub locations: Option<Vec<String>>,
    #[serde(default)]
    pub secret_key: Option<String>,
    #[serde(default)]
    pub role: Option<String>,
    #[serde(default)]
    pub server_name: Option<String>,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProxyRequest {
    pub name: Option<String>,
    pub local_ip: Option<String>,
    pub local_port: Option<u16>,
    pub remote_port: Option<u16>,
    pub custom_domains: Option<Vec<String>>,
    pub subdomain: Option<String>,
    pub locations: Option<Vec<String>>,
    pub secret_key: Option<String>,
    pub role: Option<String>,
    pub server_name: Option<String>,
    pub enabled: Option<bool>,
}

fn default_local_ip() -> String {
    "127.0.0.1".to_string()
}

fn default_true() -> bool {
    true
}
