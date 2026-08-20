use rusqlite::{params, Connection};

use crate::domain::credential::CredentialReference;
use crate::error::AppResult;

pub fn insert(conn: &Connection, credential: &CredentialReference) -> AppResult<()> {
    conn.execute(
        "
        INSERT INTO credential_references (
            id, kind, provider, provider_key, created_at, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ",
        params![
            credential.id,
            credential.kind.as_str(),
            credential.provider.as_str(),
            credential.provider_key,
            credential.created_at,
            credential.updated_at,
        ],
    )?;
    Ok(())
}

pub fn delete(conn: &Connection, id: &str) -> AppResult<()> {
    conn.execute(
        "DELETE FROM credential_references WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}
