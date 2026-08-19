use tauri::State;

use crate::application::config_service::{
    self, ConfigBackupInfo, ConfigDeleteBackupResult, ConfigRestoreResult, ExportConfigResult,
    ImportTomlPreview, ImportTomlRequest, ImportTomlResult,
};
use crate::commands::{current_locale, lock_db, AppState};
use crate::domain::views::{ConfigPreview, ConfigVerifyResult};
use crate::error::AppResult;
use crate::frpc::config_validator;

#[tauri::command]
pub fn preview_profile_config(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<ConfigPreview> {
    let db = lock_db(&state)?;
    config_service::preview_config(&db, state.credentials.as_ref(), &profile_id)
}

#[tauri::command]
pub fn export_profile_config(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<ExportConfigResult> {
    let db = lock_db(&state)?;
    config_service::export_redacted_config(&db, state.credentials.as_ref(), &profile_id)
}

#[tauri::command]
pub fn preview_import_toml(content: String) -> AppResult<ImportTomlPreview> {
    config_service::preview_import_toml(&content)
}

#[tauri::command]
pub fn import_profile_toml(
    state: State<'_, AppState>,
    request: ImportTomlRequest,
) -> AppResult<ImportTomlResult> {
    let db = lock_db(&state)?;
    config_service::import_profile_toml(&db, state.credentials.as_ref(), request)
}

#[tauri::command]
pub async fn verify_and_save_profile_config(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<ConfigVerifyResult> {
    let (app_data_dir, draft) = {
        let db = lock_db(&state)?;
        let draft = config_service::prepare_verify_config(
            &db,
            state.credentials.as_ref(),
            &state.app_data_dir,
            &profile_id,
        )?;
        (state.app_data_dir.clone(), draft)
    };

    let runtime_path = draft.runtime_path.clone();
    let temp_path = draft.temp_path.clone();
    let verify = tauri::async_runtime::spawn_blocking(move || {
        config_validator::verify_config(&runtime_path, &temp_path)
    })
    .await
    .map_err(|error| crate::error::AppError::Internal(format!("verify task failed: {error}")))?;

    let verify = match verify {
        Ok(result) => result,
        Err(error) => {
            let _ = std::fs::remove_file(&draft.temp_path);
            return Err(error);
        }
    };

    let db = lock_db(&state)?;
    config_service::finish_verify_config(&db, &app_data_dir, draft, verify)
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
    config_service::restore_config_backup(
        &db,
        &state.app_data_dir,
        &profile_id,
        &file_name,
        current_locale(&state),
    )
}

#[tauri::command]
pub fn delete_config_backup(
    state: State<'_, AppState>,
    profile_id: String,
    file_name: String,
) -> AppResult<ConfigDeleteBackupResult> {
    let db = lock_db(&state)?;
    config_service::delete_config_backup(
        &db,
        &state.app_data_dir,
        &profile_id,
        &file_name,
        current_locale(&state),
    )
}
