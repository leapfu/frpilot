use std::path::Path;

use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;

use crate::domain::settings::{AppSettings, LogSettings, UpdateSettingsRequest};
use crate::error::{AppError, AppResult};
use crate::infrastructure::settings_store;

pub fn get_settings(app_data_dir: &Path) -> AppResult<AppSettings> {
    settings_store::load(app_data_dir)
}

pub fn update_settings(
    app: &AppHandle,
    app_data_dir: &Path,
    request: UpdateSettingsRequest,
) -> AppResult<AppSettings> {
    let mut settings = settings_store::load(app_data_dir)?;
    if let Some(close_behavior) = request.close_behavior {
        settings.close_behavior = close_behavior;
    }
    if let Some(launch_at_login) = request.launch_at_login {
        settings.launch_at_login = launch_at_login;
        sync_autostart(app, launch_at_login)?;
    }
    if let Some(launch_minimized) = request.launch_minimized {
        settings.launch_minimized = launch_minimized;
    }
    if let Some(default_start_delay_seconds) = request.default_start_delay_seconds {
        settings.default_start_delay_seconds = default_start_delay_seconds.min(600);
    }
    if let Some(locale) = request.locale {
        settings.locale = normalize_locale(&locale)?;
    }
    if let Some(theme) = request.theme {
        let normalized = theme.to_ascii_lowercase();
        if !matches!(normalized.as_str(), "light" | "dark" | "system") {
            return Err(AppError::Validation(
                "theme must be light, dark, or system".into(),
            ));
        }
        settings.theme = normalized;
    }
    if let Some(notifications) = request.notifications {
        settings.notifications = notifications;
    }
    if let Some(logs) = request.logs {
        let level = normalize_log_level(&logs.level)?;
        settings.logs = LogSettings {
            level,
            retention_days: logs.retention_days.clamp(1, 365),
            max_file_size_mb: logs.max_file_size_mb.clamp(1, 512),
            max_files_per_profile: logs.max_files_per_profile.clamp(1, 50),
        };
    }
    settings_store::save(app_data_dir, &settings)?;
    Ok(settings)
}

fn normalize_locale(locale: &str) -> AppResult<String> {
    match locale.trim() {
        "zh-CN" | "en-US" => Ok(locale.trim().to_string()),
        _ => Err(AppError::Validation("locale must be zh-CN or en-US".into())),
    }
}

fn normalize_log_level(level: &str) -> AppResult<String> {
    let normalized = level.trim().to_ascii_lowercase();
    match normalized.as_str() {
        "debug" | "info" | "warn" | "error" => Ok(normalized),
        "warning" => Ok("warn".into()),
        _ => Err(AppError::Validation(
            "logs.level must be debug, info, warn, or error".into(),
        )),
    }
}

pub fn apply_autostart_preference(app: &AppHandle, enabled: bool) -> AppResult<()> {
    sync_autostart(app, enabled)
}

fn sync_autostart(app: &AppHandle, enabled: bool) -> AppResult<()> {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    result.map_err(|error| AppError::Internal(format!("failed to update autostart: {error}")))
}
