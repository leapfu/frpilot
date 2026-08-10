use tauri::State;

use crate::application::config_service::{self, ConfigBackupInfo, ConfigRestoreResult};
use crate::commands::{lock_db, AppState};
use crate::domain::views::{ConfigPreview, ConfigVerifyResult};
use crate::error::AppResult;

#[tauri::command]
pub fn preview_profile_config(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<ConfigPreview> {
    let db = lock_db(&state)?;
    config_service::preview_config(&db, state.credentials.as_ref(), &profile_id)
}

#[tauri::command]
pub fn verify_and_save_profile_config(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<ConfigVerifyResult> {
    let db = lock_db(&state)?;
    config_service::verify_and_save_config(
        &db,
        state.credentials.as_ref(),
        &state.app_data_dir,
        &profile_id,
    )
}

#[tauri::command]
pub fn list_config_backups(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<Vec<ConfigBackupInfo>> {
    let db = lock_db(&state)?;
    config_service::list_config_backups(&db, &state.app_data_dir, &profile_id)
}

#[tauri::command]
pub fn restore_config_backup(
    state: State<'_, AppState>,
    profile_id: String,
    file_name: String,
) -> AppResult<ConfigRestoreResult> {
    let db = lock_db(&state)?;
    config_service::restore_config_backup(&db, &state.app_data_dir, &profile_id, &file_name)
}
