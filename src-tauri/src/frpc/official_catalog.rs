use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::frpc::platform::{detect_host_target, HostTarget};

const GITHUB_RELEASES_URL: &str = "https://api.github.com/repos/fatedier/frp/releases?per_page=30";
const USER_AGENT: &str = concat!("frpc-desktop/", env!("CARGO_PKG_VERSION"));

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfficialReleaseAsset {
    pub version: String,
    pub tag_name: String,
    pub name: String,
    pub published_at: Option<String>,
    pub download_url: String,
    pub checksum_url: Option<String>,
    pub size_bytes: u64,
    pub platform: String,
    pub architecture: String,
    pub recommended: bool,
    pub installed: bool,
}

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    name: Option<String>,
    draft: bool,
    prerelease: bool,
    published_at: Option<String>,
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Deserialize)]
struct GithubAsset {
    name: String,
    size: u64,
    browser_download_url: String,
}

pub fn list_official_releases(installed_ids: &[String]) -> AppResult<Vec<OfficialReleaseAsset>> {
    let target = detect_host_target();
    let client = http_client()?;
    let releases: Vec<GithubRelease> = client
        .get(GITHUB_RELEASES_URL)
        .send()
        .map_err(network_error)?
        .error_for_status()
        .map_err(network_error)?
        .json()
        .map_err(network_error)?;

    let mut matched = Vec::new();
    let mut recommended_assigned = false;

    for release in releases {
        if release.draft || release.prerelease {
            continue;
        }

        let version = release.tag_name.trim_start_matches('v').to_string();
        let asset_name = format!(
            "frp_{}_{}.{}",
            version, target.asset_suffix, target.archive_extension
        );

        let Some(asset) = release.assets.iter().find(|item| item.name == asset_name) else {
            continue;
        };

        if !is_allowed_download_url(&asset.browser_download_url) {
            continue;
        }

        let checksum_url = release
            .assets
            .iter()
            .find(|item| item.name == "frp_sha256_checksums.txt")
            .map(|item| item.browser_download_url.clone())
            .filter(|url| is_allowed_download_url(url));

        let runtime_id = crate::frpc::platform::official_runtime_id(&version, &target);
        let recommended = !recommended_assigned;
        if recommended {
            recommended_assigned = true;
        }

        matched.push(OfficialReleaseAsset {
            version: version.clone(),
            tag_name: release.tag_name.clone(),
            name: release.name.unwrap_or_else(|| release.tag_name.clone()),
            published_at: release.published_at.clone(),
            download_url: asset.browser_download_url.clone(),
            checksum_url,
            size_bytes: asset.size,
            platform: target.platform.clone(),
            architecture: target.architecture.clone(),
            recommended,
            installed: installed_ids.iter().any(|id| id == &runtime_id),
        });
    }

    Ok(matched)
}

pub fn host_target() -> HostTarget {
    detect_host_target()
}

pub fn http_client() -> AppResult<reqwest::blocking::Client> {
    reqwest::blocking::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(network_error)
}

pub fn is_allowed_download_url(url: &str) -> bool {
    url.starts_with("https://github.com/fatedier/frp/releases/download/")
}

fn network_error(error: impl std::fmt::Display) -> AppError {
    AppError::Internal(format!("failed to reach official frp repository: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_allows_official_github_urls() {
        assert!(is_allowed_download_url(
            "https://github.com/fatedier/frp/releases/download/v0.70.1/frp_0.70.1_darwin_arm64.tar.gz"
        ));
        assert!(!is_allowed_download_url(
            "https://evil.example/frp_0.70.1_darwin_arm64.tar.gz"
        ));
    }
}
