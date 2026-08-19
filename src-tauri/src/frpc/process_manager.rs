use std::collections::{HashMap, VecDeque};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};

use crate::domain::connection::{
    ConnectionSnapshot, ConnectionStateChangedEvent, LogLineEvent, ProcessState, TunnelRuntimeState,
};
use crate::domain::settings::LogSettings;
use crate::error::{AppError, AppResult};
use crate::frpc::health_checker;
use crate::frpc::log_writer;
use crate::infrastructure::time::now_rfc3339;

const MAX_LOG_LINES: usize = 400;
const STOP_TIMEOUT: Duration = Duration::from_secs(5);
const LATENCY_INTERVAL: Duration = Duration::from_secs(2);
const HEALTH_CHECK_INTERVAL: Duration = Duration::from_secs(15);
const HEALTH_GRACE: Duration = Duration::from_secs(45);
const WAKE_CONFIRM_DELAY: Duration = Duration::from_secs(2);
const MAX_CONSECUTIVE_CRASHES: u32 = 5;
const STABLE_RUNTIME: Duration = Duration::from_secs(30);
const CRASH_WINDOW: Duration = Duration::from_secs(15);
const MAX_BACKOFF: Duration = Duration::from_secs(60);

pub struct ProcessRegistry {
    inner: Mutex<HashMap<String, ManagedProcess>>,
    logs: Mutex<HashMap<String, VecDeque<LogLineEvent>>>,
    app_data_dir: PathBuf,
    log_settings: Mutex<LogSettings>,
}

#[derive(Clone)]
struct LaunchSpec {
    runtime_id: String,
    runtime_version: String,
    runtime_path: PathBuf,
    config_path: PathBuf,
    work_dir: PathBuf,
    reconnect_enabled: bool,
    server_endpoint: String,
}

struct ManagedProcess {
    profile_id: String,
    launch: LaunchSpec,
    child: Option<Child>,
    state: ProcessState,
    started_at: Instant,
    started_at_rfc3339: String,
    last_error: Option<String>,
    reconnect_attempt: u32,
    consecutive_crashes: u32,
    permanent_failure: bool,
    cancel_reconnect: bool,
    tunnel_states: HashMap<String, String>,
    health_failures: u32,
    latency_ms: Option<u32>,
    force_health: bool,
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
        {
            let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
            if let Some(existing) = guard.get_mut(profile_id) {
                if existing.state.is_active() {
                    return Ok(existing.to_snapshot());
                }
                existing.cancel_reconnect = true;
            }
        }

        let launch = LaunchSpec {
            runtime_id: runtime_id.to_string(),
            runtime_version: runtime_version.to_string(),
            runtime_path: runtime_path.to_path_buf(),
            config_path: config_path.to_path_buf(),
            work_dir: work_dir.to_path_buf(),
            reconnect_enabled,
            server_endpoint: server_endpoint.trim().to_string(),
        };

        self.spawn_process(app, profile_id, launch, 0, 0)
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

    fn spawn_process(
        self: &Arc<Self>,
        app: &AppHandle,
        profile_id: &str,
        launch: LaunchSpec,
        reconnect_attempt: u32,
        consecutive_crashes: u32,
    ) -> AppResult<ConnectionSnapshot> {
        let starting = ConnectionSnapshot {
            profile_id: profile_id.to_string(),
            state: if reconnect_attempt > 0 {
                ProcessState::Reconnecting
            } else {
                ProcessState::Starting
            },
            pid: None,
            runtime_id: Some(launch.runtime_id.clone()),
            runtime_version: Some(launch.runtime_version.clone()),
            started_at: Some(now_rfc3339()),
            last_error: None,
            tunnel_states: Vec::new(),
            latency_ms: None,
        };
        emit_state(app, &starting);

        let mut child = Command::new(&launch.runtime_path)
            .arg("-c")
            .arg(&launch.config_path)
            .current_dir(&launch.work_dir)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|error| AppError::Internal(format!("failed to start frpc: {error}")))?;

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let pid = child.id();
        let started_at_rfc3339 = now_rfc3339();
        let _ = crate::frpc::orphan::write_pid_record(
            &launch.work_dir,
            &crate::frpc::orphan::PidRecord {
                profile_id: profile_id.to_string(),
                pid,
                config_path: launch.config_path.to_string_lossy().into_owned(),
                runtime_path: launch.runtime_path.to_string_lossy().into_owned(),
            },
        );

