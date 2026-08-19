mod notifications;

pub use notifications::{notify_connection_change, notify_update_available};

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, AppHandle, Emitter, Manager,
};

use crate::commands::{current_locale, try_lock_db, AppState};
use crate::domain::connection::ProcessState;
use crate::i18n::{t, tf};
use crate::infrastructure::database::profile_repo;

pub fn setup_tray(app: &App) -> tauri::Result<()> {
    let menu = build_tray_menu(app.handle())?;
    let tooltip = tray_tooltip(app.handle());

    let _tray = TrayIconBuilder::with_id("main-tray")
        .icon(
            app.default_window_icon()
                .expect("missing default window icon")
                .clone(),
        )
        .menu(&menu)
        .tooltip(tooltip)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            match id {
                "show" => show_main_window(app),
                "start_all" => spawn_tray_job(app, |app, state| {
                    // Open a short-lived DB connection so we never hold AppState.db
                    // across frpc verify / process start (those emit tray refresh).
                    let Ok(db) = crate::infrastructure::database::Database::open(
                        &state.app_data_dir.join("frpilot.db"),
                    ) else {
                        return;
                    };
                    let _ = crate::application::connection_service::start_all_profiles(
                        app,
                        &db,
                        state.credentials.as_ref(),
                        &state.app_data_dir,
                        &state.processes,
                    );
                    refresh_tray(app);
                }),
                "stop_all" => spawn_tray_job(app, |app, state| {
                    let Ok(db) = crate::infrastructure::database::Database::open(
                        &state.app_data_dir.join("frpilot.db"),
                    ) else {
                        return;
                    };
                    let _ = crate::application::connection_service::stop_all_profiles(
                        app,
                        &db,
                        &state.app_data_dir,
                        &state.processes,
                    );
                    refresh_tray(app);
                }),
                "quit" => quit_application(app),
                other if other.starts_with("open:") => {
                    let profile_id = &other["open:".len()..];
                    show_main_window(app);
                    let _ = app.emit("app://open-profile", profile_id.to_string());
                }
                other if other.starts_with("toggle:") => {
                    let profile_id = other["toggle:".len()..].to_string();
                    spawn_tray_job(app, move |app, state| {
                        let snapshot = state.processes.snapshot(&profile_id);
                        if matches!(
                            snapshot.state,
                            ProcessState::Running
                                | ProcessState::Starting
                                | ProcessState::Reconnecting
                        ) {
                            let _ = crate::application::connection_service::stop_profile(
                                app,
                                &state.app_data_dir,
                                &state.processes,
                                &profile_id,
                            );
                        } else {
                            let Ok(db) = crate::infrastructure::database::Database::open(
                                &state.app_data_dir.join("frpilot.db"),
                            ) else {
                                return;
                            };
                            let _ = crate::application::connection_service::start_profile(
                                app,
                                &db,
                                state.credentials.as_ref(),
                                &state.app_data_dir,
                                &state.processes,
                                &profile_id,
                            );
                        }
                        refresh_tray(app);
                    });
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

pub fn hide_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

pub fn quit_application(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        state.processes.stop_all(app);
    }
    app.exit(0);
}

pub fn refresh_tray(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id("main-tray") {
        let _ = tray.set_tooltip(Some(tray_tooltip(app)));
        if let Ok(menu) = build_tray_menu(app) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}

fn build_tray_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let locale = app
        .try_state::<AppState>()
        .map(|state| current_locale(&state))
        .unwrap_or_default();
    let show = MenuItem::with_id(app, "show", t(locale, "tray.show"), true, None::<&str>)?;
    let start_all = MenuItem::with_id(
        app,
        "start_all",
        t(locale, "tray.start_all"),
        true,
        None::<&str>,
    )?;
    let stop_all = MenuItem::with_id(
        app,
        "stop_all",
        t(locale, "tray.stop_all"),
        true,
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", t(locale, "tray.quit"), true, None::<&str>)?;

    let mut items: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        vec![&show, &start_all, &stop_all];

    let profile_items = profile_menu_items(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    if !profile_items.is_empty() {
        items.push(&separator);
        for item in &profile_items {
            items.push(item);
        }
        items.push(&sep2);
    } else {
        items.push(&separator);
    }
    items.push(&quit);

    Menu::with_items(app, &items)
}

fn spawn_tray_job<F>(app: &AppHandle, job: F)
where
    F: FnOnce(&AppHandle, &AppState) + Send + 'static,
{
    let app = app.clone();
    std::thread::spawn(move || {
        if let Some(state) = app.try_state::<AppState>() {
            job(&app, &state);
        }
    });
}

fn profile_menu_items(app: &AppHandle) -> tauri::Result<Vec<MenuItem<tauri::Wry>>> {
    let Some(state) = app.try_state::<AppState>() else {
        return Ok(Vec::new());
    };
    let locale = current_locale(&state);
    // Must not wait: connection start holds this mutex and then refreshes the tray.
    let Some(db) = try_lock_db(&state) else {
        return Ok(Vec::new());
    };
    let Ok(profiles) = profile_repo::list_active(db.connection()) else {
        return Ok(Vec::new());
    };

    let mut items = Vec::new();
    for profile in profiles.into_iter().take(8) {
        let snapshot = state
            .processes
            .try_snapshot(&profile.id)
            .unwrap_or_else(|| crate::domain::connection::ConnectionSnapshot::stopped(&profile.id));
        let marker = match snapshot.state {
            ProcessState::Running => "●",
            ProcessState::Reconnecting | ProcessState::Starting => "◌",
            ProcessState::Failed => "!",
            _ => "○",
        };
        let action = if matches!(
            snapshot.state,
            ProcessState::Running | ProcessState::Starting | ProcessState::Reconnecting
        ) {
            t(locale, "tray.stop")
        } else {
            t(locale, "tray.start")
        };
        let label = format!("{marker} {} · {action}", profile.name);
        items.push(MenuItem::with_id(
            app,
            format!("toggle:{}", profile.id),
            label,
            true,
            None::<&str>,
        )?);
        items.push(MenuItem::with_id(
            app,
            format!("open:{}", profile.id),
            format!("{} {}", t(locale, "tray.open"), profile.name),
            true,
            None::<&str>,
        )?);
    }
    Ok(items)
}

fn tray_tooltip(app: &AppHandle) -> String {
    let Some(state) = app.try_state::<AppState>() else {
        return "Frpilot".into();
    };
    let snapshots = state.processes.try_snapshots().unwrap_or_default();
    let running = snapshots
        .iter()
        .filter(|item| {
            matches!(
                item.state,
                ProcessState::Running | ProcessState::Reconnecting
            )
        })
        .count();
    let failed = snapshots
        .iter()
        .filter(|item| matches!(item.state, ProcessState::Failed))
        .count();
    let locale = current_locale(&state);
    let running_s = running.to_string();
    let failed_s = failed.to_string();
    if failed > 0 {
        tf(
            locale,
            "tray.tooltip_fail",
            &[("running", &running_s), ("failed", &failed_s)],
        )
    } else {
        tf(locale, "tray.tooltip_ok", &[("running", &running_s)])
    }
}
