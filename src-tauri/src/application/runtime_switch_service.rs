use std::fs;
use std::path::Path;
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::application::{config_service, connection_service, profile_service, runtime_service};
use crate::domain::connection::ProcessState;
use crate::domain::profile::{RuntimePolicy, ServerProfile};
use crate::error::{AppError, AppResult};
use crate::frpc::process_manager::ProcessRegistry;
use crate::i18n::{t, tf, Locale};
use crate::infrastructure::credentials::CredentialStore;
use crate::infrastructure::database::{profile_repo, Database};
use crate::infrastructure::paths;
use crate::infrastructure::time::now_rfc3339;

const HEALTH_CHECK_TIMEOUT: Duration = Duration::from_secs(2);
const HEALTH_CHECK_POLL: Duration = Duration::from_millis(200);
const MAX_CONFIG_BACKUPS: usize = 5;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SwitchProfileRuntimeRequest {
    pub runtime_policy: RuntimePolicy,
    pub runtime_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SwitchProfileRuntimeResult {
    pub profile: ServerProfile,
    pub previous_runtime_id: Option<String>,
    pub previous_runtime_version: Option<String>,
    pub target_runtime_id: String,
    pub target_runtime_version: String,
    pub was_running: bool,
    pub rolled_back: bool,
    pub restarted: bool,
    pub message: String,
}

#[derive(Clone)]
struct BindingSnapshot {
    runtime_policy: RuntimePolicy,
    runtime_id: Option<String>,
    config_revision: u32,
    config_bytes: Option<Vec<u8>>,
}

pub fn switch_profile_runtime(
    app: &AppHandle,
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &Path,
    processes: &Arc<ProcessRegistry>,
    profile_id: &str,
    request: SwitchProfileRuntimeRequest,
) -> AppResult<SwitchProfileRuntimeResult> {
    let locale = app
        .try_state::<crate::commands::AppState>()
        .map(|state| crate::commands::current_locale(&state))
        .unwrap_or_default();
    let mut profile = profile_service::get_profile(db, profile_id)?;
    validate_binding(&request.runtime_policy, &request.runtime_id)?;

    let previous_runtime = runtime_service::resolve_runtime_for_profile(
        db,
        &profile.runtime_policy,
        &profile.runtime_id,
    )
    .ok();
    let previous_runtime_id = previous_runtime.as_ref().map(|item| item.id.clone());
    let previous_runtime_version = previous_runtime.as_ref().map(|item| item.version.clone());

    let target_runtime = runtime_service::resolve_runtime_for_profile(
        db,
        &request.runtime_policy,
        &request.runtime_id,
    )?;

    let unchanged = profile.runtime_policy == request.runtime_policy
        && profile.runtime_id == request.runtime_id;
    if unchanged {
        return Ok(SwitchProfileRuntimeResult {
            profile,
            previous_runtime_id,
            previous_runtime_version,
            target_runtime_id: target_runtime.id,
            target_runtime_version: target_runtime.version,
            was_running: false,
            rolled_back: false,
            restarted: false,
            message: t(locale, "switch.unchanged").into(),
        });
    }

    let config_path = paths::profile_config_path(app_data_dir, profile_id);
    let binding = BindingSnapshot {
        runtime_policy: profile.runtime_policy.clone(),
        runtime_id: profile.runtime_id.clone(),
        config_revision: profile.config_revision,
        config_bytes: if config_path.is_file() {
            Some(fs::read(&config_path).map_err(io_error)?)
        } else {
            None
        },
    };

    // Persist intended binding before verify so config generation uses it.
    profile.runtime_policy = request.runtime_policy.clone();
    profile.runtime_id = request.runtime_id.clone();
    profile.updated_at = now_rfc3339();
    profile_repo::update(db.connection(), &profile)?;

    let verify = config_service::verify_and_save_config(db, credentials, app_data_dir, profile_id);
    let verify = match verify {
        Ok(result) if result.valid => result,
        Ok(result) => {
            restore_binding(db, profile_id, &binding)?;
            restore_config_file(&config_path, binding.config_bytes.as_deref())?;
            return Err(AppError::Validation(tf(
                locale,
                "switch.verify_failed",
                &[("error", &result.message)],
            )));
        }
        Err(error) => {
            restore_binding(db, profile_id, &binding)?;
            restore_config_file(&config_path, binding.config_bytes.as_deref())?;
            return Err(error);
        }
    };

    prune_config_backups(app_data_dir, profile_id, MAX_CONFIG_BACKUPS);

    let was_running = processes.snapshot(profile_id).state.is_active();
    if was_running {
        let _ = connection_service::stop_profile(app, app_data_dir, processes, profile_id)?;
    }

    let start_result = if was_running {
        Some(connection_service::start_profile(
            app,
            db,
            credentials,
            app_data_dir,
            processes,
            profile_id,
        ))
    } else {
        None
    };

    match start_result {
        None => {
            let profile = profile_service::get_profile(db, profile_id)?;
            let version = verify.runtime_version.clone();
            Ok(SwitchProfileRuntimeResult {
                profile,
                previous_runtime_id,
                previous_runtime_version,
                target_runtime_id: verify.runtime_id,
                target_runtime_version: version.clone(),
                was_running: false,
                rolled_back: false,
                restarted: false,
                message: tf(locale, "switch.next_connect", &[("version", &version)]),
            })
        }
        Some(Ok(snapshot)) => {
            if wait_until_healthy(processes, profile_id) {
                let profile = profile_service::get_profile(db, profile_id)?;
                let version = verify.runtime_version.clone();
                Ok(SwitchProfileRuntimeResult {
                    profile,
                    previous_runtime_id,
                    previous_runtime_version,
                    target_runtime_id: verify.runtime_id,
                    target_runtime_version: version.clone(),
                    was_running: true,
                    rolled_back: false,
                    restarted: true,
                    message: tf(locale, "switch.reconnected", &[("version", &version)]),
                })
            } else {
                let rollback_error = tf(
                    locale,
                    "switch.unhealthy",
                    &[("state", snapshot.state.as_str_for_message())],
                );
                rollback_after_failed_start(
                    app,
                    db,
                    credentials,
                    app_data_dir,
                    processes,
                    profile_id,
                    &binding,
                    &config_path,
                    previous_runtime_id,
                    previous_runtime_version,
                    &verify.runtime_id,
                    &verify.runtime_version,
                    was_running,
                    rollback_error,
                    locale,
                )
            }
        }
        Some(Err(error)) => rollback_after_failed_start(
            app,
            db,
            credentials,
            app_data_dir,
            processes,
            profile_id,
            &binding,
            &config_path,
            previous_runtime_id,
            previous_runtime_version,
            &verify.runtime_id,
            &verify.runtime_version,
            was_running,
            error.to_string(),
            locale,
        ),
    }
}

#[allow(clippy::too_many_arguments)]
fn rollback_after_failed_start(
    app: &AppHandle,
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &Path,
    processes: &Arc<ProcessRegistry>,
    profile_id: &str,
    binding: &BindingSnapshot,
    config_path: &Path,
    previous_runtime_id: Option<String>,
    previous_runtime_version: Option<String>,
    target_runtime_id: &str,
    target_runtime_version: &str,
    was_running: bool,
    failure: String,
    locale: Locale,
) -> AppResult<SwitchProfileRuntimeResult> {
    let _ = connection_service::stop_profile(app, app_data_dir, processes, profile_id);
    restore_binding(db, profile_id, binding)?;
    restore_config_file(config_path, binding.config_bytes.as_deref())?;

    let mut restarted = false;
    let rollback_note;
    if was_running {
        match connection_service::start_profile(
            app,
            db,
            credentials,
            app_data_dir,
            processes,
            profile_id,
        ) {
            Ok(_) => {
                restarted = wait_until_healthy(processes, profile_id);
                if restarted {
                    rollback_note = t(locale, "switch.rollback_ok").into();
                } else {
                    rollback_note = t(locale, "switch.rollback_unhealthy").into();
                }
            }
            Err(error) => {
                rollback_note = tf(
                    locale,
                    "switch.rollback_restart_fail",
                    &[("error", &error.to_string())],
                );
            }
        }
    } else {
        rollback_note = t(locale, "switch.rollback_bound").into();
    }

    let profile = profile_service::get_profile(db, profile_id)?;
    Ok(SwitchProfileRuntimeResult {
        profile,
        previous_runtime_id,
        previous_runtime_version,
        target_runtime_id: target_runtime_id.to_string(),
        target_runtime_version: target_runtime_version.to_string(),
        was_running,
        rolled_back: true,
        restarted,
        message: tf(
            locale,
            "switch.failed",
            &[("failure", &failure), ("note", &rollback_note)],
        ),
    })
}

fn restore_binding(db: &Database, profile_id: &str, binding: &BindingSnapshot) -> AppResult<()> {
    let mut profile = profile_service::get_profile(db, profile_id)?;
    profile.runtime_policy = binding.runtime_policy.clone();
    profile.runtime_id = binding.runtime_id.clone();
    profile.config_revision = binding.config_revision;
    profile.updated_at = now_rfc3339();
    profile_repo::update(db.connection(), &profile)
}

fn restore_config_file(path: &Path, bytes: Option<&[u8]>) -> AppResult<()> {
    match bytes {
        Some(content) => {
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).map_err(io_error)?;
            }
            fs::write(path, content).map_err(io_error)
        }
        None => {
            if path.exists() {
                fs::remove_file(path).map_err(io_error)?;
            }
            Ok(())
        }
    }
}