        {
            let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
            guard.insert(
                profile_id.to_string(),
                ManagedProcess {
                    profile_id: profile_id.to_string(),
                    launch: launch.clone(),
                    child: Some(child),
                    state: ProcessState::Running,
                    started_at: Instant::now(),
                    started_at_rfc3339: started_at_rfc3339.clone(),
                    last_error: None,
                    reconnect_attempt,
                    consecutive_crashes,
                    permanent_failure: false,
                    cancel_reconnect: false,
                    tunnel_states: HashMap::new(),
                    health_failures: 0,
                    latency_ms: None,
                    force_health: false,
                },
            );
        }

        if let Some(stdout) = stdout {
            spawn_log_reader(
                Arc::clone(self),
                app.clone(),
                profile_id.to_string(),
                "stdout".into(),
                stdout,
            );
        }
        if let Some(stderr) = stderr {
            spawn_log_reader(
                Arc::clone(self),
                app.clone(),
                profile_id.to_string(),
                "stderr".into(),
                stderr,
            );
        }

        let registry = Arc::clone(self);
        let watcher_app = app.clone();
        let watcher_profile = profile_id.to_string();
        thread::spawn(move || {
            registry.watch_exit(&watcher_app, &watcher_profile);
        });

        let health_registry = Arc::clone(self);
        let health_app = app.clone();
        let health_profile = profile_id.to_string();
        thread::spawn(move || {
            health_registry.watch_health(&health_app, &health_profile);
        });

        let snapshot = ConnectionSnapshot {
            profile_id: profile_id.to_string(),
            state: ProcessState::Running,
            pid: Some(pid),
            runtime_id: Some(launch.runtime_id),
            runtime_version: Some(launch.runtime_version),
            started_at: Some(started_at_rfc3339),
            last_error: None,
            tunnel_states: Vec::new(),
            latency_ms: None,
        };
        emit_state(app, &snapshot);

        let boot_log = LogLineEvent {
            profile_id: profile_id.to_string(),
            stream: "system".into(),
            level: "INFO".into(),
            message: if reconnect_attempt > 0 {
                format!("frpc reconnected (pid {pid}, attempt {reconnect_attempt})")
            } else {
                format!("frpc started (pid {pid})")
            },
            timestamp: now_rfc3339(),
        };
        self.push_log(app, boot_log);

