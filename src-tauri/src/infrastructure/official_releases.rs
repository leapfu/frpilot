use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};

use flate2::read::GzDecoder;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tar::Archive;

use crate::domain::official::{
    current_host_target, is_recommended_frpc_version, OfficialCatalog, OfficialRelease,
    OfficialReleaseAsset, RECOMMENDED_FRPC_VERSION,
};
use crate::domain::runtime::{
    RuntimeProbeRequest, RuntimeRecord, RuntimeSource, VerificationState,
};
use crate::error::{AppError, AppResult};
use crate::frpc::runtime_probe;
use crate::i18n::{t, Locale};
use crate::infrastructure::database::{runtime_repo, Database};
use crate::infrastructure::paths;
use crate::infrastructure::time::now_rfc3339;

const GITHUB_RELEASES_URL: &str = "https://api.github.com/repos/fatedier/frp/releases?per_page=30";
const GITHUB_DOWNLOAD_PREFIX: &str = "https://github.com/fatedier/frp/releases/download/";
const USER_AGENT: &str = concat!("frpilot/", env!("CARGO_PKG_VERSION"));
const CONNECT_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);
const CATALOG_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(20);
const DOWNLOAD_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(120);

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    published_at: Option<String>,
    prerelease: bool,
    draft: bool,
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Deserialize)]
struct GithubAsset {
    name: String,
    size: u64,
    content_type: Option<String>,
    browser_download_url: String,
}

pub fn official_installed_versions(db: &Database) -> AppResult<Vec<String>> {
    let installed = runtime_repo::list(db.connection())?;
    Ok(installed
        .into_iter()
        .filter(|item| item.source == RuntimeSource::Official)
        .map(|item| item.version)
        .collect())
}

pub fn list_official_catalog(
    installed_versions: &[String],
    locale: Locale,
) -> AppResult<OfficialCatalog> {
    let host = current_host_target()?;

    let client = http_client(CATALOG_TIMEOUT)?;
    let response = client
        .get(GITHUB_RELEASES_URL)
        .header("Accept", "application/vnd.github+json")
        .send()
        .map_err(|_| github_error(locale, "runtime.github_list_failed"))?
        .error_for_status()
        .map_err(|_| github_error(locale, "runtime.github_list_failed"))?;

    let github_releases: Vec<GithubRelease> = response
        .json()
        .map_err(|_| github_error(locale, "runtime.github_list_failed"))?;
    let mut releases = Vec::new();

    for release in github_releases
        .into_iter()
        .filter(|item| !item.draft && !item.prerelease)
    {
        let version = release.tag_name.trim_start_matches('v').to_string();
        let checksum_url = release
            .assets
            .iter()
            .find(|asset| asset.name == "frp_sha256_checksums.txt")
            .map(|asset| asset.browser_download_url.clone());

        let matched = find_compatible_asset(&release.assets, &host.asset_suffix, &version);
        let installed_flag = installed_versions.iter().any(|item| item == &version);

        releases.push(OfficialRelease {
            recommended: is_recommended_frpc_version(&version),
            latest: false,
            compatible: matched.is_some(),
            installed: installed_flag,
            asset_name: matched.as_ref().map(|asset| asset.name.clone()),
            download_url: matched.as_ref().map(|asset| asset.download_url.clone()),
            size: matched.as_ref().map(|asset| asset.size),
            checksum_url,
            version,
            tag_name: release.tag_name,
            published_at: release.published_at,
            prerelease: release.prerelease,
        });
    }

    let mut recommended_fallback = false;
    if !releases
        .iter()
        .any(|item| item.recommended && item.compatible)
    {
        if let Some(first) = releases.iter_mut().find(|item| item.compatible) {
            first.recommended = true;
            recommended_fallback = true;
        }
    }

    let mut marked_latest = false;
    for release in releases.iter_mut() {
        if release.compatible && !marked_latest {
            release.latest = true;
            marked_latest = true;
        }
    }

    releases.sort_by(|left, right| {
        let left_priority = i32::from(left.recommended && left.compatible);
        let right_priority = i32::from(right.recommended && right.compatible);
        right_priority.cmp(&left_priority)
    });

    Ok(OfficialCatalog {
        host,
        releases,
        fetched_at: now_rfc3339(),
        recommended_version: RECOMMENDED_FRPC_VERSION.to_string(),
        recommended_fallback,
    })
}

