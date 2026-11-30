use super::{migrations, DownloadFile, StorageError};
use crate::{
    catalog::{CatalogSnapshot, RefreshResult, SourceRevision},
    contracts::{CatalogView, DiagnosticObservation, DownloadJob, Operation, SourceStatus},
};
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;

#[derive(Debug, thiserror::Error)]
pub enum DbError {
    #[error(transparent)]
    Sql(#[from] rusqlite::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error(transparent)]
    Storage(#[from] StorageError),
    #[error("database schema {0} requires a newer MassDesk")]
    FutureSchema(u32),
    #[error("the download directory cannot be represented in SQLite")]
    DirectoryEncoding,
}

pub enum RefreshUpdate {
    Accepted(CatalogSnapshot),
    Rejected(Option<SourceRevision>, String),
}

impl From<RefreshResult<'_>> for RefreshUpdate {
    fn from(result: RefreshResult<'_>) -> Self {
        match result {
            RefreshResult::Accepted { snapshot, .. } => Self::Accepted(snapshot),
            RefreshResult::Rejected {
                attempted, reason, ..
            } => Self::Rejected(attempted, reason.to_string()),
        }
    }
}

pub struct Database {
    connection: Connection,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, DbError> {
        let mut connection = Connection::open(path)?;
        connection.pragma_update(None, "foreign_keys", "ON")?;
        connection.pragma_update(None, "synchronous", "FULL")?;
        migrations::migrate(&mut connection)?;
        Ok(Self { connection })
    }

    pub fn catalog(&self) -> Result<CatalogView, DbError> {
        let row = self
            .connection
            .query_row(
                "SELECT snapshot,status FROM catalog_cache WHERE id=1",
                [],
                |row| Ok((row.get::<_, Option<String>>(0)?, row.get::<_, String>(1)?)),
            )
            .optional()?;
        match row {
            None => Ok(CatalogView {
                snapshot: None,
                source: SourceStatus::default(),
            }),
            Some((snapshot, status)) => Ok(CatalogView {
                snapshot: snapshot.as_deref().map(serde_json::from_str).transpose()?,
                source: serde_json::from_str(&status)?,
            }),
        }
    }

    pub fn save_refresh(
        &mut self,
        update: RefreshUpdate,
        timestamp: u64,
    ) -> Result<SourceStatus, DbError> {
        let tx = self.connection.transaction()?;
        let previous: Option<String> = tx
            .query_row("SELECT status FROM catalog_cache WHERE id=1", [], |r| {
                r.get(0)
            })
            .optional()?;
        let previous: SourceStatus = previous
            .as_deref()
            .map(serde_json::from_str)
            .transpose()?
            .unwrap_or_default();
        let (snapshot, attempted_revision, error) = match update {
            RefreshUpdate::Accepted(snapshot) => (
                Some(serde_json::to_string(&snapshot)?),
                Some(snapshot.source),
                None,
            ),
            RefreshUpdate::Rejected(attempted, error) => (None, attempted, Some(error)),
        };
        let status = SourceStatus {
            revision: previous.revision + 1,
            attempted_at: Some(timestamp),
            attempted_revision,
            error,
        };
        tx.execute(
            "INSERT INTO catalog_cache(id,snapshot,status) VALUES (1,?1,?2)
            ON CONFLICT(id) DO UPDATE SET snapshot=coalesce(excluded.snapshot,catalog_cache.snapshot),status=excluded.status",
            params![snapshot, serde_json::to_string(&status)?],
        )?;
        tx.commit()?;
        Ok(status)
    }

    pub fn register_download_file(&self, root: &Path, file: &DownloadFile) -> Result<(), DbError> {
        let (job, name) = file.components();
        self.connection.execute(
            "INSERT OR IGNORE INTO download_files(destination,job,filename) VALUES (?1,?2,?3)",
            params![root.to_str().ok_or(DbError::DirectoryEncoding)?, job, name],
        )?;
        Ok(())
    }

