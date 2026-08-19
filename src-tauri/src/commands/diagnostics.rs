use tauri::State;

use crate::application::diagnostics_service::{self, DiagnosticsReport, PortCheckResult};
use crate::commands::{current_locale, lock_db, AppState};
use crate::error::AppResult;

#[tauri::command]
pub fn check_local_port(
    state: State<'_, AppState>,
    host: String,
    port: u16,
) -> AppResult<PortCheckResult> {
    diagnostics_service::check_local_port(&host, port, current_locale(&state))
}

#[tauri::command]
pub fn run_diagnostics(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<DiagnosticsReport> {
    let db = lock_db(&state)?;
    diagnostics_service::run_diagnostics(
        &db,
        state.credentials.as_ref(),
        &state.app_data_dir,
        &state.processes,
        &profile_id,
        current_locale(&state),
    )
}
