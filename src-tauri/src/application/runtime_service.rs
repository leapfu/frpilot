use std::fs;
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::domain::official::{DownloadOfficialRequest, OfficialCatalog};
use crate::domain::runtime::{
    DiscoveredSystemRuntime, RuntimeProbeRequest, RuntimeRecord, RuntimeSource,
    VerificationState,
};
use crate::domain::views::{runtime_summary, RuntimeSummaryView};
use crate::error::{AppError, AppResult};
use crate::frpc::{runtime_discover, runtime_probe};
use crate::infrastructure::database::{runtime_repo, Database};
use crate::infrastructure::official_releases;
use crate::infrastructure::paths;
use crate::infrastructure::time::now_rfc3339;

pub fn list_runtime_summaries(db: &Database) -> AppResult<Vec<RuntimeSummaryView>> {
    let runtimes = runtime_repo::list(db.connection())?;
    let mut summaries = Vec::with_capacity(runtimes.len());
    for runtime in runtimes {
        let count = runtime_repo::count_profiles(db.connection(), &runtime.id)?;
        summaries.push(runtime_summary(&runtime, count));
    }
    Ok(summaries)
}

pub fn discover_system_runtimes(db: &Database) -> AppResult<Vec<DiscoveredSystemRuntime>> {
    let installed = runtime_repo::list(db.connection())?;
    Ok(runtime_discover::discover_system_runtimes(&installed))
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

fn io_error(error: std::io::Error) -> AppError {
    AppError::Internal(format!("filesystem error: {error}"))
}
