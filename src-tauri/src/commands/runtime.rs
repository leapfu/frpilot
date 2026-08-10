use std::path::PathBuf;

use tauri::State;

use crate::application::runtime_service::{
    self, CleanupUnusedRuntimesResult, RuntimeReferrer,
};
use crate::commands::{lock_db, AppState};
use crate::domain::official::{DownloadOfficialRequest, OfficialCatalog};
use crate::domain::runtime::{DiscoveredSystemRuntime, RuntimeRecord};
use crate::domain::views::RuntimeSummaryView;
use crate::error::{AppError, AppResult};
use crate::frpc::runtime_discover;
use crate::infrastructure::database::runtime_repo;

#[tauri::command]
pub fn list_runtimes(state: State<'_, AppState>) -> AppResult<Vec<RuntimeSummaryView>> {
    let db = lock_db(&state)?;
    runtime_service::list_runtime_summaries(&db)
}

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
    if folder.is_empty() {
        return Err(AppError::Validation("请选择有效的文件夹路径".into()));
    }
    let root = PathBuf::from(&folder);
    if !root.is_dir() {
        return Err(AppError::Validation("请选择有效的文件夹路径".into()));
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
pub fn import_custom_runtime(
    state: State<'_, AppState>,
    path: String,
) -> AppResult<RuntimeRecord> {
    let db = lock_db(&state)?;
    runtime_service::import_custom_runtime(&db, &state.app_data_dir, &path)
}

#[tauri::command]
pub fn list_official_releases(state: State<'_, AppState>) -> AppResult<OfficialCatalog> {
    let db = lock_db(&state)?;
    runtime_service::list_official_catalog(&db)
}

#[tauri::command]
pub fn download_official_runtime(
    state: State<'_, AppState>,
    request: DownloadOfficialRequest,
) -> AppResult<RuntimeRecord> {
    let db = lock_db(&state)?;
    runtime_service::download_official_runtime(&db, &state.app_data_dir, request)
}

#[tauri::command]
pub fn list_runtime_referrers(
    state: State<'_, AppState>,
    runtime_id: String,
) -> AppResult<Vec<RuntimeReferrer>> {
    let db = lock_db(&state)?;
    runtime_service::list_runtime_referrers(&db, &runtime_id)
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
    runtime_service::cleanup_unused_runtimes(&db, &state.processes)
}
