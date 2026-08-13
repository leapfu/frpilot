use tauri::{AppHandle, State};

use crate::application::profile_service;
use crate::application::runtime_switch_service::{
    self, SwitchProfileRuntimeRequest, SwitchProfileRuntimeResult,
};
use crate::commands::{lock_db, AppState};
use crate::domain::profile::{CreateProfileRequest, ServerProfile, UpdateProfileRequest};
use crate::error::AppResult;

#[tauri::command]
pub fn list_profiles(state: State<'_, AppState>) -> AppResult<Vec<ServerProfile>> {
    let db = lock_db(&state)?;
    profile_service::list_profiles(&db)
}

#[tauri::command]
pub fn get_profile(state: State<'_, AppState>, id: String) -> AppResult<ServerProfile> {
    let db = lock_db(&state)?;
    profile_service::get_profile(&db, &id)
}

#[tauri::command]
pub fn create_profile(
    state: State<'_, AppState>,
    request: CreateProfileRequest,
) -> AppResult<ServerProfile> {
    let db = lock_db(&state)?;
    profile_service::create_profile(&db, state.credentials.as_ref(), request)
}

#[tauri::command]
pub fn update_profile(
    state: State<'_, AppState>,
    id: String,
    request: UpdateProfileRequest,
) -> AppResult<ServerProfile> {
    let db = lock_db(&state)?;
    profile_service::update_profile(&db, &id, request)
}

#[tauri::command]
pub fn switch_profile_runtime(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    request: SwitchProfileRuntimeRequest,
) -> AppResult<SwitchProfileRuntimeResult> {
    let db = lock_db(&state)?;
    runtime_switch_service::switch_profile_runtime(
        &app,
        &db,
        state.credentials.as_ref(),
        &state.app_data_dir,
        &state.processes,
        &id,
        request,
    )
}

#[tauri::command]
pub fn set_profile_token(
    state: State<'_, AppState>,
    id: String,
    token: String,
) -> AppResult<ServerProfile> {
    let db = lock_db(&state)?;
    profile_service::set_profile_token(&db, state.credentials.as_ref(), &id, &token)
}

#[tauri::command]
pub fn delete_profile(state: State<'_, AppState>, id: String) -> AppResult<()> {
    let mut db = lock_db(&state)?;
    profile_service::delete_profile(&mut db, &id)
}

#[tauri::command]
pub fn list_deleted_profiles(state: State<'_, AppState>) -> AppResult<Vec<ServerProfile>> {
    let db = lock_db(&state)?;
    profile_service::list_deleted_profiles(&db)
}

#[tauri::command]
pub fn restore_profile(state: State<'_, AppState>, id: String) -> AppResult<ServerProfile> {
    let mut db = lock_db(&state)?;
    profile_service::restore_profile(&mut db, &id)
}
