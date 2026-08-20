mod application;
mod commands;
mod desktop;
mod domain;
mod error;
mod frpc;
mod i18n;
mod infrastructure;

use std::sync::{Arc, Mutex};

use commands::AppState;
use domain::settings::CloseBehavior;
use error::{AppError, AppResult};
use frpc::process_manager::ProcessRegistry;
use infrastructure::credentials::SystemCredentialStore;
use infrastructure::database::Database;
use infrastructure::settings_store;
use serde::Serialize;
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    app_name: &'static str,
    app_version: &'static str,
    platform: &'static str,
    architecture: &'static str,
    tauri_available: bool,
    app_data_dir: Option<String>,
}

#[tauri::command]
fn get_app_info(app: tauri::AppHandle) -> AppInfo {
    AppInfo {
        app_name: "Frpilot",
        app_version: env!("CARGO_PKG_VERSION"),
        platform: std::env::consts::OS,
        architecture: std::env::consts::ARCH,
        tauri_available: true,
        app_data_dir: app
            .try_state::<commands::AppState>()
            .map(|state| state.app_data_dir.display().to_string()),
    }
}

#[tauri::command]
fn hide_to_tray(app: tauri::AppHandle) {
    desktop::hide_main_window(&app);
}

#[tauri::command]
fn quit_application(app: tauri::AppHandle) {
    desktop::quit_application(&app);
}

#[tauri::command]
fn open_app_data_dir(app: tauri::AppHandle) -> AppResult<String> {
    let state = app
        .try_state::<commands::AppState>()
        .ok_or_else(|| AppError::Internal("app state unavailable".into()))?;
    let path = state.app_data_dir.clone();
    std::fs::create_dir_all(&path)
        .map_err(|error| AppError::Internal(format!("failed to create app data dir: {error}")))?;
    let reveal = path.clone();
    // Finder/NSWorkspace must run on the UI thread. Do not wait here — waiting
    // on the main thread would deadlock the event loop and look like a no-op.
    app.run_on_main_thread(move || {
        if tauri_plugin_opener::reveal_item_in_dir(&reveal).is_err() {
            let _ = open_path_in_file_manager(&reveal);
        }
    })
    .map_err(|error| AppError::Internal(format!("failed to open folder: {error}")))?;
    Ok(path.display().to_string())
}

fn open_path_in_file_manager(path: &std::path::Path) -> std::io::Result<std::process::Child> {
    use std::process::Stdio;
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("/usr/bin/open")
            .arg(path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        std::process::Command::new("xdg-open")
            .arg(path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
    }
}

fn open_app_data(app: &tauri::App) -> AppResult<std::path::PathBuf> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| AppError::Internal(format!("failed to resolve app data dir: {error}")))?;
    std::fs::create_dir_all(&app_data_dir)
        .map_err(|error| AppError::Internal(format!("failed to create app data dir: {error}")))?;
    Ok(app_data_dir)
}

