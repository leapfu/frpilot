use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use tauri::AppHandle;

use crate::domain::connection::{ConnectionSnapshot, LogLineEvent, ProcessState};
use crate::error::{AppError, AppResult};
use crate::frpc::health_checker;
use crate::infrastructure::time::now_rfc3339;

use super::events::{emit_metrics, emit_state};
use super::log::spawn_log_reader;
use super::policy::{is_permanent_failure_message, reconnect_delay, should_count_as_crash};
use super::types::{
    resolve_spawn_generation, LaunchSpec, ManagedProcess, ReconnectDecision,
    HEALTH_CHECK_INTERVAL, HEALTH_GRACE, LATENCY_INTERVAL, MAX_CONSECUTIVE_CRASHES, STABLE_RUNTIME,
    WAKE_CONFIRM_DELAY,
};
use super::ProcessRegistry;

impl ProcessRegistry {
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn spawn_process(
        self: &Arc<Self>,
        app: &AppHandle,
        profile_id: &str,
        launch: LaunchSpec,
        reconnect_attempt: u32,
        consecutive_crashes: u32,
    ) -> AppResult<ConnectionSnapshot> {
        use std::process::{Command, Stdio};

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

        let generation = {
            let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
            // Keep start() reservation generation; bump on reconnect so the
            // previous health watcher (old generation) exits.
            let generation = resolve_spawn_generation(guard.get(profile_id).map(|process| {
                (
                    process.state.clone(),
                    process.generation,
                    process.child.is_some(),
                )
            }));
            guard.insert(
                profile_id.to_string(),
                ManagedProcess {
                    profile_id: profile_id.to_string(),
                    launch: launch.clone(),
                    child: Some(child),
                    state: ProcessState::Running,
                    generation,
                    started_at: Instant::now(),
                    started_at_rfc3339: started_at_rfc3339.clone(),
                    last_error: None,
                    reconnect_attempt,
                    consecutive_crashes,
                    permanent_failure: false,
                    cancel_reconnect: false,
                    tunnel_states: Default::default(),
                    health_failures: 0,
                    latency_ms: None,
                    force_health: false,
                },
            );
            generation
        };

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
            registry.watch_exit(&watcher_app, &watcher_profile, generation);
        });

        let health_registry = Arc::clone(self);
        let health_app = app.clone();
        let health_profile = profile_id.to_string();
        thread::spawn(move || {
            health_registry.watch_health(&health_app, &health_profile, generation);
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

    pub(crate) fn watch_exit(self: &Arc<Self>, app: &AppHandle, profile_id: &str, generation: u64) {
        loop {
            thread::sleep(Duration::from_millis(400));
            let exit_status = {
                let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
                let Some(process) = guard.get_mut(profile_id) else {
                    return;
                };
                if process.generation != generation {
                    return;
                }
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
                        .filter(|process| process.generation == generation)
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
                    if process.generation != generation {
                        return;
                    }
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
                        if process.generation != generation {
                            return;
                        }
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

    pub(crate) fn wait_for_reconnect(&self, profile_id: &str, delay: Duration) -> bool {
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

    pub(crate) fn watch_health(
        self: &Arc<Self>,
        app: &AppHandle,
        profile_id: &str,
        generation: u64,
    ) {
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
                if process.generation != generation {
                    return;
                }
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
                if process.generation != generation {
                    return;
                }
                if !matches!(process.state, ProcessState::Running) {
                    None
                } else {
                    process.latency_ms = latency;
                    let snapshot = process.to_snapshot();
                    let killed = if allow_restart {
                        last_health = Instant::now();
                        if latency.is_some() {
                            process.health_failures = 0;
                            false
                        } else {
                            let needed = if urgent { 1 } else { 2 };
                            process.health_failures = process.health_failures.saturating_add(1);
                            if process.health_failures >= needed {
                                process.health_failures = 0;
                                // Kill in place — do not take/wait — so watch_exit
                                // observes the exit and runs reconnect.
                                process.kill_child_in_place()
                            } else {
                                false
                            }
                        }
                    } else {
                        false
                    };
                    Some((snapshot, killed, urgent))
                }
            };

            if let Some((snapshot, killed, urgent)) = action {
                emit_metrics(app, &snapshot);
                if killed {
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
                }
            }

            thread::sleep(LATENCY_INTERVAL);
        }
    }
}
