use std::path::{Path, PathBuf};
use std::sync::Arc;

use tauri::AppHandle;

use crate::application::{config_service, profile_service};
use crate::domain::connection::{
    BatchConnectionResult, BatchFailure, ConnectionSnapshot, LogLineEvent, ProcessState,
};
use crate::error::{AppError, AppResult};
use crate::frpc::config_validator::{self, VerifyOutput};
use crate::frpc::process_manager::ProcessRegistry;
use crate::infrastructure::credentials::CredentialStore;
use crate::infrastructure::database::Database;
use crate::infrastructure::paths;

/// Prepared config + launch metadata. Verify runs outside any `AppState.db` lock.
pub struct PreparedStart {
    pub draft: config_service::VerifyDraft,
    pub reconnect_enabled: bool,
    pub server_endpoint: String,
}

/// Everything needed to spawn frpc without touching the database.
pub struct PreparedLaunch {
    pub profile_id: String,
    pub runtime_id: String,
    pub runtime_version: String,
    pub runtime_path: PathBuf,
    pub config_path: PathBuf,
    pub work_dir: PathBuf,
    pub reconnect_enabled: bool,
    pub server_endpoint: String,
}

pub fn already_active(
    processes: &ProcessRegistry,
    profile_id: &str,
) -> Option<ConnectionSnapshot> {
    let current = processes.snapshot(profile_id);
    if matches!(
        current.state,
        ProcessState::Starting
            | ProcessState::Running
            | ProcessState::Reconnecting
            | ProcessState::Stopping
    ) {
        Some(current)
    } else {
        None
    }
}

pub fn prepare_start(
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &Path,
    profile_id: &str,
) -> AppResult<PreparedStart> {
    let profile = profile_service::get_profile(db, profile_id)?;
    let draft = config_service::prepare_verify_config(db, credentials, app_data_dir, profile_id)?;
    Ok(PreparedStart {
        reconnect_enabled: profile.reconnect_enabled,
        server_endpoint: format!("{}:{}", profile.server_addr, profile.server_port),
        draft,
    })
}

pub fn finish_start_config(
    db: &Database,
    app_data_dir: &Path,
    prepared: PreparedStart,
    verify: VerifyOutput,
) -> AppResult<PreparedLaunch> {
    let runtime_path = prepared.draft.runtime_path.clone();
    let reconnect_enabled = prepared.reconnect_enabled;
    let server_endpoint = prepared.server_endpoint;
    let result =
        config_service::finish_verify_config(db, app_data_dir, prepared.draft, verify)?;
    if !result.valid {
        return Err(AppError::Validation(format!(
            "config verification failed: {}",
            result.message
        )));
    }
    Ok(PreparedLaunch {
        profile_id: result.profile_id.clone(),
        runtime_id: result.runtime_id,
        runtime_version: result.runtime_version,
        runtime_path,
        config_path: paths::profile_config_path(app_data_dir, &result.profile_id),
        work_dir: paths::profile_dir(app_data_dir, &result.profile_id),
        reconnect_enabled,
        server_endpoint,
    })
}

pub fn execute_start(
    app: &AppHandle,
    processes: &Arc<ProcessRegistry>,
    launch: PreparedLaunch,
) -> AppResult<ConnectionSnapshot> {
    processes.start(
        app,
        &launch.profile_id,
        &launch.runtime_id,
        &launch.runtime_version,
        &launch.runtime_path,
        &launch.config_path,
        &launch.work_dir,
        launch.reconnect_enabled,
        &launch.server_endpoint,
    )
}

pub fn start_profile(
    app: &AppHandle,
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &Path,
    processes: &Arc<ProcessRegistry>,
    profile_id: &str,
) -> AppResult<ConnectionSnapshot> {
    if let Some(snapshot) = already_active(processes, profile_id) {
        return Ok(snapshot);
    }

    let prepared = prepare_start(db, credentials, app_data_dir, profile_id)?;
    let verify = match config_validator::verify_config(
        &prepared.draft.runtime_path,
        &prepared.draft.temp_path,
    ) {
        Ok(result) => result,
        Err(error) => {
            let _ = std::fs::remove_file(&prepared.draft.temp_path);
            return Err(error);
        }
    };
    let launch = finish_start_config(db, app_data_dir, prepared, verify)?;
    execute_start(app, processes, launch)
}

pub fn stop_profile(
    app: &AppHandle,
    app_data_dir: &Path,
    processes: &Arc<ProcessRegistry>,
    profile_id: &str,
) -> AppResult<ConnectionSnapshot> {
    let snapshot = processes.stop(app, profile_id)?;
    // Cover the case where UI has no live handle but a pidfile orphan remains.
    let _ = crate::frpc::orphan::terminate_recorded_orphan(app_data_dir, profile_id);
    Ok(snapshot)
}

pub fn start_all_profiles(
    app: &AppHandle,
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &Path,
    processes: &Arc<ProcessRegistry>,
) -> AppResult<BatchConnectionResult> {
    let profiles = profile_service::list_profiles(db)?;
    let mut succeeded = Vec::new();
    let mut failed = Vec::new();

    for profile in profiles {
        match start_profile(app, db, credentials, app_data_dir, processes, &profile.id) {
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

pub fn stop_all_profiles(
    app: &AppHandle,
    db: &Database,
    app_data_dir: &Path,
    processes: &Arc<ProcessRegistry>,
) -> AppResult<BatchConnectionResult> {
    let profiles = profile_service::list_profiles(db)?;
    let mut succeeded = Vec::new();
    let mut failed = Vec::new();

    for profile in profiles {
        match stop_profile(app, app_data_dir, processes, &profile.id) {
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

/// Starts profiles marked `auto_start`, waiting `base_delay + profile.start_delay`
/// measured from the moment this function is called.
pub fn schedule_auto_start_profiles(
    app: &AppHandle,
    credentials: Arc<dyn CredentialStore>,
    app_data_dir: PathBuf,
    processes: Arc<ProcessRegistry>,
    targets: Vec<(String, u32)>,
    base_delay_seconds: u32,
) {
    if targets.is_empty() {
        return;
    }

    let app = app.clone();
    std::thread::spawn(move || {
        let started = std::time::Instant::now();
        for (profile_id, profile_delay) in targets {
            let total_secs = u64::from(base_delay_seconds.saturating_add(profile_delay));
            let due = std::time::Duration::from_secs(total_secs);
            let elapsed = started.elapsed();
            if due > elapsed {
                std::thread::sleep(due - elapsed);
            }

            let Ok(db) = Database::open(&app_data_dir.join("frpilot.db")) else {
                continue;
            };
            let _ = start_profile(
                &app,
                &db,
                credentials.as_ref(),
                &app_data_dir,
                &processes,
                &profile_id,
            );
            crate::desktop::refresh_tray(&app);
        }
    });
}

pub fn recent_logs(
    processes: &Arc<ProcessRegistry>,
    profile_id: Option<String>,
    limit: Option<usize>,
) -> Vec<LogLineEvent> {
    let limit = limit.unwrap_or(200).clamp(1, 1000);
    match profile_id {
        Some(id) => processes.recent_logs(&id, limit),
        None => processes.all_recent_logs(limit),
    }
}
