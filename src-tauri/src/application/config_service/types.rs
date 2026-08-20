use serde::{Deserialize, Serialize};

use crate::domain::profile::{RuntimePolicy, ServerProfile};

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

#[derive(Debug)]
pub struct VerifyDraft {
    pub profile_id: String,
    pub profile: ServerProfile,
    pub runtime_id: String,
    pub runtime_version: String,
    pub runtime_path: std::path::PathBuf,
    pub temp_path: std::path::PathBuf,
    pub content: String,
}
