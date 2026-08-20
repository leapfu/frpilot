use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::commands::{current_locale, AppState};
use crate::domain::connection::{ConnectionSnapshot, ProcessState};
use crate::frpc::process_manager::is_permanent_failure_message;
use crate::i18n::{t, tf};

pub fn notify_connection_change(app: &AppHandle, snapshot: &ConnectionSnapshot) {
    let app = app.clone();
    let snapshot = snapshot.clone();
    let _ = app.clone().run_on_main_thread(move || {
        notify_connection_change_now(&app, &snapshot);
    });
}

fn notify_connection_change_now(app: &AppHandle, snapshot: &ConnectionSnapshot) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let locale = current_locale(&state);
    let prefs = state
        .settings
        .try_lock()
        .ok()
        .map(|guard| guard.notifications.clone())
        .unwrap_or_else(|| crate::domain::settings::AppSettings::default().notifications);

    let name = profile_display_name(&state, &snapshot.profile_id);
    let (title, body) = match snapshot.state {
        ProcessState::Running if prefs.connected => (
            t(locale, "notify.connected_title").to_string(),
            tf(locale, "notify.connected_body", &[("name", &name)]),
        ),
        ProcessState::Failed => {
            let err = snapshot
                .last_error
                .as_deref()
                .unwrap_or_else(|| t(locale, "notify.unknown_error"));
            if is_permanent_failure_message(err) {
                if !prefs.auth_failed {
                    return;
                }
                (
                    t(locale, "notify.auth_title").to_string(),
                    tf(
                        locale,
                        "notify.auth_body",
                        &[("name", &name), ("error", err)],
                    ),
                )
            } else {
                if !prefs.disconnected {
                    return;
                }
                (
                    t(locale, "notify.error_title").to_string(),
                    tf(
                        locale,
                        "notify.error_body",
                        &[("name", &name), ("error", err)],
                    ),
                )
            }
        }
        ProcessState::Reconnecting if prefs.disconnected => {
            let err = snapshot
                .last_error
                .as_deref()
                .unwrap_or_else(|| t(locale, "notify.reconnect_ready"));
            (
                t(locale, "notify.reconnect_title").to_string(),
                tf(
                    locale,
                    "notify.reconnect_body",
                    &[("name", &name), ("error", err)],
                ),
            )
        }
        _ => return,
    };

    let _ = app.notification().builder().title(title).body(body).show();
}

pub fn notify_update_available(app: &AppHandle, version: &str) {
    let locale = app
        .try_state::<AppState>()
        .map(|state| current_locale(&state))
        .unwrap_or_default();
    let _ = app
        .notification()
        .builder()
        .title(t(locale, "notify.update_title"))
        .body(tf(locale, "notify.update_body", &[("version", version)]))
        .show();
}

fn profile_display_name(state: &AppState, profile_id: &str) -> String {
    // try_lock: connection start emits notifications while it may still hold AppState.db.
    let Some(db) = crate::commands::try_lock_db(state) else {
        return profile_id.to_string();
    };
    crate::application::profile_service::get_profile(&db, profile_id)
        .map(|profile| profile.name)
        .unwrap_or_else(|_| profile_id.to_string())
}
