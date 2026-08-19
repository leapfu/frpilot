use std::collections::HashMap;
use std::sync::Arc;

use crate::domain::connection::ProcessState;
use crate::domain::views::{profile_summary, ProfileSummaryView};
use crate::error::AppResult;
use crate::frpc::process_manager::ProcessRegistry;
use crate::i18n::Locale;
use crate::infrastructure::database::{profile_repo, proxy_repo, runtime_repo, Database};

pub fn list_profile_summaries(
    db: &Database,
    processes: &Arc<ProcessRegistry>,
    locale: Locale,
) -> AppResult<Vec<ProfileSummaryView>> {
    let profiles = profile_repo::list_active(db.connection())?;
    let mut summaries = Vec::with_capacity(profiles.len());

    for profile in profiles {
        let proxies = proxy_repo::list_by_profile(db.connection(), &profile.id)?;
        let runtime = match &profile.runtime_id {
            Some(runtime_id) => runtime_repo::get(db.connection(), runtime_id)?,
            None => None,
        };
        let runtime = match (runtime, &profile.runtime_policy) {
            (None, crate::domain::profile::RuntimePolicy::Recommended) => {
                runtime_repo::find_recommended(db.connection())?
            }
            (runtime, _) => runtime,
        };
        let mut summary = profile_summary(&profile, &proxies, runtime.as_ref(), locale);
        let connection = processes.snapshot(&profile.id);
        summary.state = match connection.state {
            ProcessState::Running => "running".into(),
            ProcessState::Starting => "starting".into(),
            ProcessState::Reconnecting => "reconnecting".into(),
            ProcessState::Stopping => "stopping".into(),
            ProcessState::Failed => "failed".into(),
            ProcessState::Stopped => "stopped".into(),
        };
        summary.last_error = connection.last_error;
        summary.latency = connection.latency_ms;
        if let Some(started_at) = connection.started_at {
            summary.uptime = Some(started_at);
        }
        if let Some(version) = connection.runtime_version {
            summary.runtime_version = version;
        }

        let known: HashMap<&str, &str> = connection
            .tunnel_states
            .iter()
            .map(|item| (item.name.as_str(), item.state.as_str()))
            .collect();
        for tunnel in &mut summary.tunnels {
            if let Some(state) = known.get(tunnel.name.as_str()) {
                tunnel.state = (*state).to_string();
                continue;
            }
            tunnel.state = match connection.state {
                ProcessState::Running => "online".into(),
                ProcessState::Failed => "error".into(),
                ProcessState::Starting | ProcessState::Reconnecting => "offline".into(),
                ProcessState::Stopping | ProcessState::Stopped => "offline".into(),
            };
        }

        summaries.push(summary);
    }

    Ok(summaries)
}
