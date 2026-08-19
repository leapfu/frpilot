use serde::{Deserialize, Serialize};

use crate::domain::profile::{RuntimePolicy, ServerProfile};
use crate::domain::proxy::{ProxyRecord, ProxyType};
use crate::domain::runtime::RuntimeRecord;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TunnelSummaryView {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub proxy_type: String,
    pub local_address: String,
    pub public_address: String,
    pub state: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSummaryView {
    pub id: String,
    pub name: String,
    pub address: String,
    pub runtime_version: String,
    pub runtime_source: String,
    pub state: String,
    pub uptime: Option<String>,
    pub latency: Option<u32>,
    pub last_error: Option<String>,
    pub tunnels: Vec<TunnelSummaryView>,
    pub has_credential: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeSummaryView {
    pub id: String,
    pub version: String,
    pub source: String,
    pub platform: String,
    pub architecture: String,
    pub verified: bool,
    pub recommended: bool,
    pub profile_count: u32,
    pub size: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigPreview {
    pub profile_id: String,
    pub content: String,
    pub redacted: bool,
    pub proxy_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigVerifyResult {
    pub valid: bool,
    pub profile_id: String,
    pub runtime_id: String,
    pub runtime_version: String,
    pub config_path: Option<String>,
    pub config_revision: Option<u32>,
    pub sha256: Option<String>,
    pub message: String,
    pub raw_output: String,
    #[serde(default)]
    pub backup_created: bool,
}

pub fn profile_summary(
    profile: &ServerProfile,
    proxies: &[ProxyRecord],
    runtime: Option<&RuntimeRecord>,
) -> ProfileSummaryView {
    let runtime_version = runtime
        .map(|item| item.version.clone())
        .unwrap_or_else(|| "未选择".into());
    let runtime_source = match profile.runtime_policy {
        RuntimePolicy::Recommended => "跟随推荐".into(),
        RuntimePolicy::Pinned => runtime
            .map(|item| match item.source.as_str() {
                "bundled" => "内置推荐".into(),
                "official" => "固定官方版本".into(),
                "custom" => "自定义版本".into(),
                other => other.to_string(),
            })
            .unwrap_or_else(|| "固定版本".into()),
    };

    ProfileSummaryView {
        id: profile.id.clone(),
        name: profile.name.clone(),
        address: format!("{}:{}", profile.server_addr, profile.server_port),
        runtime_version,
        runtime_source,
        state: "stopped".into(),
        uptime: None,
        latency: None,
        last_error: None,
        has_credential: profile.credential_id.is_some(),
        tunnels: proxies
            .iter()
            .filter(|proxy| proxy.enabled)
            .map(tunnel_summary)
            .collect(),
    }
}

fn tunnel_summary(proxy: &ProxyRecord) -> TunnelSummaryView {
    let public_address = if proxy.proxy_type.requires_remote_port() {
        proxy
            .options
            .get("remotePort")
            .and_then(|value| value.as_u64())
            .map(|port| format!(":{port}"))
            .unwrap_or_else(|| "—".into())
    } else {
        let custom = proxy
            .options
            .get("customDomains")
            .and_then(|value| value.as_array())
            .and_then(|items| items.first())
            .and_then(|value| value.as_str())
            .map(|domain| domain.to_string());
        let subdomain = proxy
            .options
            .get("subdomain")
            .and_then(|value| value.as_str())
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty());
        custom
            .or_else(|| subdomain.map(|value| format!("{value}.*")))
            .unwrap_or_else(|| "—".into())
    };

    TunnelSummaryView {
        id: proxy.id.clone(),
        name: proxy.name.clone(),
        proxy_type: match proxy.proxy_type {
            ProxyType::Tcp => "TCP".into(),
            ProxyType::Udp => "UDP".into(),
            ProxyType::Http => "HTTP".into(),
            ProxyType::Https => "HTTPS".into(),
        },
        local_address: format!("{}:{}", proxy.local_ip, proxy.local_port),
        public_address,
        state: "offline".into(),
    }
}

pub fn runtime_summary(
    runtime: &RuntimeRecord,
    profile_count: u32,
    size_bytes: u64,
) -> RuntimeSummaryView {
    RuntimeSummaryView {
        id: runtime.id.clone(),
        version: runtime.version.clone(),
        source: runtime.source.as_str().to_string(),
        platform: runtime.platform.clone(),
        architecture: runtime.architecture.clone(),
        verified: runtime.verification_state.as_str() == "verified",
        recommended: matches!(
            runtime.source,
            crate::domain::runtime::RuntimeSource::Bundled
        ) || (matches!(
            runtime.source,
            crate::domain::runtime::RuntimeSource::Official
        ) && runtime.version == "0.70.1"),
        profile_count,
        size: format_size(size_bytes),
        size_bytes,
    }
}

fn format_size(bytes: u64) -> String {
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    let value = bytes as f64;
    if value >= MB {
        format!("{:.1} MB", value / MB)
    } else if value >= KB {
        format!("{:.1} KB", value / KB)
    } else if bytes == 0 {
        "—".into()
    } else {
        format!("{bytes} B")
    }
}
