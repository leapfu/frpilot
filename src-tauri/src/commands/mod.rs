pub mod config;
pub mod connection;
pub mod diagnostics;
pub mod profile;
pub mod proxy;
pub mod runtime;
pub mod settings;
pub mod updater;
pub mod workspace;

use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};

use crate::domain::settings::AppSettings;
use crate::error::{AppError, AppResult};
use crate::frpc::process_manager::ProcessRegistry;
use crate::infrastructure::credentials::CredentialStore;
use crate::infrastructure::database::Database;

pub struct AppState {
    pub db: Mutex<Database>,
    pub credentials: Arc<dyn CredentialStore>,
    pub app_data_dir: PathBuf,
    pub processes: Arc<ProcessRegistry>,
    pub settings: Mutex<AppSettings>,
}

pub(crate) fn lock_db(state: &AppState) -> AppResult<MutexGuard<'_, Database>> {
    state
        .db
        .lock()
        .map_err(|_| AppError::Internal("database lock is poisoned".into()))
}

/// Non-blocking DB access for tray/notification paths that may run while a
/// connection command already holds the mutex. Waiting here would deadlock.
pub(crate) fn try_lock_db(state: &AppState) -> Option<MutexGuard<'_, Database>> {
    state.db.try_lock().ok()
}

pub(crate) fn current_locale(state: &AppState) -> crate::i18n::Locale {
    // try_lock: tray/notify must not block if settings are briefly held elsewhere.
    state
        .settings
        .try_lock()
        .ok()
        .map(|guard| crate::i18n::Locale::parse(&guard.locale))
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::settings::AppSettings;
    use crate::frpc::process_manager::ProcessRegistry;
    use crate::infrastructure::credentials::MemoryCredentialStore;
    use std::time::{Duration, Instant};

    fn test_state() -> AppState {
        AppState {
            db: Mutex::new(Database::open_in_memory().expect("in-memory db")),
            credentials: Arc::new(MemoryCredentialStore::default()),
            app_data_dir: PathBuf::from("/tmp/frpilot-test"),
            processes: Arc::new(ProcessRegistry::new(
                PathBuf::from("/tmp/frpilot-test"),
                AppSettings::default().logs,
            )),
            settings: Mutex::new(AppSettings::default()),
        }
    }

    #[test]
    fn try_lock_db_returns_none_instead_of_deadlocking_when_held() {
        let state = test_state();
        let _held = lock_db(&state).expect("first lock");
        let started = Instant::now();
        assert!(try_lock_db(&state).is_none());
        assert!(
            started.elapsed() < Duration::from_millis(50),
            "try_lock must not wait on a held mutex"
        );
    }
}
