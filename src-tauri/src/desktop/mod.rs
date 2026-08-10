mod notifications;

pub use notifications::notify_connection_change;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, AppHandle, Manager,
};

use crate::commands::AppState;
use crate::domain::connection::ProcessState;

pub fn setup_tray(app: &App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "打开主窗口", true, None::<&str>)?;
    let start_all = MenuItem::with_id(app, "start_all", "启动全部", true, None::<&str>)?;
    let stop_all = MenuItem::with_id(app, "stop_all", "停止全部", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &start_all, &stop_all, &separator, &quit])?;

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
        .on_menu_event(|app, event| match event.id().as_ref() {
            "show" => show_main_window(app),
            "start_all" => {
                if let Some(state) = app.try_state::<AppState>() {
                    if let Ok(db) = state.db.lock() {
                        let _ = crate::application::connection_service::start_all_profiles(
                            app,
                            &db,
                            state.credentials.as_ref(),
                            &state.app_data_dir,
                            &state.processes,
                        );
                    }
                    refresh_tray_tooltip(app);
                }
            }
            "stop_all" => {
                if let Some(state) = app.try_state::<AppState>() {
                    if let Ok(db) = state.db.lock() {
                        let _ = crate::application::connection_service::stop_all_profiles(
                            app,
                            &db,
                            &state.app_data_dir,
                            &state.processes,
                        );
                    }
                    refresh_tray_tooltip(app);
                }
            }
            "quit" => quit_application(app),
            _ => {}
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

pub fn refresh_tray_tooltip(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id("main-tray") {
        let _ = tray.set_tooltip(Some(tray_tooltip(app)));
    }
}

fn tray_tooltip(app: &AppHandle) -> String {
    let Some(state) = app.try_state::<AppState>() else {
        return "FRPC Desktop".into();
    };
    let snapshots = state.processes.snapshots();
    let running = snapshots
        .iter()
        .filter(|item| matches!(item.state, ProcessState::Running | ProcessState::Reconnecting))
        .count();
    let failed = snapshots
        .iter()
        .filter(|item| matches!(item.state, ProcessState::Failed))
        .count();
    if failed > 0 {
        format!("FRPC Desktop · {running} 已连接 · {failed} 异常")
    } else {
        format!("FRPC Desktop · {running} 已连接")
    }
}
