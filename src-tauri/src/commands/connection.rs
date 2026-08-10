use tauri::{AppHandle, State};

use crate::application::connection_service;
use crate::commands::{lock_db, AppState};
use crate::domain::connection::{BatchConnectionResult, ConnectionSnapshot, LogLineEvent};
use crate::error::AppResult;

#[tauri::command]
pub fn start_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<ConnectionSnapshot> {
    let db = lock_db(&state)?;
    connection_service::start_profile(
        &app,
        &db,
        state.credentials.as_ref(),
        &state.app_data_dir,
        &state.processes,
        &profile_id,
    )
}

#[tauri::command]
pub fn stop_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<ConnectionSnapshot> {
    connection_service::stop_profile(&app, &state.app_data_dir, &state.processes, &profile_id)
}

#[tauri::command]
pub fn restart_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<ConnectionSnapshot> {
    let db = lock_db(&state)?;
    connection_service::restart_profile(
        &app,
        &db,
        state.credentials.as_ref(),
        &state.app_data_dir,
        &state.processes,
        &profile_id,
    )
}

#[tauri::command]
pub fn start_all_profiles(
    app: AppHandle,
    state: State<'_, AppState>,
) -> AppResult<BatchConnectionResult> {
    let db = lock_db(&state)?;
    connection_service::start_all_profiles(
        &app,
        &db,
        state.credentials.as_ref(),
        &state.app_data_dir,
        &state.processes,
    )
}

#[tauri::command]
pub fn stop_all_profiles(
    app: AppHandle,
    state: State<'_, AppState>,
) -> AppResult<BatchConnectionResult> {
    let db = lock_db(&state)?;
    connection_service::stop_all_profiles(&app, &db, &state.app_data_dir, &state.processes)
}

#[tauri::command]
pub fn get_connection(
    state: State<'_, AppState>,
    profile_id: String,
) -> ConnectionSnapshot {
    connection_service::get_connection(&state.processes, &profile_id)
}

#[tauri::command]
pub fn list_connections(state: State<'_, AppState>) -> Vec<ConnectionSnapshot> {
    connection_service::list_connections(&state.processes)
}

#[tauri::command]
pub fn recent_logs(
    state: State<'_, AppState>,
    profile_id: Option<String>,
    limit: Option<usize>,
) -> Vec<LogLineEvent> {
    connection_service::recent_logs(&state.processes, profile_id, limit)
}
