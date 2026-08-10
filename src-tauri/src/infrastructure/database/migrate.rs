use rusqlite::Connection;

use crate::error::AppResult;
use crate::infrastructure::time::now_rfc3339;

const SCHEMA_V1: &str = r#"
CREATE TABLE profiles (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    server_addr TEXT NOT NULL,
    server_port INTEGER NOT NULL,
    auth_type TEXT NOT NULL DEFAULT 'token',
    credential_id TEXT,
    runtime_policy TEXT NOT NULL,
    runtime_id TEXT,
    auto_start INTEGER NOT NULL DEFAULT 0,
    start_delay_seconds INTEGER NOT NULL DEFAULT 0,
    connect_timeout_seconds INTEGER NOT NULL DEFAULT 10,
    reconnect_enabled INTEGER NOT NULL DEFAULT 1,
    note TEXT,
    config_revision INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);

CREATE TABLE proxies (
    id TEXT PRIMARY KEY NOT NULL,
    profile_id TEXT NOT NULL,
    name TEXT NOT NULL,
    proxy_type TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    local_ip TEXT NOT NULL DEFAULT '127.0.0.1',
    local_port INTEGER NOT NULL,
    options_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    FOREIGN KEY (profile_id) REFERENCES profiles(id)
);

CREATE UNIQUE INDEX idx_proxies_profile_name_active
ON proxies(profile_id, name)
WHERE deleted_at IS NULL;

CREATE INDEX idx_proxies_profile_id
ON proxies(profile_id);

CREATE TABLE runtimes (
    id TEXT PRIMARY KEY NOT NULL,
    version TEXT NOT NULL,
    source TEXT NOT NULL,
    platform TEXT NOT NULL,
    architecture TEXT NOT NULL,
    managed_path TEXT NOT NULL,
    sha256 TEXT,
    verification_state TEXT NOT NULL,
    verification_error TEXT,
    capabilities_key TEXT NOT NULL,
    raw_version_output TEXT,
    installed_at TEXT NOT NULL,
    last_checked_at TEXT NOT NULL
);

CREATE TABLE credential_references (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL,
    provider TEXT NOT NULL,
    provider_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE config_revisions (
    id TEXT PRIMARY KEY NOT NULL,
    profile_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    runtime_id TEXT NOT NULL,
    file_path TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    validation_state TEXT NOT NULL,
    created_reason TEXT NOT NULL,
    created_at TEXT NOT NULL,
    keep INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (profile_id) REFERENCES profiles(id)
);

CREATE TABLE connection_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    profile_id TEXT NOT NULL,
    runtime_id TEXT NOT NULL,
    config_revision INTEGER NOT NULL,
    process_id INTEGER,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    end_reason TEXT,
    exit_code INTEGER,
    last_error_code TEXT,
    FOREIGN KEY (profile_id) REFERENCES profiles(id)
);

CREATE TABLE app_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    schema_version INTEGER NOT NULL,
    settings_json TEXT NOT NULL
);

INSERT INTO app_settings (id, schema_version, settings_json)
VALUES (
    1,
    1,
    '{"schemaVersion":1,"locale":"zh-CN","theme":"system","closeBehavior":"ask","launchAtLogin":false,"launchMinimized":false,"defaultStartDelaySeconds":0,"notifications":{"connected":true,"disconnected":true,"authFailed":true,"updateAvailable":true},"logs":{"level":"info","retentionDays":14,"maxFileSizeMb":20,"maxFilesPerProfile":5}}'
);
"#;

pub fn migrate(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL
        );
        ",
    )?;

    let current: i64 = conn.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |row| row.get(0),
    )?;

    if current < 1 {
        apply_version(conn, 1, SCHEMA_V1)?;
    }

    if current < 2 {
        apply_version(
            conn,
            2,
            "ALTER TABLE runtimes ADD COLUMN size_bytes INTEGER NOT NULL DEFAULT 0;",
        )?;
    }

    Ok(())
}

fn apply_version(conn: &Connection, version: i64, sql: &str) -> AppResult<()> {
    let tx = conn.unchecked_transaction()?;
    tx.execute_batch(sql)?;
    tx.execute(
        "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
        rusqlite::params![version, now_rfc3339()],
    )?;
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    #[test]
    fn applies_schema_v1_once() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        migrate(&conn).unwrap();

        let version: i64 = conn
            .query_row("SELECT MAX(version) FROM schema_migrations", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(version, 2);

        let profile_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM profiles", [], |row| row.get(0))
            .unwrap();
        assert_eq!(profile_count, 0);
    }
}
