use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RuntimePolicy {
    Recommended,
    Pinned,
}

impl RuntimePolicy {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Recommended => "recommended",
            Self::Pinned => "pinned",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "recommended" => Some(Self::Recommended),
            "pinned" => Some(Self::Pinned),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerProfile {
    pub id: String,
    pub name: String,
    pub server_addr: String,
    pub server_port: u16,
    pub auth_type: String,
    pub credential_id: Option<String>,
    pub runtime_policy: RuntimePolicy,
    pub runtime_id: Option<String>,
    pub auto_start: bool,
    pub start_delay_seconds: u32,
    pub connect_timeout_seconds: u32,
    pub reconnect_enabled: bool,
    pub note: Option<String>,
    pub config_revision: u32,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProfileRequest {
    pub name: String,
    pub server_addr: String,
    pub server_port: u16,
    #[serde(default)]
    pub token: Option<String>,
    #[serde(default = "default_runtime_policy")]
    pub runtime_policy: RuntimePolicy,
    pub runtime_id: Option<String>,
    #[serde(default)]
    pub auto_start: bool,
    #[serde(default)]
    pub start_delay_seconds: u32,
    #[serde(default = "default_connect_timeout")]
    pub connect_timeout_seconds: u32,
    #[serde(default = "default_true")]
    pub reconnect_enabled: bool,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProfileRequest {
    pub name: Option<String>,
    pub server_addr: Option<String>,
    pub server_port: Option<u16>,
    pub runtime_policy: Option<RuntimePolicy>,
    pub runtime_id: Option<Option<String>>,
    pub auto_start: Option<bool>,
    pub start_delay_seconds: Option<u32>,
    pub connect_timeout_seconds: Option<u32>,
    pub reconnect_enabled: Option<bool>,
    pub note: Option<Option<String>>,
    pub credential_id: Option<Option<String>>,
}

fn default_runtime_policy() -> RuntimePolicy {
    RuntimePolicy::Recommended
}

fn default_connect_timeout() -> u32 {
    10
}

fn default_true() -> bool {
    true
}