        Ok(snapshot)
    }

    fn watch_exit(self: &Arc<Self>, app: &AppHandle, profile_id: &str) {
        loop {
            thread::sleep(Duration::from_millis(400));
            let exit_status = {
                let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
                let Some(process) = guard.get_mut(profile_id) else {
                    return;
                };
                if matches!(
                    process.state,
                    ProcessState::Stopping | ProcessState::Stopped
                ) {
                    return;
                }
                if process.state == ProcessState::Reconnecting {
                    return;
                }
                let Some(child) = process.child.as_mut() else {
                    return;
                };
                match child.try_wait() {
                    Ok(Some(status)) => Some(status),
                    Ok(None) => None,
                    Err(error) => {
                        let work_dir = process.launch.work_dir.clone();
                        process.state = ProcessState::Failed;
                        process.last_error = Some(format!("failed to poll frpc: {error}"));
                        process.child = None;
                        let snapshot = process.to_snapshot();
                        drop(guard);
                        crate::frpc::orphan::clear_pid_record(&work_dir);
                        emit_state(app, &snapshot);
                        return;
                    }
                }
            };

            if let Some(status) = exit_status {
                let work_dir = {
                    let guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
                    guard
                        .get(profile_id)
                        .map(|process| process.launch.work_dir.clone())
                };
                if let Some(work_dir) = work_dir.as_ref() {
                    crate::frpc::orphan::clear_pid_record(work_dir);
                }

                let decision = {
                    let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
                    let Some(process) = guard.get_mut(profile_id) else {
                        return;
                    };
                    if matches!(process.state, ProcessState::Stopping) || process.cancel_reconnect {
                        process.child = None;
                        return;
                    }

                    let lived = process.started_at.elapsed();
                    let failed = !status.success();
                    let exit_message = if failed {
                        format!("frpc exited unexpectedly with code {:?}", status.code())
                    } else {
                        "frpc exited".into()
                    };

                    if process.permanent_failure || is_permanent_failure_message(&exit_message) {
                        process.child = None;
                        process.state = ProcessState::Failed;
                        process.last_error =
                            Some(process.last_error.clone().unwrap_or(exit_message.clone()));
                        let snapshot = process.to_snapshot();
                        drop(guard);
                        emit_state(app, &snapshot);
                        self.push_log(
                            app,
                            LogLineEvent {
                                profile_id: profile_id.to_string(),
                                stream: "system".into(),
                                level: "ERROR".into(),
                                message: snapshot.last_error.clone().unwrap_or(exit_message),
                                timestamp: now_rfc3339(),
                            },
                        );
                        return;
                    }

                    let mut consecutive_crashes = process.consecutive_crashes;
                    let mut reconnect_attempt = process.reconnect_attempt;
                    if lived >= STABLE_RUNTIME {
                        consecutive_crashes = 0;
                        reconnect_attempt = 0;
                    } else if should_count_as_crash(lived) {
                        consecutive_crashes = consecutive_crashes.saturating_add(1);
                    }

                    if !process.launch.reconnect_enabled || !failed {
                        process.child = None;
                        process.state = if failed {
                            ProcessState::Failed
                        } else {
                            ProcessState::Stopped
                        };
                        process.last_error = if failed {
                            Some(exit_message.clone())
                        } else {
                            None
                        };
                        let snapshot = process.to_snapshot();
                        drop(guard);
                        emit_state(app, &snapshot);
                        self.push_log(
                            app,
                            LogLineEvent {
                                profile_id: profile_id.to_string(),
                                stream: "system".into(),
                                level: if failed {
                                    "ERROR".into()
                                } else {
                                    "INFO".into()
                                },
                                message: snapshot
                                    .last_error
                                    .clone()
                                    .unwrap_or_else(|| "frpc exited".into()),
                                timestamp: now_rfc3339(),
                            },
                        );
                        return;
                    }

                    if consecutive_crashes >= MAX_CONSECUTIVE_CRASHES {
                        let message = format!(
                            "reconnect circuit breaker tripped after {consecutive_crashes} rapid crashes"
                        );
                        process.child = None;
                        process.state = ProcessState::Failed;
                        process.last_error = Some(message.clone());
                        process.consecutive_crashes = consecutive_crashes;
                        let snapshot = process.to_snapshot();
                        drop(guard);
                        emit_state(app, &snapshot);
                        self.push_log(
                            app,
                            LogLineEvent {
                                profile_id: profile_id.to_string(),
                                stream: "system".into(),
                                level: "ERROR".into(),
                                message,
                                timestamp: now_rfc3339(),
                            },
                        );
                        return;
                    }

                    reconnect_attempt = reconnect_attempt.saturating_add(1);
                    let delay = reconnect_delay(reconnect_attempt);
                    let launch = process.launch.clone();
                    process.child = None;
                    process.state = ProcessState::Reconnecting;
                    process.reconnect_attempt = reconnect_attempt;
                    process.consecutive_crashes = consecutive_crashes;
                    process.last_error = Some(format!(
                        "{exit_message}; reconnecting in {}s (attempt {reconnect_attempt})",
                        delay.as_secs()
                    ));
                    let snapshot = process.to_snapshot();
                    ReconnectDecision {
                        launch,
                        reconnect_attempt,
                        consecutive_crashes,
                        delay,
                        snapshot,
                        exit_message,
                    }
                };

                emit_state(app, &decision.snapshot);
                self.push_log(
                    app,
                    LogLineEvent {
                        profile_id: profile_id.to_string(),
                        stream: "system".into(),
                        level: "WARN".into(),
                        message: decision
                            .snapshot
                            .last_error
                            .clone()
                            .unwrap_or(decision.exit_message),
                        timestamp: now_rfc3339(),
                    },
                );

                if !self.wait_for_reconnect(profile_id, decision.delay) {
                    let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
                    if let Some(process) = guard.get_mut(profile_id) {
                        process.state = ProcessState::Stopped;
                        process.last_error = None;
                        let snapshot = process.to_snapshot();
                        drop(guard);
                        emit_state(app, &snapshot);
                    } else {
                        emit_state(app, &ConnectionSnapshot::stopped(profile_id));
                    }
                    return;
                }

                match self.spawn_process(
                    app,
                    profile_id,
                    decision.launch,
                    decision.reconnect_attempt,
                    decision.consecutive_crashes,
                ) {
                    Ok(_) => return,
                    Err(error) => {
                        let message = format!("reconnect spawn failed: {error}");
                        {
                            let mut guard =
                                self.inner.lock().unwrap_or_else(|error| error.into_inner());
                            if let Some(process) = guard.get_mut(profile_id) {
                                process.state = ProcessState::Failed;
                                process.last_error = Some(message.clone());
                                let snapshot = process.to_snapshot();
                                drop(guard);
                                emit_state(app, &snapshot);
                            }
                        }
                        self.push_log(
                            app,
                            LogLineEvent {
                                profile_id: profile_id.to_string(),
                                stream: "system".into(),
                                level: "ERROR".into(),
                                message,
                                timestamp: now_rfc3339(),
                            },
                        );
                        return;
                    }
                }
            }
        }
    }

    fn wait_for_reconnect(&self, profile_id: &str, delay: Duration) -> bool {
        let deadline = Instant::now() + delay;
        while Instant::now() < deadline {
            {
                let guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
                match guard.get(profile_id) {
                    Some(process)
                        if process.cancel_reconnect
                            || matches!(
                                process.state,
                                ProcessState::Stopping | ProcessState::Stopped
                            ) =>
                    {
                        return false;
                    }
                    None => return false,
                    _ => {}
                }
            }
            thread::sleep(Duration::from_millis(200));
        }
        let guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
        match guard.get(profile_id) {
            Some(process) => {
                !process.cancel_reconnect && matches!(process.state, ProcessState::Reconnecting)
            }
            None => false,
        }
    }

    fn push_log(&self, app: &AppHandle, event: LogLineEvent) {
        {
            let mut guard = self.logs.lock().unwrap_or_else(|error| error.into_inner());
            let buffer = guard.entry(event.profile_id.clone()).or_default();
            buffer.push_back(event.clone());
            while buffer.len() > MAX_LOG_LINES {
                buffer.pop_front();
            }
        }

        if let Ok(settings) = self.log_settings.lock() {
            log_writer::append_line(
                &self.app_data_dir,
                &settings,
                &event.profile_id,
                &event.timestamp,
                &event.stream,
                &event.level,
                &event.message,
            );
        }

        let mut state_changed = false;
        {
            let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
            if let Some(process) = guard.get_mut(&event.profile_id) {
                let before = process.tunnel_states.clone();
                apply_tunnel_state_from_log(process, &event.message);
                if process.tunnel_states != before {
                    state_changed = true;
                }
                if is_permanent_failure_message(&event.message) {
                    process.permanent_failure = true;
                    process.cancel_reconnect = true;
                    process.state = ProcessState::Failed;
                    process.last_error = Some(event.message.clone());
                    if let Some(mut child) = process.child.take() {
                        let _ = child.kill();
                    }
                    state_changed = true;
                }
                if state_changed {
                    let snapshot = process.to_snapshot();
                    drop(guard);
                    emit_state(app, &snapshot);
                }
            }
        }

        let _ = app.emit("connection://log", event);
    }

    fn watch_health(self: &Arc<Self>, app: &AppHandle, profile_id: &str) {
        thread::sleep(Duration::from_secs(1));
        let mut last_health = Instant::now();
        let mut last_wall = std::time::SystemTime::now();
        loop {
            let wall_now = std::time::SystemTime::now();
            let wall_gap = wall_now.duration_since(last_wall).unwrap_or(Duration::ZERO);
            let after_suspend = health_checker::wall_clock_suggests_suspend(wall_gap);
            last_wall = wall_now;

            let (endpoint, allow_restart, urgent) = {
                let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
                let Some(process) = guard.get_mut(profile_id) else {
                    return;
                };
                if matches!(
                    process.state,
                    ProcessState::Stopped | ProcessState::Failed | ProcessState::Stopping
                ) {
                    return;
                }
                if !matches!(process.state, ProcessState::Running)
                    || process.launch.server_endpoint.is_empty()
                {
                    (None, false, false)
                } else {
                    let forced = process.force_health;
                    process.force_health = false;
                    let urgent = after_suspend || forced;
                    let allow_restart = process.launch.reconnect_enabled
                        && (urgent
                            || (process.started_at.elapsed() >= HEALTH_GRACE
                                && last_health.elapsed() >= HEALTH_CHECK_INTERVAL));
                    (
                        Some(process.launch.server_endpoint.clone()),
                        allow_restart,
                        urgent,
                    )
                }
            };

            let mut latency = endpoint
                .as_deref()
                .and_then(health_checker::probe_latency_ms);

            if urgent && allow_restart && latency.is_none() && endpoint.is_some() {
                thread::sleep(WAKE_CONFIRM_DELAY);
                latency = endpoint
                    .as_deref()
                    .and_then(health_checker::probe_latency_ms);
            }

            let action = {
                let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
                let Some(process) = guard.get_mut(profile_id) else {
                    return;
                };
                if !matches!(process.state, ProcessState::Running) {
                    None
                } else {
                    process.latency_ms = latency;
                    let snapshot = process.to_snapshot();
                    let child = if allow_restart {
                        last_health = Instant::now();
                        if latency.is_some() {
                            process.health_failures = 0;
                            None
                        } else {
                            let needed = if urgent { 1 } else { 2 };
                            process.health_failures = process.health_failures.saturating_add(1);
                            if process.health_failures >= needed {
                                process.health_failures = 0;
                                process.child.take()
                            } else {
                                None
                            }
                        }
                    } else {
                        None
                    };
                    Some((snapshot, child, urgent))
                }
            };

            if let Some((snapshot, child, urgent)) = action {
                emit_metrics(app, &snapshot);
                if let Some(mut child) = child {
                    self.push_log(
                        app,
                        LogLineEvent {
                            profile_id: profile_id.to_string(),
                            stream: "system".into(),
                            level: "WARN".into(),
                            message: if urgent {
                                "frps unreachable after wake/network change; restarting frpc".into()
                            } else {
                                "frps unreachable; restarting frpc for recovery".into()
                            },
                            timestamp: now_rfc3339(),
                        },
                    );
                    let _ = child.kill();
                    let _ = child.wait();
                }
            }

            thread::sleep(LATENCY_INTERVAL);
        }
    }
}

