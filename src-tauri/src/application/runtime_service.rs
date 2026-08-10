use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::domain::official::{DownloadOfficialRequest, OfficialCatalog};
use crate::domain::runtime::{
    DiscoveredSystemRuntime, RuntimeProbeRequest, RuntimeRecord, RuntimeSource,
    VerificationState,
};
use crate::domain::views::{runtime_summary, RuntimeSummaryView};
use crate::error::{AppError, AppResult};
use crate::frpc::{process_manager::ProcessRegistry, runtime_discover, runtime_probe};
use crate::infrastructure::database::{runtime_repo, Database};
use crate::infrastructure::official_releases;
use crate::infrastructure::paths;
use crate::infrastructure::time::now_rfc3339;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeReferrer {
    pub profile_id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupUnusedRuntimesResult {
    pub deleted: Vec<String>,
    pub freed_bytes: u64,
    pub message: String,
}

pub fn list_runtime_summaries(db: &Database) -> AppResult<Vec<RuntimeSummaryView>> {
    let runtimes = runtime_repo::list(db.connection())?;
    let mut summaries = Vec::with_capacity(runtimes.len());
    for runtime in runtimes {
        let count = runtime_repo::count_profiles(db.connection(), &runtime.id)?;
        summaries.push(runtime_summary(&runtime, count, runtime.size_bytes));
    }
    Ok(summaries)
}

pub fn backfill_runtime_sizes(db: &Database) -> AppResult<()> {
    let runtimes = runtime_repo::list(db.connection())?;
    for runtime in runtimes {
        if runtime.size_bytes > 0 {
            continue;
        }
        let size_bytes = directory_size(Path::new(&runtime.managed_path));
        if size_bytes > 0 {
            runtime_repo::update_size_bytes(db.connection(), &runtime.id, size_bytes)?;
        }
    }
    Ok(())
}

pub fn ensure_initial_runtime(db: &Database, app_data_dir: &Path) -> AppResult<()> {
    if !runtime_repo::list(db.connection())?.is_empty() {
        return Ok(());
    }

    let discovered = discover_system_runtimes(db)?;
    let Some(candidate) = discovered.into_iter().find(|item| !item.already_imported) else {
        return Ok(());
    };

    match import_custom_runtime(db, app_data_dir, &candidate.path) {
        Ok(runtime) => {
            eprintln!(
                "seeded initial frpc runtime {} ({}) from {}",
                runtime.version, runtime.id, candidate.path
            );
        }
        Err(error) => {
            eprintln!("failed to seed initial frpc runtime from {}: {error}", candidate.path);
        }
    }
    Ok(())
}

pub fn list_runtime_referrers(db: &Database, runtime_id: &str) -> AppResult<Vec<RuntimeReferrer>> {
    let _ = runtime_repo::get(db.connection(), runtime_id)?
        .ok_or_else(|| AppError::NotFound(format!("runtime not found: {runtime_id}")))?;
    Ok(runtime_repo::list_profile_names(db.connection(), runtime_id)?
        .into_iter()
        .map(|(profile_id, name)| RuntimeReferrer { profile_id, name })
        .collect())
}

pub fn delete_runtime(
    db: &Database,
    processes: &Arc<ProcessRegistry>,
    runtime_id: &str,
) -> AppResult<()> {
    let runtime = runtime_repo::get(db.connection(), runtime_id)?
        .ok_or_else(|| AppError::NotFound(format!("runtime not found: {runtime_id}")))?;

    if matches!(runtime.source, RuntimeSource::Bundled) {
        return Err(AppError::Validation("bundled runtime cannot be deleted".into()));
    }

    let referrers = runtime_repo::list_profile_names(db.connection(), runtime_id)?;
    if !referrers.is_empty() {
        let names = referrers
            .iter()
            .map(|(_, name)| name.as_str())
            .collect::<Vec<_>>()
            .join(", ");
        return Err(AppError::Conflict(format!(
            "runtime is still referenced by: {names}"
        )));
    }

    if processes.is_runtime_in_use(runtime_id) {
        return Err(AppError::Conflict(
            "runtime is currently used by a running connection".into(),
        ));
    }

    remove_managed_files(&runtime.managed_path)?;
    runtime_repo::delete(db.connection(), runtime_id)?;
    Ok(())
}

pub fn cleanup_unused_runtimes(
    db: &Database,
    processes: &Arc<ProcessRegistry>,
) -> AppResult<CleanupUnusedRuntimesResult> {
    let runtimes = runtime_repo::list(db.connection())?;
    let mut deleted = Vec::new();
    let mut freed_bytes = 0u64;

    for runtime in runtimes {
        if matches!(runtime.source, RuntimeSource::Bundled) {
            continue;
        }
        let count = runtime_repo::count_profiles(db.connection(), &runtime.id)?;
        if count > 0 || processes.is_runtime_in_use(&runtime.id) {
            continue;
        }
        let size = if runtime.size_bytes > 0 {
            runtime.size_bytes
        } else {
            directory_size(Path::new(&runtime.managed_path))
        };
        remove_managed_files(&runtime.managed_path)?;
        runtime_repo::delete(db.connection(), &runtime.id)?;
        deleted.push(format!("{} ({})", runtime.version, runtime.id));
        freed_bytes = freed_bytes.saturating_add(size);
    }

    Ok(CleanupUnusedRuntimesResult {
        message: if deleted.is_empty() {
            "没有可清理的未使用运行时".into()
        } else {
            format!("已清理 {} 个未使用运行时", deleted.len())
        },
        deleted,
        freed_bytes,
    })
}

pub fn discover_system_runtimes(db: &Database) -> AppResult<Vec<DiscoveredSystemRuntime>> {
    let installed = runtime_repo::list(db.connection())?;
    Ok(runtime_discover::discover_system_runtimes(&installed))
}

pub fn discover_runtimes_in_folder(
    db: &Database,
    folder: &str,
) -> AppResult<Vec<DiscoveredSystemRuntime>> {
    let installed = runtime_repo::list(db.connection())?;
    let path = std::path::Path::new(folder.trim());
    if folder.trim().is_empty() || !path.is_dir() {
        return Err(AppError::Validation(
            "请选择有效的文件夹路径".into(),
        ));
    }
    Ok(runtime_discover::discover_runtimes_in_folder(
        &installed,
        path,
    ))
}

pub fn list_official_catalog(db: &Database) -> AppResult<OfficialCatalog> {
    official_releases::list_official_catalog(db)
}

pub fn download_official_runtime(
    db: &Database,
    app_data_dir: &Path,
    request: DownloadOfficialRequest,
) -> AppResult<RuntimeRecord> {
    official_releases::download_official_runtime(db, app_data_dir, &request.version)
}

pub fn resolve_runtime_for_profile(
    db: &Database,
    runtime_policy: &crate::domain::profile::RuntimePolicy,
    runtime_id: &Option<String>,
) -> AppResult<RuntimeRecord> {
    match runtime_policy {
        crate::domain::profile::RuntimePolicy::Pinned => {
            let id = runtime_id.as_ref().ok_or_else(|| {
                AppError::Validation("runtimeId is required when runtimePolicy is pinned".into())
            })?;
            runtime_repo::get(db.connection(), id)?
                .ok_or_else(|| AppError::NotFound(format!("runtime not found: {id}")))
        }
        crate::domain::profile::RuntimePolicy::Recommended => {
            if let Some(id) = runtime_id {
                if let Some(runtime) = runtime_repo::get(db.connection(), id)? {
                    return Ok(runtime);
                }
            }
            runtime_repo::find_recommended(db.connection())?.ok_or_else(|| {
                AppError::NotFound(
                    "no recommended frpc runtime installed; download or import one first".into(),
                )
            })
        }
    }
}

pub fn import_custom_runtime(
    db: &Database,
    app_data_dir: &Path,
    source_path: &str,
) -> AppResult<RuntimeRecord> {
    let probe = runtime_probe::probe(RuntimeProbeRequest {
        path: source_path.to_string(),
    });
    if !probe.valid {
        return Err(AppError::Validation(
            probe
                .error
                .unwrap_or_else(|| "frpc runtime probe failed".into()),
        ));
    }

    let source = PathBuf::from(source_path);
    let runtime_id = format!("custom-{}", Uuid::new_v4());
    let target_dir = paths::runtimes_dir(app_data_dir).join(&runtime_id);
    fs::create_dir_all(&target_dir).map_err(io_error)?;

    let file_name = if cfg!(windows) { "frpc.exe" } else { "frpc" };
    let target_path = target_dir.join(file_name);
    fs::copy(&source, &target_path).map_err(io_error)?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut permissions = fs::metadata(&target_path).map_err(io_error)?.permissions();
        permissions.set_mode(0o755);
        fs::set_permissions(&target_path, permissions).map_err(io_error)?;
    }

    let bytes = fs::read(&target_path).map_err(io_error)?;
    let sha256 = hex::encode(Sha256::digest(&bytes));
    let size_bytes = bytes.len() as u64;
    let now = now_rfc3339();

    let runtime = RuntimeRecord {
        id: runtime_id,
        version: probe.version,
        source: RuntimeSource::Custom,
        platform: normalize_platform(&probe.platform),
        architecture: probe.architecture,
        managed_path: target_path.to_string_lossy().to_string(),
        sha256: Some(sha256),
        verification_state: VerificationState::Verified,
        verification_error: None,
        capabilities_key: "conservative".into(),
        raw_version_output: Some(probe.raw_version_output),
        size_bytes,
        installed_at: now.clone(),
        last_checked_at: now,
    };

    runtime_repo::insert(db.connection(), &runtime)?;
    Ok(runtime)
}

