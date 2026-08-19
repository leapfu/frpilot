use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_updater::UpdaterExt;

use crate::commands::{current_locale, AppState};
use crate::desktop::notify_update_available;
use crate::error::{AppError, AppResult};
use crate::i18n::{t, tf};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub available: bool,
    pub current_version: String,
    pub version: Option<String>,
    pub notes: Option<String>,
    pub message: String,
}

#[tauri::command]
pub async fn check_for_app_update(
    app: AppHandle,
    state: State<'_, AppState>,
) -> AppResult<UpdateCheckResult> {
    let current_version = env!("CARGO_PKG_VERSION").to_string();
    let locale = current_locale(&state);
    let notify = state
        .settings
        .lock()
        .ok()
        .map(|guard| guard.notifications.update_available)
        .unwrap_or(true);

    let updater = app
        .updater()
        .map_err(|error| AppError::Internal(format!("updater unavailable: {error}")))?;

    match updater.check().await {
        Ok(Some(update)) => {
            if notify {
                notify_update_available(&app, &update.version);
            }
            Ok(UpdateCheckResult {
                available: true,
                current_version,
                version: Some(update.version.clone()),
                notes: update.body.clone(),
                message: tf(locale, "update.found", &[("version", &update.version)]),
            })
        }
        Ok(None) => Ok(UpdateCheckResult {
            available: false,
            current_version,
            version: None,
            notes: None,
            message: t(locale, "update.latest").into(),
        }),
        Err(error) => Ok(UpdateCheckResult {
            available: false,
            current_version,
            version: None,
            notes: None,
            message: tf(
                locale,
                "update.check_failed",
                &[("error", &error.to_string())],
            ),
        }),
    }
}
