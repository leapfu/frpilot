use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ProcessState {
    Stopped,
    Starting,
    Running,
    Reconnecting,
    Stopping,
    Failed,
}

impl ProcessState {
    pub fn is_active(&self) -> bool {
        matches!(
            self,
            Self::Starting | Self::Running | Self::Reconnecting | Self::Stopping
        )
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TunnelRuntimeState {
    pub name: String,
    pub state: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionSnapshot {
    pub profile_id: String,
    pub state: ProcessState,
    pub pid: Option<u32>,
    pub runtime_id: Option<String>,
    pub runtime_version: Option<String>,
    pub started_at: Option<String>,
    pub last_error: Option<String>,
    #[serde(default)]
    pub tunnel_states: Vec<TunnelRuntimeState>,
    #[serde(default)]
    pub latency_ms: Option<u32>,
}

impl ConnectionSnapshot {
    pub fn stopped(profile_id: impl Into<String>) -> Self {
        Self {
            profile_id: profile_id.into(),
            state: ProcessState::Stopped,
            pid: None,
            runtime_id: None,
            runtime_version: None,
            started_at: None,
            last_error: None,
            tunnel_states: Vec::new(),
            latency_ms: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogLineEvent {
    pub profile_id: String,
    pub stream: String,
    pub level: String,
    pub message: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionStateChangedEvent {
    pub snapshot: ConnectionSnapshot,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchFailure {
    pub profile_id: String,
    pub profile_name: String,
    pub error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchConnectionResult {
    pub succeeded: Vec<ConnectionSnapshot>,
    pub failed: Vec<BatchFailure>,
}
