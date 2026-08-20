use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

/// App-pinned stable frpc version used for "follow recommended" and official release badges.
pub const RECOMMENDED_FRPC_VERSION: &str = "0.70.1";

pub fn normalize_frpc_version(version: &str) -> &str {
    version.trim().trim_start_matches('v')
}

pub fn is_recommended_frpc_version(version: &str) -> bool {
    normalize_frpc_version(version) == RECOMMENDED_FRPC_VERSION
}

pub fn is_recommended_runtime(
    source: &crate::domain::runtime::RuntimeSource,
    version: &str,
) -> bool {
    match source {
        crate::domain::runtime::RuntimeSource::Bundled => true,
        crate::domain::runtime::RuntimeSource::Official => is_recommended_frpc_version(version),
        crate::domain::runtime::RuntimeSource::Custom => false,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HostTarget {
    pub platform: String,
    pub architecture: String,
    pub asset_suffix: String,
}

pub fn current_host_target() -> AppResult<HostTarget> {
    let platform = match std::env::consts::OS {
        "macos" => "darwin",
        "windows" => "windows",
        "linux" => "linux",
        other => {
            return Err(AppError::Validation(format!(
                "unsupported operating system for official frpc downloads: {other}"
            )))
        }
    };

    let architecture = match std::env::consts::ARCH {
        "aarch64" => "arm64",
        "x86_64" => "amd64",
        other => {
            return Err(AppError::Validation(format!(
                "unsupported architecture for official frpc downloads: {other}"
            )))
        }
    };

    Ok(HostTarget {
        platform: platform.to_string(),
        architecture: architecture.to_string(),
        asset_suffix: format!("{platform}_{architecture}"),
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfficialReleaseAsset {
    pub name: String,
    pub download_url: String,
    pub size: u64,
    pub content_type: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfficialRelease {
    pub version: String,
    pub tag_name: String,
    pub published_at: Option<String>,
    pub prerelease: bool,
    pub compatible: bool,
    pub installed: bool,
    pub recommended: bool,
    pub latest: bool,
    pub asset_name: Option<String>,
    pub download_url: Option<String>,
    pub size: Option<u64>,
    pub checksum_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfficialCatalog {
    pub host: HostTarget,
    pub releases: Vec<OfficialRelease>,
    pub fetched_at: String,
    pub recommended_version: String,
    pub recommended_fallback: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadOfficialRequest {
    pub version: String,
}
