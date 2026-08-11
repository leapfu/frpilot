use std::sync::Arc;

use tauri::AppHandle;

use crate::application::{config_service, profile_service, runtime_service};
use crate::domain::connection::{
    BatchConnectionResult, BatchFailure, ConnectionSnapshot, LogLineEvent, ProcessState,
};
use crate::error::{AppError, AppResult};
use crate::frpc::process_manager::ProcessRegistry;
use crate::infrastructure::credentials::CredentialStore;
use crate::infrastructure::database::Database;
use crate::infrastructure::paths;

pub fn start_profile(
    app: &AppHandle,
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &std::path::Path,
    processes: &Arc<ProcessRegistry>,
    profile_id: &str,
) -> AppResult<ConnectionSnapshot> {
    let current = processes.snapshot(profile_id);
    if matches!(
        current.state,
        ProcessState::Starting
            | ProcessState::Running
            | ProcessState::Reconnecting
            | ProcessState::Stopping
    ) {
        return Ok(current);
    }

    let profile = profile_service::get_profile(db, profile_id)?;
    let runtime =
        runtime_service::resolve_runtime_for_profile(db, &profile.runtime_policy, &profile.runtime_id)?;

    let verify = config_service::verify_and_save_config(db, credentials, app_data_dir, profile_id)?;
    if !verify.valid {
        return Err(AppError::Validation(format!(
            "config verification failed: {}",
            verify.message
        )));
    }

    let config_path = paths::profile_config_path(app_data_dir, profile_id);
    let work_dir = paths::profile_dir(app_data_dir, profile_id);

    let server_endpoint = format!("{}:{}", profile.server_addr, profile.server_port);
    processes.start(
        app,
        profile_id,
        &runtime.id,
        &runtime.version,
        std::path::Path::new(&runtime.managed_path),
        &config_path,
        &work_dir,
        profile.reconnect_enabled,
        &server_endpoint,
    )
}

pub fn stop_profile(
    app: &AppHandle,
    app_data_dir: &std::path::Path,
    processes: &Arc<ProcessRegistry>,
    profile_id: &str,
) -> AppResult<ConnectionSnapshot> {
    let snapshot = processes.stop(app, profile_id)?;
    // Cover the case where UI has no live handle but a pidfile orphan remains.
    let _ = crate::frpc::orphan::terminate_recorded_orphan(app_data_dir, profile_id);
    Ok(snapshot)
}

pub fn restart_profile(
    app: &AppHandle,
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &std::path::Path,
    processes: &Arc<ProcessRegistry>,
    profile_id: &str,
) -> AppResult<ConnectionSnapshot> {
    let _ = stop_profile(app, app_data_dir, processes, profile_id)?;
    start_profile(app, db, credentials, app_data_dir, processes, profile_id)
}

pub fn start_all_profiles(
    app: &AppHandle,
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &std::path::Path,
    processes: &Arc<ProcessRegistry>,
) -> AppResult<BatchConnectionResult> {
    let profiles = profile_service::list_profiles(db)?;
    let mut succeeded = Vec::new();
    let mut failed = Vec::new();

    for profile in profiles {
        match start_profile(
            app,
            db,
            credentials,
            app_data_dir,
            processes,
            &profile.id,
        ) {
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
    app_data_dir: &std::path::Path,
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
    app_data_dir: std::path::PathBuf,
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

            let Ok(db) = Database::open(&app_data_dir.join("frpc-desktop.db")) else {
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
            crate::desktop::refresh_tray_tooltip(&app);
        }
    });
}

pub fn get_connection(
    processes: &Arc<ProcessRegistry>,
    profile_id: &str,
) -> ConnectionSnapshot {
    processes.snapshot(profile_id)
}

pub fn list_connections(processes: &Arc<ProcessRegistry>) -> Vec<ConnectionSnapshot> {
    processes.snapshots()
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
