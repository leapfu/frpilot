use std::fs;
use std::path::{Path, PathBuf};

use crate::domain::settings::AppSettings;
use crate::error::{AppError, AppResult};

pub fn settings_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("settings.json")
}

pub fn load(app_data_dir: &Path) -> AppResult<AppSettings> {
    let path = settings_path(app_data_dir);
    if !path.exists() {
        let settings = AppSettings::default();
        save(app_data_dir, &settings)?;
        return Ok(settings);
    }

    let raw = fs::read_to_string(&path)
        .map_err(|error| AppError::Internal(format!("failed to read settings: {error}")))?;
    serde_json::from_str(&raw)
        .map_err(|error| AppError::Internal(format!("failed to parse settings: {error}")))
}

pub fn save(app_data_dir: &Path, settings: &AppSettings) -> AppResult<()> {
    let path = settings_path(app_data_dir);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| {
            AppError::Internal(format!("failed to create settings dir: {error}"))
        })?;
    }
    let raw = serde_json::to_string_pretty(settings)
        .map_err(|error| AppError::Internal(format!("failed to serialize settings: {error}")))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, raw)
        .map_err(|error| AppError::Internal(format!("failed to write settings: {error}")))?;
    fs::rename(&tmp, &path)
        .map_err(|error| AppError::Internal(format!("failed to replace settings: {error}")))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{load, save};
    use crate::domain::settings::{AppSettings, CloseBehavior};
    use tempfile::tempdir;

    #[test]
    fn roundtrips_settings() {
        let dir = tempdir().expect("tempdir");
        let mut settings = AppSettings::default();
        settings.close_behavior = CloseBehavior::Ask;
        save(dir.path(), &settings).expect("save");
        let loaded = load(dir.path()).expect("load");
        assert_eq!(loaded.close_behavior, CloseBehavior::Ask);
    }
}
