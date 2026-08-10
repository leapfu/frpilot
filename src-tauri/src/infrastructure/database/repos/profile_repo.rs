use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::profile::{RuntimePolicy, ServerProfile};
use crate::error::{AppError, AppResult};
use crate::infrastructure::time::now_rfc3339;

pub fn insert(conn: &Connection, profile: &ServerProfile) -> AppResult<()> {
    conn.execute(
        "
        INSERT INTO profiles (
            id, name, server_addr, server_port, auth_type, credential_id,
            runtime_policy, runtime_id, auto_start, start_delay_seconds,
            connect_timeout_seconds, reconnect_enabled, note, config_revision,
            created_at, updated_at, deleted_at
        ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6,
            ?7, ?8, ?9, ?10,
            ?11, ?12, ?13, ?14,
            ?15, ?16, ?17
        )
        ",
        params![
            profile.id,
            profile.name,
            profile.server_addr,
            profile.server_port,
            profile.auth_type,
            profile.credential_id,
            profile.runtime_policy.as_str(),
            profile.runtime_id,
            profile.auto_start as i64,
            profile.start_delay_seconds,
            profile.connect_timeout_seconds,
            profile.reconnect_enabled as i64,
            profile.note,
            profile.config_revision,
            profile.created_at,
            profile.updated_at,
            profile.deleted_at,
        ],
    )?;
    Ok(())
}

pub fn update(conn: &Connection, profile: &ServerProfile) -> AppResult<()> {
    let changed = conn.execute(
        "
        UPDATE profiles SET
            name = ?2,
            server_addr = ?3,
            server_port = ?4,
            auth_type = ?5,
            credential_id = ?6,
            runtime_policy = ?7,
            runtime_id = ?8,
            auto_start = ?9,
            start_delay_seconds = ?10,
            connect_timeout_seconds = ?11,
            reconnect_enabled = ?12,
            note = ?13,
            config_revision = ?14,
            updated_at = ?15,
            deleted_at = ?16
        WHERE id = ?1
        ",
        params![
            profile.id,
            profile.name,
            profile.server_addr,
            profile.server_port,
            profile.auth_type,
            profile.credential_id,
            profile.runtime_policy.as_str(),
            profile.runtime_id,
            profile.auto_start as i64,
            profile.start_delay_seconds,
            profile.connect_timeout_seconds,
            profile.reconnect_enabled as i64,
            profile.note,
            profile.config_revision,
            profile.updated_at,
            profile.deleted_at,
        ],
    )?;

    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "profile not found: {}",
            profile.id
        )));
    }

    Ok(())
}

pub fn soft_delete(conn: &Connection, id: &str) -> AppResult<()> {
    let now = now_rfc3339();
    let changed = conn.execute(
        "
        UPDATE profiles
        SET deleted_at = ?2, updated_at = ?2
        WHERE id = ?1 AND deleted_at IS NULL
        ",
        params![id, now],
    )?;

    if changed == 0 {
        return Err(AppError::NotFound(format!("profile not found: {id}")));
    }

    Ok(())
}

pub fn restore(conn: &Connection, id: &str) -> AppResult<()> {
    let now = now_rfc3339();
    let changed = conn.execute(
        "
        UPDATE profiles
        SET deleted_at = NULL, updated_at = ?2
        WHERE id = ?1 AND deleted_at IS NOT NULL
        ",
        params![id, now],
    )?;

    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "deleted profile not found: {id}"
        )));
    }

    Ok(())
}

pub fn get_any(conn: &Connection, id: &str) -> AppResult<Option<ServerProfile>> {
    conn.query_row(
        "
        SELECT
            id, name, server_addr, server_port, auth_type, credential_id,
            runtime_policy, runtime_id, auto_start, start_delay_seconds,
            connect_timeout_seconds, reconnect_enabled, note, config_revision,
            created_at, updated_at, deleted_at
        FROM profiles
        WHERE id = ?1
        ",
        params![id],
        map_profile,
    )
    .optional()
    .map_err(AppError::from)
}

pub fn list_deleted(conn: &Connection) -> AppResult<Vec<ServerProfile>> {
    let mut stmt = conn.prepare(
        "
        SELECT
            id, name, server_addr, server_port, auth_type, credential_id,
            runtime_policy, runtime_id, auto_start, start_delay_seconds,
            connect_timeout_seconds, reconnect_enabled, note, config_revision,
            created_at, updated_at, deleted_at
        FROM profiles
        WHERE deleted_at IS NOT NULL
        ORDER BY deleted_at DESC
        ",
    )?;

    let rows = stmt
        .query_map([], map_profile)?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn get_active(conn: &Connection, id: &str) -> AppResult<Option<ServerProfile>> {
    conn.query_row(
        "
        SELECT
            id, name, server_addr, server_port, auth_type, credential_id,
            runtime_policy, runtime_id, auto_start, start_delay_seconds,
            connect_timeout_seconds, reconnect_enabled, note, config_revision,
            created_at, updated_at, deleted_at
        FROM profiles
        WHERE id = ?1 AND deleted_at IS NULL
        ",
        params![id],
        map_profile,
    )
    .optional()
    .map_err(AppError::from)
}

pub fn list_active(conn: &Connection) -> AppResult<Vec<ServerProfile>> {
    let mut stmt = conn.prepare(
        "
        SELECT
            id, name, server_addr, server_port, auth_type, credential_id,
            runtime_policy, runtime_id, auto_start, start_delay_seconds,
            connect_timeout_seconds, reconnect_enabled, note, config_revision,
            created_at, updated_at, deleted_at
        FROM profiles
        WHERE deleted_at IS NULL
        ORDER BY created_at ASC
        ",
    )?;

    let rows = stmt
        .query_map([], map_profile)?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

fn map_profile(row: &rusqlite::Row<'_>) -> rusqlite::Result<ServerProfile> {
    let policy: String = row.get(6)?;
    Ok(ServerProfile {
        id: row.get(0)?,
        name: row.get(1)?,
        server_addr: row.get(2)?,
        server_port: row.get(3)?,
        auth_type: row.get(4)?,
        credential_id: row.get(5)?,
        runtime_policy: RuntimePolicy::parse(&policy).ok_or_else(|| {
            rusqlite::Error::FromSqlConversionFailure(
                6,
                rusqlite::types::Type::Text,
                format!("invalid runtime_policy: {policy}").into(),
            )
        })?,
        runtime_id: row.get(7)?,
        auto_start: row.get::<_, i64>(8)? != 0,
        start_delay_seconds: row.get(9)?,
        connect_timeout_seconds: row.get(10)?,
        reconnect_enabled: row.get::<_, i64>(11)? != 0,
        note: row.get(12)?,
        config_revision: row.get(13)?,
        created_at: row.get(14)?,
        updated_at: row.get(15)?,
        deleted_at: row.get(16)?,
    })
}