struct ReconnectDecision {
    launch: LaunchSpec,
    reconnect_attempt: u32,
    consecutive_crashes: u32,
    delay: Duration,
    snapshot: ConnectionSnapshot,
    exit_message: String,
}

impl ManagedProcess {
    fn to_snapshot(&self) -> ConnectionSnapshot {
        let mut tunnel_states: Vec<TunnelRuntimeState> = self
            .tunnel_states
            .iter()
            .map(|(name, state)| TunnelRuntimeState {
                name: name.clone(),
                state: state.clone(),
            })
            .collect();
        tunnel_states.sort_by(|left, right| left.name.cmp(&right.name));
        ConnectionSnapshot {
            profile_id: self.profile_id.clone(),
            state: self.state.clone(),
            pid: self.child.as_ref().map(Child::id),
            runtime_id: Some(self.launch.runtime_id.clone()),
            runtime_version: Some(self.launch.runtime_version.clone()),
            started_at: Some(self.started_at_rfc3339.clone()),
            last_error: self.last_error.clone(),
            tunnel_states,
            latency_ms: self.latency_ms,
        }
    }
}

fn spawn_log_reader<R: std::io::Read + Send + 'static>(
    registry: Arc<ProcessRegistry>,
    app: AppHandle,
    profile_id: String,
    stream: String,
    reader: R,
) {
    thread::spawn(move || {
        let buffered = BufReader::new(reader);
        for line in buffered.lines() {
            match line {
                Ok(raw) => {
                    let message = redact_log_line(&raw);
                    let level = infer_level(&message);
                    registry.push_log(
                        &app,
                        LogLineEvent {
                            profile_id: profile_id.clone(),
                            stream: stream.clone(),
                            level,
                            message,
                            timestamp: now_rfc3339(),
                        },
                    );
                }
                Err(_) => break,
            }
        }
    });
}

