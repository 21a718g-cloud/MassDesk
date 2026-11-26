use massdesk_core::storage::{
    cleanup_download_files, list_pending_download_files, resolve_app_paths, DownloadFile, StorageError,
};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

struct TempDirGuard {
    path: PathBuf,
}

impl TempDirGuard {
    fn new(name: &str) -> Self {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock after epoch")
            .as_nanos();
        let path = std::env::temp_dir().join(format!("massdesk-storage-test-{name}-{nonce}"));
        fs::create_dir_all(&path).expect("create temp test dir");
        Self { path }
    }
}

impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

#[test]
fn resolves_default_data_and_downloads_under_local_app_data() {
    let base = Path::new(r"C:\Users\Tester\AppData\Local");
    let resolved = resolve_app_paths(Some(base), None).expect("resolve paths");

    assert_eq!(
        resolved.root_dir,
        PathBuf::from(r"C:\Users\Tester\AppData\Local\MassDesk")
    );
    assert_eq!(
        resolved.data_dir,
        PathBuf::from(r"C:\Users\Tester\AppData\Local\MassDesk\Data")
    );
    assert_eq!(
        resolved.downloads_dir,
        PathBuf::from(r"C:\Users\Tester\AppData\Local\MassDesk\Downloads")
    );
    assert!(!resolved.custom_downloads_override);
}

#[test]
fn rejects_missing_or_empty_local_app_data_without_falling_back_beside_exe() {
    assert_eq!(
        resolve_app_paths(None, None),
        Err(StorageError::MissingLocalAppData)
    );
    assert_eq!(
        resolve_app_paths(Some(Path::new("")), None),
        Err(StorageError::MissingLocalAppData)
    );
}

#[test]
fn respects_explicit_downloads_override_while_keeping_data_in_local_app_data() {
    let base = Path::new(r"C:\Users\Tester\AppData\Local");
    let custom_downloads = Path::new(r"D:\OfficeTemp");
    let resolved =
        resolve_app_paths(Some(base), Some(custom_downloads)).expect("resolve with override");

    assert_eq!(
        resolved.data_dir,
        PathBuf::from(r"C:\Users\Tester\AppData\Local\MassDesk\Data")
    );
    assert_eq!(resolved.downloads_dir, PathBuf::from(r"D:\OfficeTemp"));
    assert!(resolved.custom_downloads_override);
    assert_eq!(
        resolve_app_paths(Some(base), Some(Path::new(""))),
        Err(StorageError::EmptyDownloadsOverride)
    );
}

#[test]
fn lists_and_cleans_downloaded_installer_files_recursively() {
    let temp = TempDirGuard::new("cleanup");
    let downloads = temp.path.join("Downloads");
    let job_a = downloads.join("job-office-2024");
    let job_b = downloads.join("job-visio");
    fs::create_dir_all(&job_a).expect("create job a");
    fs::create_dir_all(&job_b).expect("create job b");

    let file_a = job_a.join("OfficeSetup.exe");
    let file_b = job_b.join("VisioPro2024Retail.img.part");
    fs::write(&file_a, vec![1u8; 12]).expect("write installer");
    fs::write(&file_b, vec![2u8; 20]).expect("write partial");

    let registered = [
        DownloadFile::new("job-office-2024","OfficeSetup.exe").unwrap(),
        DownloadFile::new("job-visio","VisioPro2024Retail.img.part").unwrap(),
    ];
    let pending = list_pending_download_files(&downloads, &registered).expect("list pending");
    assert_eq!(pending, vec![file_a.clone(), file_b.clone()]);

    let summary = cleanup_download_files(&downloads, &registered).expect("cleanup");
    assert_eq!(summary.removed_files, 2);
    assert_eq!(summary.reclaimed_bytes, 32);
    assert!(list_pending_download_files(&downloads, &registered)
        .expect("list after cleanup")
        .is_empty());
    assert!(downloads.exists());
}

#[test]
fn cleanup_leaves_unregistered_files_in_a_custom_destination() {
    let temp = TempDirGuard::new("ownership");
    let personal = temp.path.join("keep.txt");
    fs::write(&personal, b"personal").unwrap();
    cleanup_download_files(&temp.path, &[]).unwrap();
    assert_eq!(fs::read(&personal).ok().as_deref(), Some(b"personal".as_slice()));
}

#[test]
fn rejects_relative_data_root_and_download_destination() {
    let temp = TempDirGuard::new("relative");
    assert!(resolve_app_paths(Some(Path::new("relative")), None).is_err());
    assert!(resolve_app_paths(Some(&temp.path), Some(Path::new("relative"))).is_err());
}


