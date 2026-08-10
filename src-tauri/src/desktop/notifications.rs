use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::commands::AppState;
use crate::domain::connection::{ConnectionSnapshot, ProcessState};
use crate::frpc::process_manager::is_permanent_failure_message;

pub fn notify_connection_change(app: &AppHandle, snapshot: &ConnectionSnapshot) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let prefs = state
        .settings
        .lock()
        .ok()
        .map(|guard| guard.notifications.clone())
        .unwrap_or_else(|| crate::domain::settings::AppSettings::default().notifications);

    let name = profile_display_name(&state, &snapshot.profile_id);
    let (title, body) = match snapshot.state {
        ProcessState::Running if prefs.connected => (
            "连接成功".to_string(),
            format!("{name} 已连接"),
        ),
        ProcessState::Failed => {
            let err = snapshot.last_error.as_deref().unwrap_or("未知错误");
            if is_permanent_failure_message(err) {
                if !prefs.auth_failed {
                    return;
                }
                ("认证失败".to_string(), format!("{name}：{err}"))
            } else {
                if !prefs.disconnected {
                    return;
                }
                ("连接异常".to_string(), format!("{name}：{err}"))
            }
        }
        ProcessState::Reconnecting if prefs.disconnected => (
            "连接中断".to_string(),
            format!(
                "{name}：{}",
                snapshot
                    .last_error
                    .as_deref()
                    .unwrap_or("准备自动重连")
            ),
        ),
        _ => return,
    };

    let _ = app
        .notification()
        .builder()
        .title(title)
        .body(body)
        .show();
}

fn profile_display_name(state: &AppState, profile_id: &str) -> String {
    let Ok(db) = state.db.lock() else {
        return profile_id.to_string();
    };
    crate::application::profile_service::get_profile(&db, profile_id)
        .map(|profile| profile.name)
        .unwrap_or_else(|_| profile_id.to_string())
}
