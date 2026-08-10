use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum CloseBehavior {
    Tray,
    Quit,
    Ask,
}

impl CloseBehavior {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Tray => "tray",
            Self::Quit => "quit",
            Self::Ask => "ask",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationSettings {
    pub connected: bool,
    pub disconnected: bool,
    pub auth_failed: bool,
    pub update_available: bool,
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
}