fn normalize_platform(platform: &str) -> String {
    match platform {
        "macos" => "darwin".into(),
        other => other.to_string(),
    }
}

fn remove_managed_files(managed_path: &str) -> AppResult<()> {
    let path = PathBuf::from(managed_path);
    if path.is_file() {
        if let Some(parent) = path.parent() {
            if parent
                .file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.starts_with("custom-") || name.starts_with("official-") || name.starts_with("runtime-"))
            {
                let _ = fs::remove_dir_all(parent);
                return Ok(());
            }
        }
        let _ = fs::remove_file(&path);
        return Ok(());
    }
    if path.is_dir() {
        let _ = fs::remove_dir_all(&path);
    }
    Ok(())
}

fn directory_size(path: &Path) -> u64 {
    if path.is_file() {
        return path.metadata().map(|meta| meta.len()).unwrap_or(0);
    }
    let root = if path.is_dir() {
        path.to_path_buf()
    } else if let Some(parent) = path.parent() {
        parent.to_path_buf()
    } else {
        return 0;
    };
    walk_size(&root)
}

fn walk_size(path: &Path) -> u64 {
    let Ok(meta) = fs::metadata(path) else {
        return 0;
    };
    if meta.is_file() {
        return meta.len();
    }
    if !meta.is_dir() {
        return 0;
    }
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    entries
        .flatten()
        .map(|entry| walk_size(&entry.path()))
        .fold(0u64, |acc, size| acc.saturating_add(size))
}