fn wait_until_healthy(processes: &ProcessRegistry, profile_id: &str) -> bool {
    let deadline = std::time::Instant::now() + HEALTH_CHECK_TIMEOUT;
    while std::time::Instant::now() < deadline {
        let snapshot = processes.snapshot(profile_id);
        match snapshot.state {
            ProcessState::Running => return true,
            ProcessState::Failed | ProcessState::Stopped => return false,
            _ => thread::sleep(HEALTH_CHECK_POLL),
        }
    }
    matches!(processes.snapshot(profile_id).state, ProcessState::Running)
}

fn validate_binding(policy: &RuntimePolicy, runtime_id: &Option<String>) -> AppResult<()> {
    if matches!(policy, RuntimePolicy::Pinned)
        && runtime_id
            .as_ref()
            .map(|value| value.trim().is_empty())
            .unwrap_or(true)
    {
        return Err(AppError::Validation(
            "pinned runtime policy requires runtimeId".into(),
        ));
    }
    Ok(())
}

pub fn prune_config_backups(app_data_dir: &Path, profile_id: &str, keep: usize) {
    let backup_dir = paths::profile_backup_dir(app_data_dir, profile_id);
    let Ok(entries) = fs::read_dir(&backup_dir) else {
        return;
    };
    let mut files = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_file()
                && path
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.starts_with("frpc.r") && name.ends_with(".toml"))
        })
        .collect::<Vec<_>>();
    files.sort_by(|left, right| right.cmp(left));
    for path in files.into_iter().skip(keep) {
        let _ = fs::remove_file(path);
    }
}

fn io_error(error: std::io::Error) -> AppError {
    AppError::Internal(format!("filesystem error: {error}"))
}

trait ProcessStateMessage {
    fn as_str_for_message(&self) -> &'static str;
}

impl ProcessStateMessage for ProcessState {
    fn as_str_for_message(&self) -> &'static str {
        match self {
            Self::Stopped => "stopped",
            Self::Starting => "starting",
            Self::Running => "running",
            Self::Reconnecting => "reconnecting",
            Self::Stopping => "stopping",
            Self::Failed => "failed",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn prune_keeps_newest_backups_only() {
        let root = tempdir().unwrap();
        let profile_id = "p1";
        let backup_dir = paths::profile_backup_dir(root.path(), profile_id);
        fs::create_dir_all(&backup_dir).unwrap();
        for index in 1..=7 {
            let name = format!("frpc.r{index}.2026010100000{index}.toml");
            fs::write(backup_dir.join(name), b"test").unwrap();
        }

        prune_config_backups(root.path(), profile_id, 5);

        let remaining = fs::read_dir(&backup_dir)
            .unwrap()
            .flatten()
            .filter(|entry| entry.path().is_file())
            .count();
        assert_eq!(remaining, 5);
    }
}