pub fn materialize_official_runtime(
    app_data_dir: &Path,
    version: &str,
    installed_versions: &[String],
    locale: Locale,
) -> AppResult<RuntimeRecord> {
    let version = version.trim().trim_start_matches('v');
    if version.is_empty() {
        return Err(AppError::Validation("version is required".into()));
    }

    let host = current_host_target()?;
    let runtime_id = format!(
        "official-{}-{}-{}",
        version, host.platform, host.architecture
    );

    let catalog = list_official_catalog(installed_versions, locale)?;
    let release = catalog
        .releases
        .into_iter()
        .find(|item| item.version == version)
        .ok_or_else(|| AppError::NotFound(format!("official release not found: {version}")))?;

    if !release.compatible {
        return Err(AppError::Validation(format!(
            "no compatible frpc package for {}/{}",
            host.platform, host.architecture
        )));
    }

    let download_url = release
        .download_url
        .ok_or_else(|| AppError::Validation("missing download URL".into()))?;
    ensure_official_download_url(&download_url)?;

    let asset_name = release
        .asset_name
        .ok_or_else(|| AppError::Validation("missing asset name".into()))?;

    let temp_dir = app_data_dir
        .join("temp")
        .join(format!("download-{runtime_id}"));
    if temp_dir.exists() {
        fs::remove_dir_all(&temp_dir).map_err(io_error)?;
    }
    fs::create_dir_all(&temp_dir).map_err(io_error)?;

    let archive_path = temp_dir.join(&asset_name);
    download_file(&download_url, &archive_path, locale)?;

    if let Some(checksum_url) = release.checksum_url.as_ref() {
        ensure_official_download_url(checksum_url)?;
        let expected = fetch_checksum(checksum_url, &asset_name, locale)?;
        let actual = sha256_file(&archive_path)?;
        if !actual.eq_ignore_ascii_case(&expected) {
            let _ = fs::remove_dir_all(&temp_dir);
            return Err(AppError::Validation(format!(
                "SHA-256 mismatch for {asset_name}: expected {expected}, got {actual}"
            )));
        }
    }

    let extract_dir = temp_dir.join("extract");
    fs::create_dir_all(&extract_dir).map_err(io_error)?;
    extract_archive(&archive_path, &extract_dir)?;

    let binary_name = if cfg!(windows) { "frpc.exe" } else { "frpc" };
    let extracted_binary = find_file_named(&extract_dir, binary_name)?
        .ok_or_else(|| AppError::Validation(format!("archive does not contain {binary_name}")))?;

    let probe = runtime_probe::probe(
        RuntimeProbeRequest {
            path: extracted_binary.to_string_lossy().to_string(),
        },
        locale,
    );
    if !probe.valid {
        let _ = fs::remove_dir_all(&temp_dir);
        return Err(AppError::Validation(
            probe
                .error
                .unwrap_or_else(|| "downloaded frpc failed version probe".into()),
        ));
    }

    let target_dir = paths::runtimes_dir(app_data_dir).join(&runtime_id);
    if target_dir.exists() {
        fs::remove_dir_all(&target_dir).map_err(io_error)?;
    }
    fs::create_dir_all(&target_dir).map_err(io_error)?;

    let target_path = target_dir.join(binary_name);
    fs::copy(&extracted_binary, &target_path).map_err(io_error)?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut permissions = fs::metadata(&target_path).map_err(io_error)?.permissions();
        permissions.set_mode(0o755);
        fs::set_permissions(&target_path, permissions).map_err(io_error)?;
    }

    let binary_sha = sha256_file(&target_path)?;
    let size_bytes = fs::metadata(&target_path)
        .map(|meta| meta.len())
        .unwrap_or(0);
    let now = now_rfc3339();
    let runtime = RuntimeRecord {
        id: runtime_id,
        version: version.to_string(),
        source: RuntimeSource::Official,
        platform: host.platform,
        architecture: host.architecture,
        managed_path: target_path.to_string_lossy().to_string(),
        sha256: Some(binary_sha),
        verification_state: VerificationState::Verified,
        verification_error: None,
        capabilities_key: "conservative".into(),
        raw_version_output: Some(probe.raw_version_output),
        size_bytes,
        installed_at: now.clone(),
        last_checked_at: now,
    };

    let _ = fs::remove_dir_all(&temp_dir);
    Ok(runtime)
}

fn find_compatible_asset(
    assets: &[GithubAsset],
    asset_suffix: &str,
    version: &str,
) -> Option<OfficialReleaseAsset> {
    let tar_name = format!("frp_{version}_{asset_suffix}.tar.gz");
    let zip_name = format!("frp_{version}_{asset_suffix}.zip");

    assets
        .iter()
        .find(|asset| asset.name == tar_name || asset.name == zip_name)
        .map(|asset| OfficialReleaseAsset {
            name: asset.name.clone(),
            download_url: asset.browser_download_url.clone(),
            size: asset.size,
            content_type: asset.content_type.clone(),
        })
}

fn ensure_official_download_url(url: &str) -> AppResult<()> {
    if !url.starts_with(GITHUB_DOWNLOAD_PREFIX) {
        return Err(AppError::Validation(
            "refusing to download from non-official URL".into(),
        ));
    }
    Ok(())
}

