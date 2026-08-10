use std::sync::Arc;

use crate::domain::connection::ProcessState;
use crate::domain::views::{
    profile_summary, runtime_summary, ProfileSummaryView, RuntimeSummaryView,
};
use crate::error::AppResult;
use crate::frpc::process_manager::ProcessRegistry;
use crate::infrastructure::database::{profile_repo, proxy_repo, runtime_repo, Database};

pub fn list_profile_summaries(
    db: &Database,
    processes: &Arc<ProcessRegistry>,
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
        let mut summary = profile_summary(&profile, &proxies, runtime.as_ref());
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
        if let Some(started_at) = connection.started_at {
            summary.uptime = Some(started_at);
        }
        if let Some(version) = connection.runtime_version {
            summary.runtime_version = version;
        }
        summaries.push(summary);
    }

    Ok(summaries)
}

pub fn list_runtime_summaries(db: &Database) -> AppResult<Vec<RuntimeSummaryView>> {
    let runtimes = runtime_repo::list(db.connection())?;
    let mut summaries = Vec::with_capacity(runtimes.len());
    for runtime in runtimes {
        let count = runtime_repo::count_profiles(db.connection(), &runtime.id)?;
        summaries.push(runtime_summary(&runtime, count));
    }
    Ok(summaries)
}
