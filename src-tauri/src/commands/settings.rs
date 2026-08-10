use tauri::{AppHandle, State};

use crate::application::settings_service;
use crate::commands::AppState;
use crate::domain::settings::{AppSettings, UpdateSettingsRequest};
use crate::error::AppResult;

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppResult<AppSettings> {
    settings_service::get_settings(&state.app_data_dir)
}

#[tauri::command]
pub fn update_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    request: UpdateSettingsRequest,
) -> AppResult<AppSettings> {
    let settings = settings_service::update_settings(&app, &state.app_data_dir, request)?;
    if let Ok(mut guard) = state.settings.lock() {
        *guard = settings.clone();
    }
    Ok(settings)
}