    pub fn downloads(&self, root: &Path) -> Result<Vec<DownloadFile>, DbError> {
        let mut stmt = self.connection.prepare(
            "SELECT job,filename FROM download_files WHERE destination=?1 ORDER BY job,filename",
        )?;
        let rows = stmt.query_map([root.to_str().ok_or(DbError::DirectoryEncoding)?], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?;
        rows.map(|row| {
            let (job, name) = row?;
            Ok(DownloadFile::new(&job, &name)?)
        })
        .collect()
    }

    pub fn clear_download_files(&self, root: &Path) -> Result<(), DbError> {
        self.connection.execute(
            "DELETE FROM download_files WHERE destination=?1",
            [root.to_str().ok_or(DbError::DirectoryEncoding)?],
        )?;
        Ok(())
    }

    pub fn remove_download_file(&self, root: &Path, file: &DownloadFile) -> Result<(), DbError> {
        let (job, name) = file.components();
        self.connection.execute(
            "DELETE FROM download_files WHERE destination=?1 AND job=?2 AND filename=?3",
            params![root.to_str().ok_or(DbError::DirectoryEncoding)?, job, name],
        )?;
        Ok(())
    }

    pub fn save_download_job(&self, job: &DownloadJob) -> Result<(), DbError> {
        let phase = serde_json::to_string(&job.phase)?;
        let payload = serde_json::to_string(job)?;
        self.connection.execute(
            "INSERT INTO download_jobs(id,variant_id,phase,downloaded_bytes,updated_at,payload)
             VALUES (?1,?2,?3,?4,?5,?6)
             ON CONFLICT(id) DO UPDATE SET
                variant_id=excluded.variant_id,
                phase=excluded.phase,
                downloaded_bytes=excluded.downloaded_bytes,
                updated_at=excluded.updated_at,
                payload=excluded.payload",
            params![
                job.id,
                job.variant_id,
                phase,
                job.downloaded_bytes as i64,
                job.updated_at as i64,
                payload
            ],
        )?;
        Ok(())
    }

    pub fn get_download_job(&self, id: &str) -> Result<Option<DownloadJob>, DbError> {
        let payload: Option<String> = self
            .connection
            .query_row(
                "SELECT payload FROM download_jobs WHERE id=?1",
                [id],
                |row| row.get(0),
            )
            .optional()?;
        payload
            .as_deref()
            .map(serde_json::from_str)
            .transpose()
            .map_err(Into::into)
    }

    pub fn load_download_jobs(&self) -> Result<Vec<DownloadJob>, DbError> {
        let mut stmt = self
            .connection
            .prepare("SELECT payload FROM download_jobs ORDER BY updated_at DESC, id ASC")?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
        rows.map(|row| Ok(serde_json::from_str(&row?)?)).collect()
    }

    pub fn get_setting(&self, key: &str) -> Result<Option<String>, DbError> {
        self.connection
            .query_row("SELECT value FROM settings WHERE key=?1", [key], |row| {
                row.get(0)
            })
            .optional()
            .map_err(Into::into)
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<(), DbError> {
        self.connection.execute(
            "INSERT INTO settings(key,value) VALUES (?1,?2)
             ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn delete_setting(&self, key: &str) -> Result<(), DbError> {
        self.connection
            .execute("DELETE FROM settings WHERE key=?1", [key])?;
        Ok(())
    }

    pub fn save_operation(&self, op: &Operation) -> Result<(), DbError> {
        let kind = serde_json::to_string(&op.kind)?;
        let payload = serde_json::to_string(op)?;
        self.connection.execute(
            "INSERT INTO operations(id,kind,started_at,payload) VALUES (?1,?2,?3,?4)
             ON CONFLICT(id) DO UPDATE SET kind=excluded.kind, payload=excluded.payload",
            params![op.id, kind, op.started_at as i64, payload],
        )?;
        Ok(())
    }

    pub fn get_operation(&self, id: &str) -> Result<Option<Operation>, DbError> {
        let payload: Option<String> = self
            .connection
            .query_row("SELECT payload FROM operations WHERE id=?1", [id], |row| {
                row.get(0)
            })
            .optional()?;
        payload
            .as_deref()
            .map(serde_json::from_str)
            .transpose()
            .map_err(Into::into)
    }

    pub fn load_operations(&self) -> Result<Vec<Operation>, DbError> {
        let mut stmt = self
            .connection
            .prepare("SELECT payload FROM operations ORDER BY started_at DESC, id ASC")?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
        rows.map(|row| Ok(serde_json::from_str(&row?)?)).collect()
    }

    pub fn save_mount_record(
        &self,
        job_id: &str,
        image_path: &str,
        mount_root: &str,
        mounted_at: u64,
    ) -> Result<(), DbError> {
        self.connection.execute(
            "INSERT INTO mount_records(job_id,image_path,mount_root,mounted_at)
             VALUES (?1,?2,?3,?4)
             ON CONFLICT(job_id) DO UPDATE SET
                image_path=excluded.image_path,
                mount_root=excluded.mount_root,
                mounted_at=excluded.mounted_at",
            params![job_id, image_path, mount_root, mounted_at as i64],
        )?;
        Ok(())
    }

    pub fn load_mount_records(&self) -> Result<Vec<(String, String, String, u64)>, DbError> {
        let mut stmt = self.connection.prepare(
            "SELECT job_id,image_path,mount_root,mounted_at FROM mount_records ORDER BY mounted_at ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)? as u64,
            ))
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn delete_mount_record(&self, job_id: &str) -> Result<(), DbError> {
        self.connection
            .execute("DELETE FROM mount_records WHERE job_id=?1", [job_id])?;
        Ok(())
    }

    pub fn save_diagnostic(&self, obs: &DiagnosticObservation) -> Result<(), DbError> {
        let payload = serde_json::to_string(obs)?;
        self.connection.execute(
            "INSERT INTO diagnostic_observations(id,observed_at,payload) VALUES (?1,?2,?3)
             ON CONFLICT(id) DO UPDATE SET observed_at=excluded.observed_at, payload=excluded.payload",
            params![obs.id, obs.observed_at as i64, payload],
        )?;
        Ok(())
    }

    pub fn latest_diagnostic(&self) -> Result<Option<DiagnosticObservation>, DbError> {
        let payload: Option<String> = self
            .connection
            .query_row(
                "SELECT payload FROM diagnostic_observations ORDER BY observed_at DESC, id DESC LIMIT 1",
                [],
                |row| row.get(0),
            )
            .optional()?;
        payload
            .as_deref()
            .map(serde_json::from_str)
            .transpose()
            .map_err(Into::into)
    }

    pub fn flush(&self) -> Result<(), DbError> {
        self.connection.cache_flush()?;
        Ok(())
    }
}
