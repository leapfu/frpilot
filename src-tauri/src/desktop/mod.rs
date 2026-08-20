mod notifications;

pub use notifications::{notify_connection_change, notify_update_available};

use tauri::{
    image::Image,
    menu::{CheckMenuItem, Menu, MenuBuilder, MenuItem, PredefinedMenuItem, SubmenuBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, AppHandle, Manager,
};

use crate::commands::{current_locale, try_lock_db, AppState};
use crate::domain::connection::ProcessState;
use crate::i18n::{t, tf};
use crate::infrastructure::database::profile_repo;

fn tray_base_icon() -> Image<'static> {
    Image::from_bytes(include_bytes!("../../icons/tray_icon.png")).expect("tray icon")
}

pub fn setup_tray(app: &App) -> tauri::Result<()> {
    let menu = build_tray_menu(app.handle())?;
    let tooltip = tray_summary(app.handle());
    let icon = tray_icon(app.handle());

    let _tray = {
        let builder = TrayIconBuilder::with_id("main-tray")
            .icon(icon)
            .menu(&menu)
            .tooltip(tooltip)
            .show_menu_on_left_click(false);
        #[cfg(target_os = "macos")]
        let builder = builder.icon_as_template(true);
        builder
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
            .build(app)?
    };

    Ok(())
}

pub fn show_main_window(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    {
        let _ = app.set_dock_visibility(true);
        let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
        let _ = app.show();
    }
    if let Some(window) = app.get_webview_window("main") {
        #[cfg(windows)]
        let _ = window.set_skip_taskbar(false);
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Hide the main window and keep a lightweight tray-only presence.
/// On macOS this also removes the Dock icon; tray "退出" still fully quits.
pub fn hide_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
        #[cfg(windows)]
        let _ = window.set_skip_taskbar(true);
    }
    #[cfg(target_os = "macos")]
    {
        let _ = app.set_dock_visibility(false);
        let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
    }
}

pub fn quit_application(app: &AppHandle) {
    stop_all_connections(app);
    app.exit(0);
}

/// Ensure frpc children are stopped on every exit path (tray Quit, ⌘Q, window Quit).
pub fn stop_all_connections(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        state.processes.stop_all(app);
    }
}