fn io_error(error: std::io::Error) -> AppError {
    AppError::Internal(format!("filesystem error: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::profile::{CreateProfileRequest, RuntimePolicy};
    use crate::domain::settings::LogSettings;
    use crate::infrastructure::credentials::MemoryCredentialStore;
    use crate::application::profile_service;
    use tempfile::tempdir;

    #[test]
    fn deletes_unused_custom_runtime_and_blocks_referenced() {
        let dir = tempdir().unwrap();
        let mut db = Database::open_in_memory().unwrap();
        let credentials = MemoryCredentialStore::new();
        let processes = Arc::new(ProcessRegistry::new(
            dir.path().to_path_buf(),
            LogSettings::default(),
        ));

        let runtime_dir = dir.path().join("runtimes").join("custom-1");
        fs::create_dir_all(&runtime_dir).unwrap();
        let binary = runtime_dir.join("frpc");
        fs::write(&binary, b"fake-frpc-binary-content").unwrap();

        let runtime = RuntimeRecord {
            id: "custom-1".into(),
            version: "0.1.0".into(),
            source: RuntimeSource::Custom,
            platform: "darwin".into(),
            architecture: "arm64".into(),
            managed_path: binary.to_string_lossy().to_string(),
            sha256: None,
            verification_state: VerificationState::Verified,
            verification_error: None,
            capabilities_key: "conservative".into(),
            raw_version_output: None,
            size_bytes: b"fake-frpc-binary-content".len() as u64,
            installed_at: now_rfc3339(),
            last_checked_at: now_rfc3339(),
        };
        runtime_repo::insert(db.connection(), &runtime).unwrap();

        let summaries = list_runtime_summaries(&db).unwrap();
        assert_eq!(summaries[0].size_bytes, b"fake-frpc-binary-content".len() as u64);

        profile_service::create_profile(
            &db,
            &credentials,
            CreateProfileRequest {
                name: "Home".into(),
                server_addr: "127.0.0.1".into(),
                server_port: 7000,
                token: None,
                runtime_policy: RuntimePolicy::Pinned,
                runtime_id: Some("custom-1".into()),
                auto_start: false,
                start_delay_seconds: 0,
                connect_timeout_seconds: 10,
                reconnect_enabled: true,
                note: None,
            },
        )
        .unwrap();

        let err = delete_runtime(&db, &processes, "custom-1").unwrap_err();
        assert!(matches!(err, AppError::Conflict(_)));

        // Soft-delete profile so runtime becomes unused.
        let profiles = profile_service::list_profiles(&db).unwrap();
        profile_service::delete_profile(&mut db, &profiles[0].id).unwrap();

        delete_runtime(&db, &processes, "custom-1").unwrap();
        assert!(runtime_repo::get(db.connection(), "custom-1")
            .unwrap()
            .is_none());
        assert!(!binary.exists());
    }

    #[test]
    fn cleanup_skips_bundled_and_referenced() {
        let dir = tempdir().unwrap();
        let db = Database::open_in_memory().unwrap();
        let processes = Arc::new(ProcessRegistry::new(
            dir.path().to_path_buf(),
            LogSettings::default(),
        ));
        let credentials = MemoryCredentialStore::new();

        for (id, source, version) in [
            ("bundled-1", RuntimeSource::Bundled, "0.70.1"),
            ("custom-free", RuntimeSource::Custom, "0.2.0"),
            ("custom-used", RuntimeSource::Custom, "0.3.0"),
        ] {
            let runtime_dir = dir.path().join("runtimes").join(id);
            fs::create_dir_all(&runtime_dir).unwrap();
            let binary = runtime_dir.join("frpc");
            fs::write(&binary, format!("bin-{id}")).unwrap();
            runtime_repo::insert(
                db.connection(),
                &RuntimeRecord {
                    id: id.into(),
                    version: version.into(),
                    source,
                    platform: "darwin".into(),
                    architecture: "arm64".into(),
                    managed_path: binary.to_string_lossy().to_string(),
                    sha256: None,
                    verification_state: VerificationState::Verified,
                    verification_error: None,
                    capabilities_key: "conservative".into(),
                    raw_version_output: None,
                    size_bytes: fs::metadata(&binary).map(|meta| meta.len()).unwrap_or(0),
                    installed_at: now_rfc3339(),
                    last_checked_at: now_rfc3339(),
                },
            )
            .unwrap();
        }

        profile_service::create_profile(
            &db,
            &credentials,
            CreateProfileRequest {
                name: "Used".into(),
                server_addr: "127.0.0.1".into(),
                server_port: 7000,
                token: None,
                runtime_policy: RuntimePolicy::Pinned,
                runtime_id: Some("custom-used".into()),
                auto_start: false,
                start_delay_seconds: 0,
                connect_timeout_seconds: 10,
                reconnect_enabled: true,
                note: None,
            },
        )
        .unwrap();

        let result = cleanup_unused_runtimes(&db, &processes).unwrap();
        assert_eq!(result.deleted.len(), 1);
        assert!(result.deleted[0].contains("custom-free"));
        assert!(runtime_repo::get(db.connection(), "bundled-1").unwrap().is_some());
        assert!(runtime_repo::get(db.connection(), "custom-used")
            .unwrap()
            .is_some());
        assert!(runtime_repo::get(db.connection(), "custom-free")
            .unwrap()
            .is_none());
    }
}
