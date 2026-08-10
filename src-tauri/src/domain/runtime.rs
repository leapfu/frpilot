use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeProbeRequest {
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeProbeResult {
    pub path: String,
    pub version: String,
    pub raw_version_output: String,
    pub platform: String,
    pub architecture: String,
    pub valid: bool,
    pub error: Option<String>,
}

impl RuntimeProbeResult {
    pub fn failure(path: String, error: impl Into<String>) -> Self {
        Self {
            path,
            version: "unknown".to_string(),
            raw_version_output: String::new(),
            platform: std::env::consts::OS.to_string(),
            architecture: std::env::consts::ARCH.to_string(),
            valid: false,
            error: Some(error.into()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RuntimeSource {
    Bundled,
    Official,
    Custom,
}

impl RuntimeSource {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Bundled => "bundled",
            Self::Official => "official",
            Self::Custom => "custom",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "bundled" => Some(Self::Bundled),
            "official" => Some(Self::Official),
            "custom" => Some(Self::Custom),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum VerificationState {
    Pending,
    Verified,
    Failed,
}

impl VerificationState {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Verified => "verified",
            Self::Failed => "failed",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "pending" => Some(Self::Pending),
            "verified" => Some(Self::Verified),
            "failed" => Some(Self::Failed),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeRecord {
    pub id: String,
    pub version: String,
    pub source: RuntimeSource,
    pub platform: String,
    pub architecture: String,
    pub managed_path: String,
    pub sha256: Option<String>,
    pub verification_state: VerificationState,
    pub verification_error: Option<String>,
    pub capabilities_key: String,
    pub raw_version_output: Option<String>,
    pub size_bytes: u64,
    pub installed_at: String,
    pub last_checked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredSystemRuntime {
    pub path: String,
    pub version: String,
    pub platform: String,
    pub architecture: String,
    pub source_hint: String,
    pub already_imported: bool,
    pub sha256: Option<String>,
}
