use tauri::State;

use crate::application::proxy_service;
use crate::commands::{lock_db, AppState};
use crate::domain::proxy::{
    CreateProxyRequest, CreateTcpProxyRequest, ProxyRecord, UpdateProxyRequest,
    UpdateTcpProxyRequest,
};
use crate::error::AppResult;

#[tauri::command]
pub fn list_proxies(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<Vec<ProxyRecord>> {
    let db = lock_db(&state)?;
    proxy_service::list_proxies(&db, &profile_id)
}

#[tauri::command]
pub fn get_proxy(state: State<'_, AppState>, id: String) -> AppResult<ProxyRecord> {
    let db = lock_db(&state)?;
    proxy_service::get_proxy(&db, &id)
}

#[tauri::command]
pub fn create_proxy(
    state: State<'_, AppState>,
    request: CreateProxyRequest,
) -> AppResult<ProxyRecord> {
    let db = lock_db(&state)?;
    proxy_service::create_proxy(&db, request)
}

#[tauri::command]
pub fn update_proxy(
    state: State<'_, AppState>,
    id: String,
    request: UpdateProxyRequest,
) -> AppResult<ProxyRecord> {
    let db = lock_db(&state)?;
    proxy_service::update_proxy(&db, &id, request)
}

#[tauri::command]
pub fn create_tcp_proxy(
    state: State<'_, AppState>,
    request: CreateTcpProxyRequest,
) -> AppResult<ProxyRecord> {
    let db = lock_db(&state)?;
    proxy_service::create_tcp_proxy(&db, request)
}

#[tauri::command]
pub fn update_tcp_proxy(
    state: State<'_, AppState>,
    id: String,
    request: UpdateTcpProxyRequest,
) -> AppResult<ProxyRecord> {
    let db = lock_db(&state)?;
    proxy_service::update_tcp_proxy(&db, &id, request)
}

#[tauri::command]
pub fn delete_proxy(state: State<'_, AppState>, id: String) -> AppResult<()> {
    let db = lock_db(&state)?;
    proxy_service::delete_proxy(&db, &id)
}