fn emit_state(app: &AppHandle, snapshot: &ConnectionSnapshot) {
    emit_metrics(app, snapshot);
    crate::desktop::refresh_tray(app);
    crate::desktop::notify_connection_change(app, snapshot);
}

fn emit_metrics(app: &AppHandle, snapshot: &ConnectionSnapshot) {
    let _ = app.emit(
        "connection://state-changed",
        ConnectionStateChangedEvent {
            snapshot: snapshot.clone(),
        },
    );
}

fn infer_level(message: &str) -> String {
    let lower = message.to_ascii_lowercase();
    if lower.contains("error") || lower.contains("failed") {
        "ERROR".into()
    } else if lower.contains("warn") {
        "WARN".into()
    } else {
        "INFO".into()
    }
}

fn apply_tunnel_state_from_log(process: &mut ManagedProcess, message: &str) {
    let lower = message.to_ascii_lowercase();
    let Some(name) = extract_proxy_name(message) else {
        return;
    };
    if lower.contains("start error")
        || lower.contains("start proxy error")
        || (lower.contains("proxy") && lower.contains("error") && lower.contains("failed"))
    {
        process.tunnel_states.insert(name, "error".into());
    } else if lower.contains("start proxy success")
        || lower.contains("proxy added")
        || lower.contains("start success")
    {
        process.tunnel_states.insert(name, "online".into());
    }
}

