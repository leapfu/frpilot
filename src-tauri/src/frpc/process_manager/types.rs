use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Child;
use std::time::{Duration, Instant};

use crate::domain::connection::{ConnectionSnapshot, ProcessState, TunnelRuntimeState};

pub(crate) const MAX_LOG_LINES: usize = 400;
pub(crate) const STOP_TIMEOUT: Duration = Duration::from_secs(5);
pub(crate) const LATENCY_INTERVAL: Duration = Duration::from_secs(2);
pub(crate) const HEALTH_CHECK_INTERVAL: Duration = Duration::from_secs(15);
pub(crate) const HEALTH_GRACE: Duration = Duration::from_secs(45);
pub(crate) const WAKE_CONFIRM_DELAY: Duration = Duration::from_secs(2);
pub(crate) const MAX_CONSECUTIVE_CRASHES: u32 = 5;
pub(crate) const STABLE_RUNTIME: Duration = Duration::from_secs(30);
pub(crate) const CRASH_WINDOW: Duration = Duration::from_secs(15);
pub(crate) const MAX_BACKOFF: Duration = Duration::from_secs(60);

/// Generation for a new `start()` reservation placeholder.
pub(crate) fn next_reservation_generation(existing_generation: Option<u64>) -> u64 {
    existing_generation
        .map(|generation| generation.saturating_add(1))
        .unwrap_or(1)
}

/// Generation assigned when a real child is spawned into the registry.
///
/// Keeps a `Starting` reservation's generation; otherwise bumps so stale
/// exit/health watchers exit on reconnect.
pub(crate) fn resolve_spawn_generation(
    existing: Option<(ProcessState, u64, bool)>,
) -> u64 {
    match existing {
        Some((ProcessState::Starting, generation, false)) => generation,
        Some((_, generation, _)) => generation.saturating_add(1),
        None => 1,
    }
}

#[derive(Clone)]
pub(crate) struct LaunchSpec {
    pub runtime_id: String,
    pub runtime_version: String,
    pub runtime_path: PathBuf,
    pub config_path: PathBuf,
    pub work_dir: PathBuf,
    pub reconnect_enabled: bool,
    pub server_endpoint: String,
}

pub(crate) struct ManagedProcess {
    pub profile_id: String,
    pub launch: LaunchSpec,
    pub child: Option<Child>,
    pub state: ProcessState,
    /// Bumped on every real spawn so stale exit/health watchers exit.
    pub generation: u64,
    pub started_at: Instant,
    pub started_at_rfc3339: String,
    pub last_error: Option<String>,
    pub reconnect_attempt: u32,
    pub consecutive_crashes: u32,
    pub permanent_failure: bool,
    pub cancel_reconnect: bool,
    pub tunnel_states: HashMap<String, String>,
    pub health_failures: u32,
    pub latency_ms: Option<u32>,
    pub force_health: bool,
}

pub(crate) struct ReconnectDecision {
    pub launch: LaunchSpec,
    pub reconnect_attempt: u32,
    pub consecutive_crashes: u32,
    pub delay: Duration,
    pub snapshot: ConnectionSnapshot,
    pub exit_message: String,
}

impl ManagedProcess {
    /// Kill the live child without taking it, so `watch_exit` can observe the
    /// status and run the normal reconnect path.
    pub(crate) fn kill_child_in_place(&mut self) -> bool {
        let Some(child) = self.child.as_mut() else {
            return false;
        };
        let _ = child.kill();
        true
    }

    pub(crate) fn placeholder(
        profile_id: impl Into<String>,
        launch: LaunchSpec,
        generation: u64,
        state: ProcessState,
    ) -> Self {
        Self {
            profile_id: profile_id.into(),
            launch,
            child: None,
            state,
            generation,
            started_at: Instant::now(),
            started_at_rfc3339: crate::infrastructure::time::now_rfc3339(),
            last_error: None,
            reconnect_attempt: 0,
            consecutive_crashes: 0,
            permanent_failure: false,
            cancel_reconnect: false,
            tunnel_states: HashMap::new(),
            health_failures: 0,
            latency_ms: None,
            force_health: false,
        }
    }

    pub fn to_snapshot(&self) -> ConnectionSnapshot {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reservation_generation_starts_at_one_and_bumps() {
        assert_eq!(next_reservation_generation(None), 1);
        assert_eq!(next_reservation_generation(Some(1)), 2);
        assert_eq!(next_reservation_generation(Some(7)), 8);
    }

    #[test]
    fn spawn_keeps_starting_reservation_generation() {
        assert_eq!(
            resolve_spawn_generation(Some((ProcessState::Starting, 3, false))),
            3
        );
    }

    #[test]
    fn spawn_bumps_on_reconnect_or_running_replace() {
        assert_eq!(
            resolve_spawn_generation(Some((ProcessState::Reconnecting, 3, false))),
            4
        );
        assert_eq!(
            resolve_spawn_generation(Some((ProcessState::Running, 3, true))),
            4
        );
        assert_eq!(
            resolve_spawn_generation(Some((ProcessState::Starting, 3, true))),
            4,
            "Starting with a child is not a reservation"
        );
    }

    #[test]
    fn spawn_defaults_when_empty() {
        assert_eq!(resolve_spawn_generation(None), 1);
    }
}

