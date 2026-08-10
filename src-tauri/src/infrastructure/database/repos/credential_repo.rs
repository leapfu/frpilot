use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::credential::{CredentialKind, CredentialProvider, CredentialReference};
use crate::error::{AppError, AppResult};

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

#[allow(dead_code)]
pub fn get(conn: &Connection, id: &str) -> AppResult<Option<CredentialReference>> {
    conn.query_row(
        "
        SELECT id, kind, provider, provider_key, created_at, updated_at
        FROM credential_references
        WHERE id = ?1
        ",
        params![id],
        map_credential,
    )
    .optional()
    .map_err(AppError::from)
}

#[allow(dead_code)]
pub fn delete(conn: &Connection, id: &str) -> AppResult<()> {
    conn.execute(
        "DELETE FROM credential_references WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}

fn map_credential(row: &rusqlite::Row<'_>) -> rusqlite::Result<CredentialReference> {
    let kind: String = row.get(1)?;
    let provider: String = row.get(2)?;
    Ok(CredentialReference {
        id: row.get(0)?,
        kind: CredentialKind::parse(&kind).ok_or_else(|| {
            rusqlite::Error::FromSqlConversionFailure(
                1,
                rusqlite::types::Type::Text,
                format!("invalid credential kind: {kind}").into(),
            )
        })?,
        provider: CredentialProvider::parse(&provider).ok_or_else(|| {
            rusqlite::Error::FromSqlConversionFailure(
                2,
                rusqlite::types::Type::Text,
                format!("invalid credential provider: {provider}").into(),
            )
        })?,
        provider_key: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}
