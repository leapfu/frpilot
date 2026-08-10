use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::proxy::{ProxyRecord, ProxyType};
use crate::error::{AppError, AppResult};
use crate::infrastructure::time::now_rfc3339;

pub fn insert(conn: &Connection, proxy: &ProxyRecord) -> AppResult<()> {
    let options_json = serde_json::to_string(&proxy.options)?;
    conn.execute(
        "
        INSERT INTO proxies (
            id, profile_id, name, proxy_type, enabled, local_ip, local_port,
            options_json, created_at, updated_at, deleted_at
        ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7,
            ?8, ?9, ?10, ?11
        )
        ",
        params![
            proxy.id,
            proxy.profile_id,
            proxy.name,
            proxy.proxy_type.as_str(),
            proxy.enabled as i64,
            proxy.local_ip,
            proxy.local_port,
            options_json,
            proxy.created_at,
            proxy.updated_at,
            proxy.deleted_at,
        ],
    )?;
    Ok(())
}

pub fn update(conn: &Connection, proxy: &ProxyRecord) -> AppResult<()> {
    let options_json = serde_json::to_string(&proxy.options)?;
    let changed = conn.execute(
        "
        UPDATE proxies SET
            name = ?2,
            proxy_type = ?3,
            enabled = ?4,
            local_ip = ?5,
            local_port = ?6,
            options_json = ?7,
            updated_at = ?8,
            deleted_at = ?9
        WHERE id = ?1
        ",
        params![
            proxy.id,
            proxy.name,
            proxy.proxy_type.as_str(),
            proxy.enabled as i64,
            proxy.local_ip,
            proxy.local_port,
            options_json,
            proxy.updated_at,
            proxy.deleted_at,
        ],
    )?;

    if changed == 0 {
        return Err(AppError::NotFound(format!("proxy not found: {}", proxy.id)));
    }

    Ok(())
}

pub fn soft_delete(conn: &Connection, id: &str) -> AppResult<()> {
    let now = now_rfc3339();
    let changed = conn.execute(
        "
        UPDATE proxies
        SET deleted_at = ?2, updated_at = ?2
        WHERE id = ?1 AND deleted_at IS NULL
        ",
        params![id, now],
    )?;

    if changed == 0 {
        return Err(AppError::NotFound(format!("proxy not found: {id}")));
    }

    Ok(())
}

pub fn soft_delete_by_profile(conn: &Connection, profile_id: &str) -> AppResult<()> {
    let now = now_rfc3339();
    conn.execute(
        "
        UPDATE proxies
        SET deleted_at = ?2, updated_at = ?2
        WHERE profile_id = ?1 AND deleted_at IS NULL
        ",
        params![profile_id, now],
    )?;
    Ok(())
}

pub fn restore_by_profile(conn: &Connection, profile_id: &str) -> AppResult<()> {
    let now = now_rfc3339();
    conn.execute(
        "
        UPDATE proxies
        SET deleted_at = NULL, updated_at = ?2
        WHERE profile_id = ?1 AND deleted_at IS NOT NULL
        ",
        params![profile_id, now],
    )?;
    Ok(())
}

pub fn get_active(conn: &Connection, id: &str) -> AppResult<Option<ProxyRecord>> {
    conn.query_row(
        "
        SELECT
            id, profile_id, name, proxy_type, enabled, local_ip, local_port,
            options_json, created_at, updated_at, deleted_at
        FROM proxies
        WHERE id = ?1 AND deleted_at IS NULL
        ",
        params![id],
        map_proxy,
    )
    .optional()
    .map_err(AppError::from)
}

pub fn list_by_profile(conn: &Connection, profile_id: &str) -> AppResult<Vec<ProxyRecord>> {
    let mut stmt = conn.prepare(
        "
        SELECT
            id, profile_id, name, proxy_type, enabled, local_ip, local_port,
            options_json, created_at, updated_at, deleted_at
        FROM proxies
        WHERE profile_id = ?1 AND deleted_at IS NULL
        ORDER BY created_at ASC
        ",
    )?;

    let rows = stmt
        .query_map(params![profile_id], map_proxy)?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn name_exists(
    conn: &Connection,
    profile_id: &str,
    name: &str,
    exclude_id: Option<&str>,
) -> AppResult<bool> {
    let count: i64 = if let Some(exclude_id) = exclude_id {
        conn.query_row(
            "
            SELECT COUNT(*) FROM proxies
            WHERE profile_id = ?1
              AND name = ?2
              AND deleted_at IS NULL
              AND id != ?3
            ",
            params![profile_id, name, exclude_id],
            |row| row.get(0),
        )?
    } else {
        conn.query_row(
            "
            SELECT COUNT(*) FROM proxies
            WHERE profile_id = ?1
              AND name = ?2
              AND deleted_at IS NULL
            ",
            params![profile_id, name],
            |row| row.get(0),
        )?
    };

    Ok(count > 0)
}

fn map_proxy(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProxyRecord> {
    let proxy_type: String = row.get(3)?;
    let options_json: String = row.get(7)?;
    let options: serde_json::Value = serde_json::from_str(&options_json).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(
            7,
            rusqlite::types::Type::Text,
            Box::new(error),
        )
    })?;

    Ok(ProxyRecord {
        id: row.get(0)?,
        profile_id: row.get(1)?,
        name: row.get(2)?,
        proxy_type: ProxyType::parse(&proxy_type).ok_or_else(|| {
            rusqlite::Error::FromSqlConversionFailure(
                3,
                rusqlite::types::Type::Text,
                format!("invalid proxy_type: {proxy_type}").into(),
            )
        })?,
        enabled: row.get::<_, i64>(4)? != 0,
        local_ip: row.get(5)?,
        local_port: row.get(6)?,
        options,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
        deleted_at: row.get(10)?,
    })
}
