use super::db::DbError;
use rusqlite::{Connection, TransactionBehavior};

const VERSION: u32 = 4;

pub fn migrate(db: &mut Connection) -> Result<(), DbError> {
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let version: u32 = tx.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if version > VERSION {
        return Err(DbError::FutureSchema(version));
    }
    if version < 1 {
        tx.execute_batch(
            "
            CREATE TABLE catalog_cache (
                id INTEGER PRIMARY KEY CHECK(id=1),
                snapshot TEXT,
                status TEXT NOT NULL
            );
            CREATE TABLE download_files (
                destination TEXT NOT NULL,
                job TEXT NOT NULL,
                filename TEXT NOT NULL,
                PRIMARY KEY(destination,job,filename)
            );
        ",
        )?;
    }
    if version < 2 {
        tx.execute_batch(
            "
            CREATE TABLE download_jobs (
                id TEXT PRIMARY KEY,
                variant_id TEXT NOT NULL,
                phase TEXT NOT NULL,
                downloaded_bytes INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                payload TEXT NOT NULL
            );
            CREATE TABLE settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
        ",
        )?;
    }
    if version < 3 {
        tx.execute_batch(
            "
            CREATE TABLE operations (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL,
                started_at INTEGER NOT NULL,
                payload TEXT NOT NULL
            );
            CREATE TABLE mount_records (
                job_id TEXT PRIMARY KEY,
                image_path TEXT NOT NULL,
                mount_root TEXT NOT NULL,
                mounted_at INTEGER NOT NULL
            );
        ",
        )?;
    }
    if version < 4 {
        tx.execute_batch(
            "
            CREATE TABLE diagnostic_observations (
                id TEXT PRIMARY KEY,
                observed_at INTEGER NOT NULL,
                payload TEXT NOT NULL
            );
        ",
        )?;
    }
    if version < VERSION {
        tx.pragma_update(None, "user_version", VERSION)?;
    }
    tx.commit()?;
    Ok(())
}