fn wants_launch_minimized(settings_minimized: bool) -> bool {
    settings_minimized
        || std::env::args().any(|arg| arg == "--minimized" || arg == "--launch-minimized")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None::<Vec<&'static str>>,
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let app_data_dir = open_app_data(app)
                .map_err(|error| Box::<dyn std::error::Error>::from(error.to_string()))?;
            let database = Database::open(&app_data_dir.join("frpilot.db"))
                .map_err(|error| Box::<dyn std::error::Error>::from(error.to_string()))?;
            let _ = application::runtime_service::backfill_runtime_sizes(&database);
            let _ = application::runtime_service::ensure_initial_runtime(&database, &app_data_dir);
            let settings = settings_store::load(&app_data_dir)
                .map_err(|error| Box::<dyn std::error::Error>::from(error.to_string()))?;
            let processes = Arc::new(ProcessRegistry::new(
                app_data_dir.clone(),
                settings.logs.clone(),
            ));
            let _ = frpc::log_writer::prune_logs(&app_data_dir, &settings.logs, None);
            let credentials: Arc<dyn infrastructure::credentials::CredentialStore> =
                Arc::new(SystemCredentialStore::new());

            let orphan_report = frpc::orphan::cleanup_orphaned_processes(&app_data_dir);
            if !orphan_report.terminated.is_empty() || orphan_report.stale_removed > 0 {
                eprintln!(
                    "orphan cleanup: scanned={}, terminated={}, stale_removed={}, recovered={}",
                    orphan_report.scanned,
                    orphan_report.terminated.len(),
                    orphan_report.stale_removed,
                    orphan_report.recovered_profile_ids.len()
                );
            }

            let profiles =
                application::profile_service::list_profiles(&database).unwrap_or_default();
            let mut auto_targets = profiles
                .iter()
                .filter(|profile| profile.auto_start)
                .map(|profile| (profile.id.clone(), profile.start_delay_seconds))
                .collect::<Vec<_>>();
            for recovered_id in orphan_report.recovered_profile_ids {
                if auto_targets
                    .iter()
                    .any(|(existing, _)| existing == &recovered_id)
                {
                    continue;
                }
                if let Some(profile) = profiles.iter().find(|item| item.id == recovered_id) {
                    auto_targets.push((profile.id.clone(), profile.start_delay_seconds));
                }
            }
            let base_delay = settings.default_start_delay_seconds;
            let launch_minimized = wants_launch_minimized(settings.launch_minimized);
            let launch_at_login = settings.launch_at_login;

            app.manage(AppState {
                db: Mutex::new(database),
                credentials: Arc::clone(&credentials),
                app_data_dir: app_data_dir.clone(),
                processes: Arc::clone(&processes),
                settings: Mutex::new(settings),
            });
            desktop::setup_tray(app)?;
            desktop::setup_app_menu(app)?;

            let _ = application::settings_service::apply_autostart_preference(
                app.handle(),
                launch_at_login,
            );

            if launch_minimized {
                desktop::hide_main_window(app.handle());
            }

            application::connection_service::schedule_auto_start_profiles(
                app.handle(),
                credentials,
                app_data_dir,
                processes,
                auto_targets,
                base_delay,
            );

            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::ThemeChanged(_) => {
                desktop::refresh_tray(window.app_handle());
            }
            WindowEvent::CloseRequested { api, .. } => {
                let behavior = window
                    .try_state::<AppState>()
                    .and_then(|state| {
                        state
                            .settings
                            .lock()
                            .ok()
                            .map(|guard| guard.close_behavior.clone())
                    })
                    .unwrap_or(CloseBehavior::Tray);

                match behavior {
                    CloseBehavior::Quit => {
                        api.prevent_close();
                        desktop::quit_application(window.app_handle());
                    }
                    CloseBehavior::Tray => {
                        api.prevent_close();
                        desktop::hide_main_window(window.app_handle());
                    }
                    CloseBehavior::Ask => {
                        api.prevent_close();
                        let _ = window.show();
                        let _ = window.set_focus();
                        let _ = window.emit("app://close-requested", ());
                    }
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            hide_to_tray,
            quit_application,
            open_app_data_dir,
            commands::settings::get_settings,
            commands::settings::update_settings,
            commands::profile::get_profile,
            commands::profile::create_profile,
            commands::profile::update_profile,
            commands::profile::switch_profile_runtime,
            commands::profile::set_profile_token,
            commands::profile::delete_profile,
            commands::profile::list_deleted_profiles,
            commands::proxy::list_proxies,
            commands::proxy::get_proxy,
            commands::proxy::create_proxy,
            commands::proxy::update_proxy,
            commands::proxy::delete_proxy,
            commands::runtime::discover_system_runtimes,
            commands::runtime::discover_runtimes_in_folder,
            commands::runtime::import_custom_runtime,
            commands::runtime::list_official_releases,
            commands::runtime::download_official_runtime,
            commands::runtime::delete_runtime,
            commands::runtime::cleanup_unused_runtimes,
            commands::config::preview_profile_config,
            commands::config::export_profile_config,
            commands::config::preview_import_toml,
            commands::config::import_profile_toml,
            commands::config::verify_and_save_profile_config,
            commands::config::list_config_backups,
            commands::config::restore_config_backup,
            commands::config::delete_config_backup,
            commands::diagnostics::check_local_port,
            commands::diagnostics::run_diagnostics,
            commands::workspace::list_profile_summaries,
            commands::workspace::list_runtime_summaries,
            commands::connection::start_profile,
            commands::connection::stop_profile,
            commands::connection::restart_profile,
            commands::connection::start_all_profiles,
            commands::connection::stop_all_profiles,
            commands::connection::recent_logs,
            commands::connection::nudge_connections,
            commands::updater::check_for_app_update,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Frpilot")
        .run(|app, event| match event {
            // Keep tray-only mode alive when the last window is merely hidden.
            // Explicit quit (tray「退出」/ app.exit) passes Some(code) and still exits.
            tauri::RunEvent::ExitRequested { api, code, .. } => {
                if code.is_none() {
                    if let Some(window) = app.get_webview_window("main") {
                        if !window.is_visible().unwrap_or(true) {
                            api.prevent_exit();
                        }
                    }
                }
            }
            // Safety net for ⌘Q / native Quit paths that skip our menu handler.
            tauri::RunEvent::Exit => {
                desktop::stop_all_connections(app);
            }
            // macOS Dock icon click when no windows are visible.
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } => {
                desktop::show_main_window(app);
            }
            _ => {}
        });
}
