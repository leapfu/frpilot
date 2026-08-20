mod events;
mod lifecycle;
mod log;
mod policy;
mod types;

use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use tauri::AppHandle;

use crate::domain::connection::{ConnectionSnapshot, LogLineEvent, ProcessState};
use crate::domain::settings::LogSettings;
use crate::error::AppResult;
use crate::infrastructure::time::now_rfc3339;

pub use policy::is_permanent_failure_message;

use events::emit_state;
use types::{LaunchSpec, ManagedProcess, STOP_TIMEOUT};
use types::next_reservation_generation;

pub struct ProcessRegistry {
    pub(crate) inner: Mutex<HashMap<String, ManagedProcess>>,
    pub(crate) logs: Mutex<HashMap<String, VecDeque<LogLineEvent>>>,
    pub(crate) app_data_dir: PathBuf,
    pub(crate) log_settings: Mutex<LogSettings>,
}

impl ProcessRegistry {
    pub fn new(app_data_dir: PathBuf, log_settings: LogSettings) -> Self {
        Self {
            inner: Mutex::new(HashMap::new()),
            logs: Mutex::new(HashMap::new()),
            app_data_dir,
            log_settings: Mutex::new(log_settings),
        }
    }

    pub fn update_log_settings(&self, settings: LogSettings) {
        if let Ok(mut guard) = self.log_settings.lock() {
            *guard = settings;
        }
    }

    pub fn is_runtime_in_use(&self, runtime_id: &str) -> bool {
        let guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
        guard.values().any(|process| {
            process.launch.runtime_id == runtime_id
                && matches!(
                    process.state,
                    ProcessState::Running
                        | ProcessState::Starting
                        | ProcessState::Reconnecting
                        | ProcessState::Stopping
                )
        })
    }

    pub fn snapshot(&self, profile_id: &str) -> ConnectionSnapshot {
        let guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
        match guard.get(profile_id) {
            Some(process) => process.to_snapshot(),
            None => ConnectionSnapshot::stopped(profile_id),
        }
    }

    /// Tray/notification refresh must never wait on this lock: `stop()` emits
    /// while other threads may still hold it, and `Mutex` is not reentrant.
    pub fn try_snapshot(&self, profile_id: &str) -> Option<ConnectionSnapshot> {
        let guard = self.try_inner()?;
        Some(match guard.get(profile_id) {
            Some(process) => process.to_snapshot(),
            None => ConnectionSnapshot::stopped(profile_id),
        })
    }

    pub fn try_snapshots(&self) -> Option<Vec<ConnectionSnapshot>> {
        let guard = self.try_inner()?;
        Some(guard.values().map(ManagedProcess::to_snapshot).collect())
    }

    /// Ask running watchers to probe immediately (wake, network return, window focus).
    pub fn nudge_health(&self) -> usize {
        let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
        let mut nudged = 0;
        for process in guard.values_mut() {
            if matches!(process.state, ProcessState::Running) {
                process.force_health = true;
                nudged += 1;
            }
        }
        nudged
    }

