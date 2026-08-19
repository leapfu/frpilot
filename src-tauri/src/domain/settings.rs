use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum CloseBehavior {
    Tray,
    Quit,
    Ask,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationSettings {
    pub connected: bool,
    pub disconnected: bool,
    pub auth_failed: bool,
    /// Reserved for client auto-update (Batch 3). Kept for settings.json compatibility.
    pub update_available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogSettings {
    #[serde(default = "default_log_level")]
    pub level: String,
    #[serde(default = "default_retention_days")]
    pub retention_days: u32,
    #[serde(default = "default_max_file_size_mb")]
    pub max_file_size_mb: u32,
    #[serde(default = "default_max_files_per_profile")]
    pub max_files_per_profile: u32,
}

impl Default for LogSettings {
    fn default() -> Self {
        Self {
            level: default_log_level(),
            retention_days: default_retention_days(),
            max_file_size_mb: default_max_file_size_mb(),
            max_files_per_profile: default_max_files_per_profile(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub schema_version: u32,
    pub locale: String,
    pub theme: String,
    pub close_behavior: CloseBehavior,
    pub launch_at_login: bool,
    pub launch_minimized: bool,
    #[serde(default)]
    pub default_start_delay_seconds: u32,
    pub notifications: NotificationSettings,
    #[serde(default)]
    pub logs: LogSettings,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            schema_version: 1,
            locale: "zh-CN".into(),
            theme: "light".into(),
            close_behavior: CloseBehavior::Tray,
            launch_at_login: false,
            launch_minimized: false,
            default_start_delay_seconds: 0,
            notifications: NotificationSettings {
                connected: true,
                disconnected: true,
                auth_failed: true,
                update_available: true,
            },
            logs: LogSettings::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSettingsRequest {
    pub close_behavior: Option<CloseBehavior>,
    pub launch_at_login: Option<bool>,
    pub launch_minimized: Option<bool>,
    pub default_start_delay_seconds: Option<u32>,
    pub locale: Option<String>,
    pub theme: Option<String>,
    pub notifications: Option<NotificationSettings>,
    pub logs: Option<LogSettings>,
}

fn default_log_level() -> String {
    "info".into()
}

fn default_retention_days() -> u32 {
    14
}

fn default_max_file_size_mb() -> u32 {
    20
}

fn default_max_files_per_profile() -> u32 {
    5
}
