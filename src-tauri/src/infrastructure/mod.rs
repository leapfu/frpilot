pub mod credentials;
pub mod database;
pub mod official_releases;
pub mod settings_store;

pub mod time {
    use chrono::Utc;

    pub fn now_rfc3339() -> String {
        Utc::now().to_rfc3339()
    }
}

pub mod paths {
    use std::path::{Path, PathBuf};

    pub fn runtimes_dir(app_data_dir: &Path) -> PathBuf {
        app_data_dir.join("runtimes")
    }

    pub fn profile_dir(app_data_dir: &Path, profile_id: &str) -> PathBuf {
        app_data_dir.join("profiles").join(profile_id)
    }

    pub fn profile_config_path(app_data_dir: &Path, profile_id: &str) -> PathBuf {
        profile_dir(app_data_dir, profile_id).join("frpc.toml")
    }

    pub fn profile_backup_dir(app_data_dir: &Path, profile_id: &str) -> PathBuf {
        profile_dir(app_data_dir, profile_id).join("backups")
    }

    pub fn logs_dir(app_data_dir: &Path) -> PathBuf {
        app_data_dir.join("logs")
    }

    pub fn profile_log_dir(app_data_dir: &Path, profile_id: &str) -> PathBuf {
        logs_dir(app_data_dir).join(profile_id)
    }
}