#[test]
fn failed_migration_rolls_back_and_a_newer_schema_is_left_alone() {
    use massdesk_core::storage::Database;
    use rusqlite::Connection;
    let temp=TempDirGuard::new("migration");
    let db_path=temp.path.join("db.sqlite3");
    let db=Connection::open(&db_path).unwrap();
    db.execute_batch("CREATE TABLE download_files(personal TEXT)").unwrap();
    assert!(Database::open(&db_path).is_err());
    let sql="SELECT count(*) FROM sqlite_master WHERE name='catalog_cache'";
    assert_eq!(db.query_row(sql,[],|r| r.get::<_,u32>(0)).unwrap(),0);
    assert_eq!(db.query_row("PRAGMA user_version",[],|r| r.get::<_,u32>(0)).unwrap(),0);
    db.execute_batch("PRAGMA user_version=99").unwrap();
    assert!(Database::open(&db_path).is_err());
    assert_eq!(db.query_row("PRAGMA user_version",[],|r| r.get::<_,u32>(0)).unwrap(),99);
}

#[test]
fn rejected_attempt_survives_reopen_alongside_last_valid_cache() {
    use massdesk_core::catalog::{refresh_from_html,SourceRevision,CATALOG_URL};
    use massdesk_core::storage::Database;
    let temp=TempDirGuard::new("cache");
    let db_path=temp.path.join("cache.sqlite3");
    let mut db=Database::open(&db_path).unwrap();
    let good=include_str!("fixtures/catalog/docusaurus.html");
    let bad=include_str!("fixtures/catalog/invalid.html");
    let accepted=SourceRevision::from_body(CATALOG_URL,100,good.as_bytes());
    let rejected=SourceRevision::from_body(CATALOG_URL,110,bad.as_bytes());
    assert!(db.catalog().unwrap().snapshot.is_none());
    db.save_refresh(refresh_from_html(None,good,&accepted).into(),101).unwrap();
    let cached=db.catalog().unwrap();
    db.save_refresh(refresh_from_html(cached.snapshot.as_ref(),bad,&rejected).into(),111).unwrap();
    drop(db);
    let reopened=Database::open(&db_path).unwrap().catalog().unwrap();
    assert_eq!(reopened.snapshot,cached.snapshot);
    assert_eq!(reopened.source.revision,2);
    assert_eq!(reopened.source.attempted_at,Some(111));
    assert_eq!(reopened.source.attempted_revision,Some(rejected));
    assert!(reopened.source.error.is_some());
}

#[test]
fn missing_external_destination_and_unwritable_storage_have_observable_errors() {
    use massdesk_core::storage::prepare_storage;
    let temp=TempDirGuard::new("missing");
    let missing=temp.path.join("disconnected");
    let paths=resolve_app_paths(Some(&temp.path),Some(&missing)).unwrap();
    assert!(prepare_storage(&paths).is_ok());
    assert!(list_pending_download_files(&paths.downloads_dir,&[]).is_err());
    assert!(!missing.exists());
    let blocked=temp.path.join("occupied");
    fs::write(&blocked,b"keep").unwrap();
    let paths=resolve_app_paths(Some(&blocked),None).unwrap();
    assert!(prepare_storage(&paths).is_err());
    assert_eq!(fs::read(blocked).unwrap(),b"keep");
}

#[cfg(windows)]
#[test]
fn cleanup_rejects_junction_and_preserves_locked_files_for_retry() {
    use std::os::windows::fs::OpenOptionsExt;
    let temp=TempDirGuard::new("junction");
    let external=TempDirGuard::new("outside");
    let item=DownloadFile::new("job-1","test.part").unwrap();
    let files=[item];
    let job=temp.path.join("job-1");
    fs::write(external.path.join("test.part"),b"personal").unwrap();
    junction::create(&external.path,&job).unwrap();
    let result=cleanup_download_files(&temp.path,&files);
    junction::delete(&job).unwrap();
    assert!(result.is_err());
    assert_eq!(fs::read(external.path.join("test.part")).unwrap(),b"personal");
    fs::create_dir_all(&job).unwrap();
    let target=job.join("test.part");
    fs::write(&target,b"12345").unwrap();
    let handle=fs::OpenOptions::new().read(true).share_mode(1).open(&target).unwrap();
    assert!(cleanup_download_files(&temp.path,&files).is_err());
    assert!(target.exists());
    drop(handle);
    assert_eq!(cleanup_download_files(&temp.path,&files).unwrap().reclaimed_bytes,5);
}

#[test]
fn refuses_root_escape_and_ambiguous_windows_components(){
    for name in ["..","test.exe:stream", "CON.exe","LPT1","a/b","x\\y","trailing."] {
        assert!(DownloadFile::new("job",name).is_err(),"{name}");
    }
}

