use std::path::Path;

use crate::domain::settings::{AppSettings, UpdateSettingsRequest};
use crate::error::AppResult;
use crate::infrastructure::settings_store;

pub fn get_settings(app_data_dir: &Path) -> AppResult<AppSettings> {
    settings_store::load(app_data_dir)
}

pub fn update_settings(
    app_data_dir: &Path,
    request: UpdateSettingsRequest,
) -> AppResult<AppSettings> {
    let mut settings = settings_store::load(app_data_dir)?;
    if let Some(close_behavior) = request.close_behavior {
        settings.close_behavior = close_behavior;
    }
    if let Some(launch_at_login) = request.launch_at_login {
        settings.launch_at_login = launch_at_login;
    }
    if let Some(launch_minimized) = request.launch_minimized {
        settings.launch_minimized = launch_minimized;
    }
    if let Some(locale) = request.locale {
        settings.locale = locale;
    }
    if let Some(theme) = request.theme {
        settings.theme = theme;
    }
    if let Some(notifications) = request.notifications {
        settings.notifications = notifications;
    }
    settings_store::save(app_data_dir, &settings)?;
    Ok(settings)
}
