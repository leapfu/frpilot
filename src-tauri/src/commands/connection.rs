use std::sync::Arc;

use tauri::{AppHandle, State};

use crate::application::{connection_service, profile_service};
use crate::commands::{lock_db, AppState};
use crate::domain::connection::{
    BatchConnectionResult, BatchFailure, ConnectionSnapshot, LogLineEvent,
};
use crate::error::{AppError, AppResult};
use crate::frpc::config_validator;

/// Start a profile without holding `AppState.db` across process spawn / tray refresh.
/// Holding that mutex across `emit_state` deadlocks because tray + notifications also lock it.
async fn start_profile_unlocked(
    app: &AppHandle,
    state: &AppState,
    profile_id: &str,
) -> AppResult<ConnectionSnapshot> {
    if let Some(snapshot) = connection_service::already_active(&state.processes, profile_id) {
        return Ok(snapshot);
    }

    let prepared = {
        let db = lock_db(state)?;
        connection_service::prepare_start(
            &db,
            state.credentials.as_ref(),
            &state.app_data_dir,
            profile_id,
        )?
    };

    let runtime_path = prepared.draft.runtime_path.clone();
    let temp_path = prepared.draft.temp_path.clone();
    let verify = match tauri::async_runtime::spawn_blocking(move || {
        config_validator::verify_config(&runtime_path, &temp_path)
    })
    .await
    .map_err(|error| AppError::Internal(format!("verify task failed: {error}")))?
    {
        Ok(result) => result,
        Err(error) => {
            let _ = std::fs::remove_file(&prepared.draft.temp_path);
            return Err(error);
        }
    };

    let launch = {
        let db = lock_db(state)?;
        connection_service::finish_start_config(&db, &state.app_data_dir, prepared, verify)?
    };

    connection_service::execute_start(app, &state.processes, launch)
}

#[tauri::command]
pub async fn start_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<ConnectionSnapshot> {
    start_profile_unlocked(&app, &state, &profile_id).await
}

#[tauri::command]
pub async fn stop_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<ConnectionSnapshot> {
    let app_data_dir = state.app_data_dir.clone();
    let processes = Arc::clone(&state.processes);
    tauri::async_runtime::spawn_blocking(move || {
        connection_service::stop_profile(&app, &app_data_dir, &processes, &profile_id)
    })
    .await
    .map_err(|error| AppError::Internal(format!("stop task failed: {error}")))?
}

#[tauri::command]
pub async fn restart_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<ConnectionSnapshot> {
    let app_data_dir = state.app_data_dir.clone();
    let processes = Arc::clone(&state.processes);
    let stop_id = profile_id.clone();
    let app_for_stop = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        connection_service::stop_profile(&app_for_stop, &app_data_dir, &processes, &stop_id)
    })
    .await
    .map_err(|error| AppError::Internal(format!("stop task failed: {error}")))??;
    start_profile_unlocked(&app, &state, &profile_id).await
}

#[tauri::command]
pub async fn start_all_profiles(
    app: AppHandle,
    state: State<'_, AppState>,
) -> AppResult<BatchConnectionResult> {
    let profiles = {
        let db = lock_db(&state)?;
        profile_service::list_profiles(&db)?
    };

    let mut succeeded = Vec::new();
    let mut failed = Vec::new();

    for profile in profiles {
        match start_profile_unlocked(&app, &state, &profile.id).await {
            Ok(snapshot) => succeeded.push(snapshot),
            Err(error) => failed.push(BatchFailure {
                profile_id: profile.id,
                profile_name: profile.name,
                error: error.to_string(),
            }),
        }
    }

    Ok(BatchConnectionResult { succeeded, failed })
}

#[tauri::command]
pub async fn stop_all_profiles(
    app: AppHandle,
    state: State<'_, AppState>,
) -> AppResult<BatchConnectionResult> {
    let profiles = {
        let db = lock_db(&state)?;
        profile_service::list_profiles(&db)?
    };
    let app_data_dir = state.app_data_dir.clone();
    let processes = Arc::clone(&state.processes);
    tauri::async_runtime::spawn_blocking(move || {
        let mut succeeded = Vec::new();
        let mut failed = Vec::new();
        for profile in profiles {
            match connection_service::stop_profile(&app, &app_data_dir, &processes, &profile.id) {
                Ok(snapshot) => succeeded.push(snapshot),
                Err(error) => failed.push(BatchFailure {
                    profile_id: profile.id,
                    profile_name: profile.name,
                    error: error.to_string(),
                }),
            }
        }
        BatchConnectionResult { succeeded, failed }
    })
    .await
    .map_err(|error| AppError::Internal(format!("stop-all task failed: {error}")))
}

#[tauri::command]
pub fn recent_logs(
    state: State<'_, AppState>,
    profile_id: Option<String>,
    limit: Option<usize>,
) -> Vec<LogLineEvent> {
    connection_service::recent_logs(&state.processes, profile_id, limit)
}

#[tauri::command]
pub fn nudge_connections(state: State<'_, AppState>) -> usize {
    state.processes.nudge_health()
}