fn extract_proxy_name(message: &str) -> Option<String> {
    let start = message.find('[')?;
    let end = message[start + 1..].find(']')?;
    let name = message[start + 1..start + 1 + end].trim();
    if name.is_empty() || name.contains(' ') && name.len() > 64 {
        return None;
    }
    // Ignore common non-proxy brackets
    let lower = name.to_ascii_lowercase();
    if lower == "frpc" || lower.starts_with("i ") || lower.contains('/') {
        return None;
    }
    Some(name.to_string())
}

pub fn reconnect_delay(attempt: u32) -> Duration {
    // attempt 1 => 1s, 2 => 2s, 3 => 4s ... capped at 60s
    let shift = attempt.saturating_sub(1).min(6);
    let secs = 1u64
        .checked_shl(shift)
        .unwrap_or(60)
        .min(MAX_BACKOFF.as_secs());
    Duration::from_secs(secs)
}

pub fn should_count_as_crash(lived: Duration) -> bool {
    lived < CRASH_WINDOW
}

pub fn is_permanent_failure_message(message: &str) -> bool {
    let lower = message.to_ascii_lowercase();
    lower.contains("login to server failed")
        || lower.contains("authorization failed")
        || lower.contains("authentication failed")
        || lower.contains("token rejected")
        || lower.contains("invalid token")
        || lower.contains("auth failed")
        || lower.contains("config verify")
        || lower.contains("no such file")
        || lower.contains("permission denied")
}

pub fn redact_log_line(line: &str) -> String {
    let mut output = line.to_string();
    for key in ["auth.token", "token", "password", "secret"] {
        if let Some(redacted) = redact_key_value(&output, key) {
            output = redacted;
        }
    }
    output
}

fn redact_key_value(input: &str, key: &str) -> Option<String> {
    let lower = input.to_ascii_lowercase();
    let key_lower = key.to_ascii_lowercase();
    let idx = lower.find(&key_lower)?;
    let after_key = &input[idx + key.len()..];
    let eq_offset = after_key.find('=')?;
    let value_start = idx + key.len() + eq_offset + 1;
    let rest = input[value_start..].trim_start();
    let (prefix, _) = input.split_at(value_start);
    let trimmed_prefix = prefix.trim_end();

    if let Some(rest) = rest.strip_prefix('"') {
        if let Some(end) = rest.find('"') {
            return Some(format!("{trimmed_prefix}=\"***\"{}", &rest[(end + 1)..]));
        }
    }

    let mut chars = rest.chars();
    let mut consumed = 0;
    for ch in chars.by_ref() {
        if ch.is_whitespace() || ch == ',' || ch == '}' || ch == ']' {
            break;
        }
        consumed += ch.len_utf8();
    }
    Some(format!("{trimmed_prefix}=***{}", &rest[consumed..]))
}

#[cfg(test)]
mod tests {
    use super::{
        is_permanent_failure_message, reconnect_delay, redact_log_line, should_count_as_crash,
        ProcessRegistry,
    };
    use crate::domain::settings::LogSettings;
    use std::path::PathBuf;
    use std::time::{Duration, Instant};

    #[test]
    fn redacts_token_assignments() {
        let line = r#"auth.token = "super-secret" login ok"#;
        let redacted = redact_log_line(line);
        assert!(redacted.contains("***"));
        assert!(!redacted.contains("super-secret"));
    }

    #[test]
    fn backoff_grows_and_caps_at_60s() {
        assert_eq!(reconnect_delay(1), Duration::from_secs(1));
        assert_eq!(reconnect_delay(2), Duration::from_secs(2));
        assert_eq!(reconnect_delay(3), Duration::from_secs(4));
        assert_eq!(reconnect_delay(7), Duration::from_secs(60));
        assert_eq!(reconnect_delay(20), Duration::from_secs(60));
    }

    #[test]
    fn classifies_auth_failures_as_permanent() {
        assert!(is_permanent_failure_message(
            "login to server failed: token rejected"
        ));
        assert!(is_permanent_failure_message("authorization failed"));
        assert!(!is_permanent_failure_message("connection refused"));
    }

    #[test]
    fn short_runtime_counts_as_crash() {
        assert!(should_count_as_crash(Duration::from_secs(3)));
        assert!(!should_count_as_crash(Duration::from_secs(20)));
    }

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
}
