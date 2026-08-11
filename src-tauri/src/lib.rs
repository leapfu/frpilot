mod application;
mod commands;
mod desktop;
mod domain;
mod error;
mod frpc;
mod infrastructure;

use std::sync::{Arc, Mutex};

use commands::AppState;
use domain::runtime::{RuntimeProbeRequest, RuntimeProbeResult};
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
}

#[tauri::command]
fn get_app_info() -> AppInfo {
    AppInfo {
        app_name: "FRPC Desktop",
        app_version: env!("CARGO_PKG_VERSION"),
        platform: std::env::consts::OS,
        architecture: std::env::consts::ARCH,
        tauri_available: true,
    }
}

#[tauri::command]
fn probe_frpc_runtime(request: RuntimeProbeRequest) -> RuntimeProbeResult {
    frpc::runtime_probe::probe(request)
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
fn open_app_data_dir(app: tauri::AppHandle) -> AppResult<()> {
    use tauri_plugin_opener::OpenerExt;
    let state = app
        .try_state::<commands::AppState>()
        .ok_or_else(|| AppError::Internal("app state unavailable".into()))?;
    let path = state.app_data_dir.clone();
    app.opener()
        .open_path(path.to_string_lossy().as_ref(), None::<&str>)
        .map_err(|error| AppError::Internal(format!("failed to open app data dir: {error}")))?;
    Ok(())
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
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None::<Vec<&'static str>>))
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let app_data_dir = open_app_data(app).map_err(|error| {
                Box::<dyn std::error::Error>::from(error.to_string())
            })?;
            let database = Database::open(&app_data_dir.join("frpc-desktop.db")).map_err(
                |error| Box::<dyn std::error::Error>::from(error.to_string()),
            )?;
            let _ = application::runtime_service::backfill_runtime_sizes(&database);
            let _ = application::runtime_service::ensure_initial_runtime(&database, &app_data_dir);
            let settings = settings_store::load(&app_data_dir).map_err(|error| {
                Box::<dyn std::error::Error>::from(error.to_string())
            })?;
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
                    "orphan cleanup: scanned={}, terminated={}, stale_removed={}",
                    orphan_report.scanned,
                    orphan_report.terminated.len(),
                    orphan_report.stale_removed
                );
            }

            let auto_targets = application::profile_service::list_profiles(&database)
                .unwrap_or_default()
                .into_iter()
                .filter(|profile| profile.auto_start)
                .map(|profile| (profile.id, profile.start_delay_seconds))
                .collect::<Vec<_>>();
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
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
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
                        if let Some(state) = window.try_state::<AppState>() {
                            state.processes.stop_all(window.app_handle());
                        }
                    }
                    CloseBehavior::Tray => {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                    CloseBehavior::Ask => {
                        api.prevent_close();
                        let _ = window.show();
                        let _ = window.set_focus();
                        let _ = window.emit("app://close-requested", ());
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            probe_frpc_runtime,
            hide_to_tray,
            quit_application,
            open_app_data_dir,
            commands::settings::get_settings,
            commands::settings::update_settings,
            commands::profile::list_profiles,
            commands::profile::get_profile,
            commands::profile::create_profile,
            commands::profile::update_profile,
            commands::profile::switch_profile_runtime,
            commands::profile::set_profile_token,
            commands::profile::delete_profile,
            commands::profile::list_deleted_profiles,
            commands::profile::restore_profile,
            commands::proxy::list_proxies,
            commands::proxy::get_proxy,
            commands::proxy::create_tcp_proxy,
            commands::proxy::update_tcp_proxy,
            commands::proxy::create_proxy,
            commands::proxy::update_proxy,
            commands::proxy::delete_proxy,
            commands::runtime::list_runtimes,
            commands::runtime::discover_system_runtimes,
            commands::runtime::discover_runtimes_in_folder,
            commands::runtime::import_custom_runtime,
            commands::runtime::list_official_releases,
            commands::runtime::download_official_runtime,
            commands::runtime::list_runtime_referrers,
            commands::runtime::delete_runtime,
            commands::runtime::cleanup_unused_runtimes,
            commands::config::preview_profile_config,
            commands::config::export_profile_config,
            commands::config::preview_import_toml,
            commands::config::import_profile_toml,
            commands::config::verify_and_save_profile_config,
            commands::config::list_config_backups,
            commands::config::restore_config_backup,
            commands::diagnostics::check_local_port,
            commands::diagnostics::run_diagnostics,
            commands::workspace::list_profile_summaries,
            commands::workspace::list_runtime_summaries,
            commands::connection::start_profile,
            commands::connection::stop_profile,
            commands::connection::restart_profile,
            commands::connection::start_all_profiles,
            commands::connection::stop_all_profiles,
            commands::connection::get_connection,
            commands::connection::list_connections,
            commands::connection::recent_logs,
        ])
        .run(tauri::generate_context!())
        .expect("error while running FRPC Desktop");
}
