use std::path::PathBuf;

use tauri::State;

use crate::application::runtime_service::{self, CleanupUnusedRuntimesResult};
use crate::commands::{current_locale, lock_db, AppState};
use crate::domain::official::{current_host_target, DownloadOfficialRequest, OfficialCatalog};
use crate::domain::runtime::{DiscoveredSystemRuntime, RuntimeRecord};
use crate::error::{AppError, AppResult};
use crate::frpc::runtime_discover;
use crate::i18n::t;
use crate::infrastructure::database::runtime_repo;
use crate::infrastructure::official_releases;

#[tauri::command]
pub async fn discover_system_runtimes(
    state: State<'_, AppState>,
    deep: bool,
) -> AppResult<Vec<DiscoveredSystemRuntime>> {
    let installed = {
        let db = lock_db(&state)?;
        runtime_repo::list(db.connection())?
    };

    tauri::async_runtime::spawn_blocking(move || {
        runtime_discover::discover_system_runtimes(&installed, deep)
    })
    .await
    .map_err(|error| AppError::Internal(format!("runtime scan task failed: {error}")))
}

#[tauri::command]
pub async fn discover_runtimes_in_folder(
    state: State<'_, AppState>,
    folder: String,
) -> AppResult<Vec<DiscoveredSystemRuntime>> {
    let folder = folder.trim().to_string();
    let locale = current_locale(&state);
    if folder.is_empty() {
        return Err(AppError::Validation(
            t(locale, "runtime.invalid_folder").into(),
        ));
    }
    let root = PathBuf::from(&folder);
    if !root.is_dir() {
        return Err(AppError::Validation(
            t(locale, "runtime.invalid_folder").into(),
        ));
    }

    let installed = {
        let db = lock_db(&state)?;
        runtime_repo::list(db.connection())?
    };

    tauri::async_runtime::spawn_blocking(move || {
        runtime_discover::discover_runtimes_in_folder(&installed, &root)
    })
    .await
    .map_err(|error| AppError::Internal(format!("folder scan task failed: {error}")))
}

#[tauri::command]
pub fn import_custom_runtime(state: State<'_, AppState>, path: String) -> AppResult<RuntimeRecord> {
    let db = lock_db(&state)?;
    runtime_service::import_custom_runtime(&db, &state.app_data_dir, &path, current_locale(&state))
}

#[tauri::command]
pub async fn list_official_releases(state: State<'_, AppState>) -> AppResult<OfficialCatalog> {
    let locale = current_locale(&state);
    let installed_versions = {
        let db = lock_db(&state)?;
        official_releases::official_installed_versions(&db)?
    };

    tauri::async_runtime::spawn_blocking(move || {
        official_releases::list_official_catalog(&installed_versions, locale)
    })
    .await
    .map_err(|error| AppError::Internal(format!("official catalog task failed: {error}")))?
}

#[tauri::command]
pub async fn download_official_runtime(
    state: State<'_, AppState>,
    request: DownloadOfficialRequest,
) -> AppResult<RuntimeRecord> {
    let locale = current_locale(&state);
    let app_data_dir = state.app_data_dir.clone();
    let version = request.version.trim().trim_start_matches('v').to_string();
    if version.is_empty() {
        return Err(AppError::Validation("version is required".into()));
    }

    let host = current_host_target()?;
    let runtime_id = format!(
        "official-{}-{}-{}",
        version, host.platform, host.architecture
    );

    let installed_versions = {
        let db = lock_db(&state)?;
        if let Some(existing) = runtime_repo::get(db.connection(), &runtime_id)? {
            return Ok(existing);
        }
        official_releases::official_installed_versions(&db)?
    };

    let materialized = tauri::async_runtime::spawn_blocking({
        let version = version.clone();
        move || {
            official_releases::materialize_official_runtime(
                &app_data_dir,
                &version,
                &installed_versions,
                locale,
            )
        }
    })
    .await
    .map_err(|error| AppError::Internal(format!("official download task failed: {error}")))??;

    let db = lock_db(&state)?;
    if let Some(existing) = runtime_repo::get(db.connection(), &materialized.id)? {
        return Ok(existing);
    }
    runtime_repo::insert(db.connection(), &materialized)?;
    Ok(materialized)
}

#[tauri::command]
pub fn delete_runtime(state: State<'_, AppState>, runtime_id: String) -> AppResult<()> {
    let db = lock_db(&state)?;
    runtime_service::delete_runtime(&db, &state.processes, &runtime_id)
}

#[tauri::command]
pub fn cleanup_unused_runtimes(
    state: State<'_, AppState>,
) -> AppResult<CleanupUnusedRuntimesResult> {
    let db = lock_db(&state)?;
    runtime_service::cleanup_unused_runtimes(&db, &state.processes, current_locale(&state))
}
