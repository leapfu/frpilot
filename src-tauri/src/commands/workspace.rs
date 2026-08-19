use tauri::State;

use crate::application::{runtime_service, workspace_service};
use crate::commands::{current_locale, lock_db, AppState};
use crate::domain::views::{ProfileSummaryView, RuntimeSummaryView};
use crate::error::AppResult;

#[tauri::command]
pub fn list_profile_summaries(state: State<'_, AppState>) -> AppResult<Vec<ProfileSummaryView>> {
    let db = lock_db(&state)?;
    workspace_service::list_profile_summaries(&db, &state.processes, current_locale(&state))
}

#[tauri::command]
pub fn list_runtime_summaries(state: State<'_, AppState>) -> AppResult<Vec<RuntimeSummaryView>> {
    let db = lock_db(&state)?;
    runtime_service::list_runtime_summaries(&db)
}
