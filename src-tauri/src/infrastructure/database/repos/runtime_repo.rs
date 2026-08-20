use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::official::is_recommended_frpc_version;
use crate::domain::runtime::{RuntimeRecord, RuntimeSource, VerificationState};
use crate::error::{AppError, AppResult};

pub fn insert(conn: &Connection, runtime: &RuntimeRecord) -> AppResult<()> {
    conn.execute(
        "
        INSERT INTO runtimes (
            id, version, source, platform, architecture, managed_path, sha256,
            verification_state, verification_error, capabilities_key, raw_version_output,
            size_bytes, installed_at, last_checked_at
        ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7,
            ?8, ?9, ?10, ?11,
            ?12, ?13, ?14
        )
        ",
        params![
            runtime.id,
            runtime.version,
            runtime.source.as_str(),
            runtime.platform,
            runtime.architecture,
            runtime.managed_path,
            runtime.sha256,
            runtime.verification_state.as_str(),
            runtime.verification_error,
            runtime.capabilities_key,
            runtime.raw_version_output,
            runtime.size_bytes as i64,
            runtime.installed_at,
            runtime.last_checked_at,
        ],
    )?;
    Ok(())
}

pub fn get(conn: &Connection, id: &str) -> AppResult<Option<RuntimeRecord>> {
    conn.query_row(
        "
        SELECT
            id, version, source, platform, architecture, managed_path, sha256,
            verification_state, verification_error, capabilities_key, raw_version_output,
            size_bytes, installed_at, last_checked_at
        FROM runtimes
        WHERE id = ?1
        ",
        params![id],
        map_runtime,
    )
    .optional()
    .map_err(AppError::from)
}

pub fn list(conn: &Connection) -> AppResult<Vec<RuntimeRecord>> {
    let mut stmt = conn.prepare(
        "
        SELECT
            id, version, source, platform, architecture, managed_path, sha256,
            verification_state, verification_error, capabilities_key, raw_version_output,
            size_bytes, installed_at, last_checked_at
        FROM runtimes
        ORDER BY installed_at ASC
        ",
    )?;
    let rows = stmt
        .query_map([], map_runtime)?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn count_profiles(conn: &Connection, runtime_id: &str) -> AppResult<u32> {
    let count: i64 = conn.query_row(
        "
        SELECT COUNT(*) FROM profiles
        WHERE runtime_id = ?1 AND deleted_at IS NULL
        ",
        params![runtime_id],
        |row| row.get(0),
    )?;
    Ok(count as u32)
}

pub fn list_profile_names(conn: &Connection, runtime_id: &str) -> AppResult<Vec<(String, String)>> {
    let mut stmt = conn.prepare(
        "
        SELECT id, name FROM profiles
        WHERE runtime_id = ?1 AND deleted_at IS NULL
        ORDER BY name ASC
        ",
    )?;
    let rows = stmt
        .query_map(params![runtime_id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn update_size_bytes(conn: &Connection, id: &str, size_bytes: u64) -> AppResult<()> {
    conn.execute(
        "UPDATE runtimes SET size_bytes = ?1 WHERE id = ?2",
        params![size_bytes as i64, id],
    )?;
    Ok(())
}

pub fn delete(conn: &Connection, id: &str) -> AppResult<()> {
    let changed = conn.execute("DELETE FROM runtimes WHERE id = ?1", params![id])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("runtime not found: {id}")));
    }
    Ok(())
}

pub fn find_recommended(conn: &Connection) -> AppResult<Option<RuntimeRecord>> {
    if let Some(runtime) = conn
        .query_row(
            "
            SELECT
                id, version, source, platform, architecture, managed_path, sha256,
                verification_state, verification_error, capabilities_key, raw_version_output,
                size_bytes, installed_at, last_checked_at
            FROM runtimes
            WHERE source = 'bundled' AND verification_state = 'verified'
            ORDER BY installed_at DESC
            LIMIT 1
            ",
            [],
            map_runtime,
        )
        .optional()?
    {
        return Ok(Some(runtime));
    }

    let installed = list(conn)?;
    if let Some(runtime) = installed.into_iter().find(|item| {
        item.verification_state == VerificationState::Verified
            && is_recommended_frpc_version(&item.version)
    }) {
        return Ok(Some(runtime));
    }

    conn.query_row(
        "
        SELECT
            id, version, source, platform, architecture, managed_path, sha256,
            verification_state, verification_error, capabilities_key, raw_version_output,
            size_bytes, installed_at, last_checked_at
        FROM runtimes
        WHERE verification_state = 'verified'
        ORDER BY installed_at DESC
        LIMIT 1
        ",
        [],
        map_runtime,
    )
    .optional()
    .map_err(AppError::from)
}

fn map_runtime(row: &rusqlite::Row<'_>) -> rusqlite::Result<RuntimeRecord> {
    let source: String = row.get(2)?;
    let verification_state: String = row.get(7)?;
    Ok(RuntimeRecord {
        id: row.get(0)?,
        version: row.get(1)?,
        source: RuntimeSource::parse(&source).ok_or_else(|| {
            rusqlite::Error::FromSqlConversionFailure(
                2,
                rusqlite::types::Type::Text,
                format!("invalid runtime source: {source}").into(),
            )
        })?,
        platform: row.get(3)?,
        architecture: row.get(4)?,
        managed_path: row.get(5)?,
        sha256: row.get(6)?,
        verification_state: VerificationState::parse(&verification_state).ok_or_else(|| {
            rusqlite::Error::FromSqlConversionFailure(
                7,
                rusqlite::types::Type::Text,
                format!("invalid verification state: {verification_state}").into(),
            )
        })?,
        verification_error: row.get(8)?,
        capabilities_key: row.get(9)?,
        raw_version_output: row.get(10)?,
        size_bytes: row.get::<_, i64>(11)? as u64,
        installed_at: row.get(12)?,
        last_checked_at: row.get(13)?,
    })
}
