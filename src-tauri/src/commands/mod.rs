pub mod config;
pub mod connection;
pub mod diagnostics;
pub mod profile;
pub mod proxy;
pub mod runtime;
pub mod settings;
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