/// App / window menu: Quit (⌘Q / Ctrl+Q) and show window go through the same paths as tray.
pub fn setup_app_menu(app: &App) -> tauri::Result<()> {
    let locale = app
        .try_state::<AppState>()
        .map(|state| current_locale(&state))
        .unwrap_or_default();
    let show = MenuItem::with_id(
        app,
        "app_show",
        t(locale, "tray.show"),
        true,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(
        app,
        "app_quit",
        t(locale, "tray.quit"),
        true,
        Some("CmdOrCtrl+Q"),
    )?;
    // macOS: first submenu becomes the app menu; Windows: window menu bar "文件/File".
    let submenu_title = if cfg!(target_os = "macos") {
        "Frpilot"
    } else {
        t(locale, "menu.file")
    };
    let app_menu = SubmenuBuilder::new(app, submenu_title)
        .item(&show)
        .separator()
        .item(&quit)
        .build()?;
    let menu = MenuBuilder::new(app).item(&app_menu).build()?;
    app.set_menu(menu)?;
    app.on_menu_event(|app, event| match event.id().as_ref() {
        "app_show" => show_main_window(app),
        "app_quit" => quit_application(app),
        _ => {}
    });
    Ok(())
}

pub fn refresh_tray(app: &AppHandle) {
    // Tray menu/icon APIs must run on the main thread. Connection start/stop emit
    // state from worker threads; doing set_menu there can hang the invoke (UI spinner).
    let app = app.clone();
    let _ = app.clone().run_on_main_thread(move || {
        refresh_tray_now(&app);
    });
}

fn refresh_tray_now(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id("main-tray") {
        let icon = tray_icon(app);
        let _ = tray.set_tooltip(Some(tray_summary(app)));
        #[cfg(target_os = "macos")]
        let _ = tray.set_icon_with_as_template(Some(icon), true);
        #[cfg(not(target_os = "macos"))]
        let _ = tray.set_icon(Some(icon));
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
    let summary = MenuItem::with_id(app, "summary", tray_summary(app), false, None::<&str>)?;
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
    let sep_profiles = PredefinedMenuItem::separator(app)?;
    let sep_actions = PredefinedMenuItem::separator(app)?;
    let sep_quit = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", t(locale, "tray.quit"), true, None::<&str>)?;

    let profile_items = profile_menu_items(app)?;
    let mut items: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        vec![&summary, &show, &sep_profiles];
    for item in &profile_items {
        items.push(item);
    }
    if !profile_items.is_empty() {
        items.push(&sep_actions);
    }
    items.push(&start_all);
    items.push(&stop_all);
    items.push(&sep_quit);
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

fn profile_menu_items(app: &AppHandle) -> tauri::Result<Vec<CheckMenuItem<tauri::Wry>>> {
    let Some(state) = app.try_state::<AppState>() else {
        return Ok(Vec::new());
    };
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
        let active = matches!(
            snapshot.state,
            ProcessState::Running | ProcessState::Starting | ProcessState::Reconnecting
        );
        let label = match snapshot.state {
            ProcessState::Failed => format!("! {}", profile.name),
            ProcessState::Starting | ProcessState::Reconnecting => {
                format!("◌ {}", profile.name)
            }
            _ => profile.name.clone(),
        };
        items.push(CheckMenuItem::with_id(
            app,
            format!("toggle:{}", profile.id),
            label,
            true,
            active,
            None::<&str>,
        )?);
    }
    Ok(items)
}

fn tray_counts(app: &AppHandle) -> (usize, usize) {
    let Some(state) = app.try_state::<AppState>() else {
        return (0, 0);
    };
    let snapshots = state.processes.try_snapshots().unwrap_or_default();
    let running = snapshots
        .iter()
        .filter(|item| {
            matches!(
                item.state,
                ProcessState::Running | ProcessState::Reconnecting | ProcessState::Starting
            )
        })
        .count();
    let failed = snapshots
        .iter()
        .filter(|item| matches!(item.state, ProcessState::Failed))
        .count();
    (running, failed)
}

fn tray_summary(app: &AppHandle) -> String {
    let Some(state) = app.try_state::<AppState>() else {
        return "Frpilot".into();
    };
    let (running, failed) = tray_counts(app);
    let locale = current_locale(&state);
    let running_s = running.to_string();
    let failed_s = failed.to_string();
    if failed > 0 {
        tf(
            locale,
            "tray.tooltip_fail",
            &[("running", &running_s), ("failed", &failed_s)],
        )
    } else if running > 0 {
        tf(locale, "tray.tooltip_ok", &[("running", &running_s)])
    } else {
        t(locale, "tray.summary_idle").to_string()
    }
}

fn tray_icon(app: &AppHandle) -> Image<'static> {
    tint_for_platform(app, tray_base_icon())
}

fn tint_for_platform(app: &AppHandle, icon: Image<'static>) -> Image<'static> {
    // macOS template images are recolored by the system from black + alpha.
    #[cfg(target_os = "macos")]
    {
        let _ = app;
        icon
    }
    // Windows / Linux have no template tint; follow the window theme so a
    // black glyph does not vanish on a dark taskbar.
    #[cfg(not(target_os = "macos"))]
    {
        tint_template(icon, tray_fill_color(app))
    }
}

#[cfg(not(target_os = "macos"))]
fn tray_fill_color(app: &AppHandle) -> [u8; 3] {
    let dark = app
        .get_webview_window("main")
        .and_then(|window| window.theme().ok())
        .map(|theme| matches!(theme, tauri::Theme::Dark))
        .unwrap_or(true);
    if dark {
        [255, 255, 255]
    } else {
        [32, 32, 32]
    }
}

#[cfg(any(test, not(target_os = "macos")))]
fn tint_template(base: Image<'static>, fill: [u8; 3]) -> Image<'static> {
    let width = base.width();
    let height = base.height();
    let mut rgba = base.rgba().to_vec();
    for pixel in rgba.chunks_exact_mut(4) {
        if pixel[3] == 0 {
            continue;
        }
        pixel[0] = fill[0];
        pixel[1] = fill[1];
        pixel[2] = fill[2];
    }
    Image::new_owned(rgba, width, height)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tint_keeps_alpha_and_recolors() {
        let tinted = tint_template(tray_base_icon(), [255, 255, 255]);
        let some = tinted
            .rgba()
            .chunks_exact(4)
            .find(|px| px[3] > 0)
            .expect("glyph pixels");
        assert_eq!(&some[..3], &[255, 255, 255]);
    }
}