    fn try_inner(&self) -> Option<std::sync::MutexGuard<'_, HashMap<String, ManagedProcess>>> {
        match self.inner.try_lock() {
            Ok(guard) => Some(guard),
            Err(std::sync::TryLockError::Poisoned(error)) => Some(error.into_inner()),
            Err(std::sync::TryLockError::WouldBlock) => None,
        }
    }

    pub fn recent_logs(&self, profile_id: &str, limit: usize) -> Vec<LogLineEvent> {
        let guard = self.logs.lock().unwrap_or_else(|error| error.into_inner());
        guard
            .get(profile_id)
            .map(|buffer| buffer.iter().rev().take(limit).cloned().rev().collect())
            .unwrap_or_default()
    }

    pub fn all_recent_logs(&self, limit: usize) -> Vec<LogLineEvent> {
        let guard = self.logs.lock().unwrap_or_else(|error| error.into_inner());
        let mut lines: Vec<LogLineEvent> = guard
            .values()
            .flat_map(|buffer| buffer.iter().cloned())
            .collect();
        lines.sort_by(|left, right| left.timestamp.cmp(&right.timestamp));
        let skip = lines.len().saturating_sub(limit);
        lines.into_iter().skip(skip).collect()
    }

    #[allow(clippy::too_many_arguments)]
    pub fn start(
        self: &Arc<Self>,
        app: &AppHandle,
        profile_id: &str,
        runtime_id: &str,
        runtime_version: &str,
        runtime_path: &Path,
        config_path: &Path,
        work_dir: &Path,
        reconnect_enabled: bool,
        server_endpoint: &str,
    ) -> AppResult<ConnectionSnapshot> {
        let launch = LaunchSpec {
            runtime_id: runtime_id.to_string(),
            runtime_version: runtime_version.to_string(),
            runtime_path: runtime_path.to_path_buf(),
            config_path: config_path.to_path_buf(),
            work_dir: work_dir.to_path_buf(),
            reconnect_enabled,
            server_endpoint: server_endpoint.trim().to_string(),
        };

        let reservation_generation = {
            let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
            if let Some(existing) = guard.get(profile_id) {
                if existing.state.is_active() {
                    return Ok(existing.to_snapshot());
                }
            }
            let generation = guard
                .get(profile_id)
                .map(|process| process.generation);
            let generation = next_reservation_generation(generation);
            if let Some(existing) = guard.get_mut(profile_id) {
                existing.cancel_reconnect = true;
            }
            guard.insert(
                profile_id.to_string(),
                ManagedProcess::placeholder(
                    profile_id,
                    launch.clone(),
                    generation,
                    ProcessState::Starting,
                ),
            );
            generation
        };

        match self.spawn_process(app, profile_id, launch, 0, 0) {
            Ok(snapshot) => Ok(snapshot),
            Err(error) => {
                let mut guard = self.inner.lock().unwrap_or_else(|err| err.into_inner());
                if let Some(process) = guard.get(profile_id) {
                    if process.generation == reservation_generation
                        && process.child.is_none()
                        && matches!(process.state, ProcessState::Starting)
                    {
                        guard.remove(profile_id);
                    }
                }
                Err(error)
            }
        }
    }

    pub fn stop(&self, app: &AppHandle, profile_id: &str) -> AppResult<ConnectionSnapshot> {
        let (child, work_dir, stopping) = {
            let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
            let Some(process) = guard.get_mut(profile_id) else {
                return Ok(ConnectionSnapshot::stopped(profile_id));
            };
            process.cancel_reconnect = true;
            process.state = ProcessState::Stopping;
            let snapshot = process.to_snapshot();
            let work_dir = process.launch.work_dir.clone();
            (process.child.take(), work_dir, snapshot)
        };
        emit_state(app, &stopping);

        if let Some(mut child) = child {
            let _ = child.kill();
            let deadline = Instant::now() + STOP_TIMEOUT;
            loop {
                match child.try_wait() {
                    Ok(Some(_)) => break,
                    Ok(None) if Instant::now() < deadline => {
                        thread::sleep(Duration::from_millis(100));
                    }
                    Ok(None) => {
                        let _ = child.kill();
                        let _ = child.wait();
                        break;
                    }
                    Err(_) => {
                        let _ = child.kill();
                        break;
                    }
                }
            }
        }

        crate::frpc::orphan::clear_pid_record(&work_dir);

        {
            let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
            guard.remove(profile_id);
        }

        let snapshot = ConnectionSnapshot::stopped(profile_id);
        emit_state(app, &snapshot);
        self.push_log(
            app,
            LogLineEvent {
                profile_id: profile_id.to_string(),
                stream: "system".into(),
                level: "INFO".into(),
                message: "frpc stopped by user".into(),
                timestamp: now_rfc3339(),
            },
        );
        Ok(snapshot)
    }

    pub fn stop_all(&self, app: &AppHandle) {
        let ids: Vec<String> = {
            let guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
            guard.keys().cloned().collect()
        };
        for id in ids {
            let _ = self.stop(app, &id);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::settings::LogSettings;
    use std::process::Command;
    use std::time::{Duration, Instant};

    #[test]
    fn try_snapshot_returns_none_instead_of_deadlocking_when_held() {
        let registry =
            ProcessRegistry::new(PathBuf::from("/tmp/frpilot-test"), LogSettings::default());
        let _held = registry.inner.lock().unwrap();
        let started = Instant::now();
        assert!(registry.try_snapshot("p1").is_none());
        assert!(
            started.elapsed() < Duration::from_millis(50),
            "try_snapshot must not wait on a held process mutex"
        );
    }

    #[test]
    fn nudge_health_is_zero_when_nothing_running() {
        let registry =
            ProcessRegistry::new(PathBuf::from("/tmp/frpilot-test"), LogSettings::default());
        assert_eq!(registry.nudge_health(), 0);
    }

    #[test]
    fn kill_child_in_place_leaves_handle_for_exit_watcher() {
        let child = spawn_short_lived_child();
        let launch = LaunchSpec {
            runtime_id: "rt".into(),
            runtime_version: "0".into(),
            runtime_path: PathBuf::from("sleep"),
            config_path: PathBuf::from("cfg"),
            work_dir: PathBuf::from("."),
            reconnect_enabled: true,
            server_endpoint: "127.0.0.1:1".into(),
        };
        let mut process = ManagedProcess::placeholder("p1", launch, 1, ProcessState::Running);
        process.child = Some(child);

        assert!(process.kill_child_in_place());
        assert!(process.child.is_some(), "handle must remain for watch_exit");

        let status = process
            .child
            .as_mut()
            .unwrap()
            .wait()
            .expect("wait after kill");
        assert!(!status.success());
    }

    fn spawn_short_lived_child() -> std::process::Child {
        #[cfg(unix)]
        {
            Command::new("sleep")
                .arg("30")
                .spawn()
                .expect("spawn sleep")
        }
        #[cfg(windows)]
        {
            Command::new("ping")
                .args(["-n", "30", "127.0.0.1"])
                .spawn()
                .expect("spawn ping")
        }
    }

    #[test]
    fn start_reservation_blocks_second_active_start() {
        let registry = Arc::new(ProcessRegistry::new(
            PathBuf::from("/tmp/frpilot-test"),
            LogSettings::default(),
        ));
        let launch = LaunchSpec {
            runtime_id: "rt".into(),
            runtime_version: "0".into(),
            runtime_path: PathBuf::from("/nonexistent/frpc"),
            config_path: PathBuf::from("/tmp/cfg"),
            work_dir: PathBuf::from("/tmp"),
            reconnect_enabled: true,
            server_endpoint: String::new(),
        };
        {
            let mut guard = registry.inner.lock().unwrap();
            guard.insert(
                "p1".into(),
                ManagedProcess::placeholder("p1", launch, 1, ProcessState::Starting),
            );
        }

        // Without AppHandle we only assert the reservation gate used by start().
        let snapshot = registry.snapshot("p1");
        assert!(snapshot.state.is_active());
        assert_eq!(snapshot.state, ProcessState::Starting);

        let guard = registry.inner.lock().unwrap();
        let existing = guard.get("p1").unwrap();
        assert!(existing.state.is_active());
        // Mirrors start()'s early return when another start holds the placeholder.
        assert!(matches!(existing.state, ProcessState::Starting));
    }
}
