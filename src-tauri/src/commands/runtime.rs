use tauri::State;

use crate::application::runtime_service::{
    self, CleanupUnusedRuntimesResult, RuntimeReferrer,
};
use crate::commands::{lock_db, AppState};
use crate::domain::official::{DownloadOfficialRequest, OfficialCatalog};
use crate::domain::runtime::{DiscoveredSystemRuntime, RuntimeRecord};
use crate::domain::views::RuntimeSummaryView;
use crate::error::AppResult;

#[tauri::command]
pub fn list_runtimes(state: State<'_, AppState>) -> AppResult<Vec<RuntimeSummaryView>> {
    let db = lock_db(&state)?;
    runtime_service::list_runtime_summaries(&db)
}

#[tauri::command]
pub fn discover_system_runtimes(
    state: State<'_, AppState>,
) -> AppResult<Vec<DiscoveredSystemRuntime>> {
    let db = lock_db(&state)?;
    runtime_service::discover_system_runtimes(&db)
}

#[tauri::command]
pub fn discover_runtimes_in_folder(
    state: State<'_, AppState>,
    folder: String,
) -> AppResult<Vec<DiscoveredSystemRuntime>> {
    let db = lock_db(&state)?;
    runtime_service::discover_runtimes_in_folder(&db, &folder)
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