fn http_client(timeout: std::time::Duration) -> AppResult<reqwest::blocking::Client> {
    reqwest::blocking::Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(CONNECT_TIMEOUT)
        .timeout(timeout)
        .build()
        .map_err(http_error)
}

fn download_file(url: &str, destination: &Path, locale: Locale) -> AppResult<()> {
    let client = http_client(DOWNLOAD_TIMEOUT)?;
    let mut response = client
        .get(url)
        .send()
        .map_err(|_| github_error(locale, "runtime.github_download_failed"))?
        .error_for_status()
        .map_err(|_| github_error(locale, "runtime.github_download_failed"))?;

    let mut file = File::create(destination).map_err(io_error)?;
    std::io::copy(&mut response, &mut file).map_err(io_error)?;
    Ok(())
}

fn fetch_checksum(checksum_url: &str, asset_name: &str, locale: Locale) -> AppResult<String> {
    let client = http_client(DOWNLOAD_TIMEOUT)?;
    let body = client
        .get(checksum_url)
        .send()
        .map_err(|_| github_error(locale, "runtime.github_download_failed"))?
        .error_for_status()
        .map_err(|_| github_error(locale, "runtime.github_download_failed"))?
        .text()
        .map_err(|_| github_error(locale, "runtime.github_download_failed"))?;

    for line in body.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let mut parts = line.split_whitespace();
        let hash = parts.next().unwrap_or_default();
        let name = parts.next().unwrap_or_default();
        if name == asset_name {
            return Ok(hash.to_string());
        }
    }

    Err(AppError::NotFound(format!(
        "checksum not found for asset: {asset_name}"
    )))
}

fn sha256_file(path: &Path) -> AppResult<String> {
    let mut file = File::open(path).map_err(io_error)?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 8192];
    loop {
        let read = file.read(&mut buffer).map_err(io_error)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hex::encode(hasher.finalize()))
}

fn extract_archive(archive_path: &Path, destination: &Path) -> AppResult<()> {
    let name = archive_path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    if name.ends_with(".tar.gz") || name.ends_with(".tgz") {
        let file = File::open(archive_path).map_err(io_error)?;
        let decoder = GzDecoder::new(file);
        let mut archive = Archive::new(decoder);
        archive.unpack(destination).map_err(io_error)?;
        return Ok(());
    }

    if name.ends_with(".zip") {
        let file = File::open(archive_path).map_err(io_error)?;
        let mut archive = zip::ZipArchive::new(file)
            .map_err(|error| AppError::Internal(format!("failed to read zip archive: {error}")))?;
        for index in 0..archive.len() {
            let mut entry = archive.by_index(index).map_err(|error| {
                AppError::Internal(format!("failed to read zip entry: {error}"))
            })?;
            let out_path = destination.join(entry.mangled_name());
            if entry.is_dir() {
                fs::create_dir_all(&out_path).map_err(io_error)?;
            } else {
                if let Some(parent) = out_path.parent() {
                    fs::create_dir_all(parent).map_err(io_error)?;
                }
                let mut outfile = File::create(&out_path).map_err(io_error)?;
                std::io::copy(&mut entry, &mut outfile).map_err(io_error)?;
            }
        }
        return Ok(());
    }

    Err(AppError::Validation(format!(
        "unsupported archive format: {name}"
    )))
}

fn find_file_named(root: &Path, file_name: &str) -> AppResult<Option<PathBuf>> {
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for entry in fs::read_dir(&dir).map_err(io_error)? {
            let entry = entry.map_err(io_error)?;
            let path = entry.path();
            if path.is_dir() {
                stack.push(path);
            } else if path
                .file_name()
                .and_then(|value| value.to_str())
                .is_some_and(|name| name == file_name)
            {
                return Ok(Some(path));
            }
        }
    }
    Ok(None)
}

fn github_error(locale: Locale, key: &str) -> AppError {
    AppError::Internal(t(locale, key).into())
}

fn http_error(error: impl ToString) -> AppError {
    AppError::Internal(format!("network error: {}", error.to_string()))
}

fn io_error(error: std::io::Error) -> AppError {
    AppError::Internal(format!("filesystem error: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_target_is_supported_on_this_machine() {
        let host = current_host_target().unwrap();
        assert!(!host.asset_suffix.is_empty());
        assert!(host.asset_suffix.contains('_'));
    }

    #[test]
    fn rejects_non_official_urls() {
        let error = ensure_official_download_url("https://evil.example/frpc.tar.gz").unwrap_err();
        assert!(matches!(error, AppError::Validation(_)));
    }

    #[test]
    fn catalog_times_out_sooner_than_download() {
        assert_eq!(CATALOG_TIMEOUT.as_secs(), 20);
        assert_eq!(CONNECT_TIMEOUT.as_secs(), 10);
        assert!(DOWNLOAD_TIMEOUT > CATALOG_TIMEOUT);
    }
}
