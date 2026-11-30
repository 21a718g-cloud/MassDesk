use massdesk_core::catalog::{
    Architecture, CatalogSnapshot, Edition, Media, Product, SourceRevision, Variant, CATALOG_URL,
};
use massdesk_core::contracts::{DownloadPhase, InstallArchitecture};
use massdesk_core::downloads::http::OriginPolicy;
use massdesk_core::downloads::manager::{DownloadError, DownloadManager, NoopSink};
use massdesk_core::storage::{cleanup_download_files, resolve_app_paths, Database};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

struct TempDirGuard {
    path: PathBuf,
}

impl TempDirGuard {
    fn new(name: &str) -> Self {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!("massdesk-dl-test-{name}-{nonce}"));
        fs::create_dir_all(&path).unwrap();
        Self { path }
    }
}

impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

#[derive(Clone)]
struct ServerRoute {
    body: Vec<u8>,
    etag: Option<String>,
    last_modified: Option<String>,
    honor_range: bool,
    redirect_to: Option<String>,
    content_encoding: Option<String>,
    truncate_after: Option<usize>,
    overlong_extra: Option<Vec<u8>>,
    throttle_chunk: Option<(usize, Duration)>,
    force_416: bool,
}

impl Default for ServerRoute {
    fn default() -> Self {
        Self {
            body: Vec::new(),
            etag: None,
            last_modified: None,
            honor_range: false,
            redirect_to: None,
            content_encoding: None,
            truncate_after: None,
            overlong_extra: None,
            throttle_chunk: None,
            force_416: false,
        }
    }
}

struct TestServer {
    port: u16,
    routes: Arc<Mutex<BTreeMap<String, ServerRoute>>>,
    stop: Arc<AtomicBool>,
    handle: Option<thread::JoinHandle<()>>,
}

impl TestServer {
    fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let port = listener.local_addr().unwrap().port();
        let routes = Arc::new(Mutex::new(BTreeMap::new()));
        let stop = Arc::new(AtomicBool::new(false));

        let r = Arc::clone(&routes);
        let s = Arc::clone(&stop);
        let handle = thread::spawn(move || {
            while !s.load(Ordering::Acquire) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        let r_clone = Arc::clone(&r);
                        thread::spawn(move || handle_connection(stream, r_clone));
                    }
                    Err(err) if err.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(10));
                    }
                    Err(_) => break,
                }
            }
        });

        Self {
            port,
            routes,
            stop,
            handle: Some(handle),
        }
    }

    fn set_route(&self, path: &str, route: ServerRoute) {
        self.routes.lock().unwrap().insert(path.to_owned(), route);
    }

    fn url(&self, path: &str) -> String {
        format!("http://127.0.0.1:{}{}", self.port, path)
    }
}

impl Drop for TestServer {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
    }
}

fn handle_connection(mut stream: TcpStream, routes: Arc<Mutex<BTreeMap<String, ServerRoute>>>) {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut reader = BufReader::new(stream.try_clone().unwrap());
    let mut request_line = String::new();
    if reader.read_line(&mut request_line).is_err() || request_line.is_empty() {
        return;
    }
    let path = request_line
        .split_whitespace()
        .nth(1)
        .unwrap_or("/")
        .to_owned();
    let mut range_start: Option<u64> = None;
    let mut if_range: Option<String> = None;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
            break;
        }
        let lower = line.to_ascii_lowercase();
        if let Some(val) = lower.strip_prefix("range:") {
            if let Some(bytes_spec) = val.trim().strip_prefix("bytes=") {
                if let Some(start_str) = bytes_spec.split('-').next() {
                    range_start = start_str.trim().parse::<u64>().ok();
                }
            }
        } else if let Some(idx) = line.find(':') {
            if line[..idx].eq_ignore_ascii_case("if-range") {
                if_range = Some(line[idx + 1..].trim().to_owned());
            }
        }
    }

    let route = routes.lock().unwrap().get(&path).cloned();
    let Some(route) = route else {
        let _ = stream
            .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        return;
    };

    if let Some(target) = route.redirect_to {
        let resp = format!(
            "HTTP/1.1 302 Found\r\nLocation: {target}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
        );
        let _ = stream.write_all(resp.as_bytes());
        return;
    }

    if route.force_416 && range_start.is_some() {
        let resp = format!(
            "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            route.body.len()
        );
        let _ = stream.write_all(resp.as_bytes());
        return;
    }

    let if_range_matches = match (&if_range, &route.etag, &route.last_modified) {
        (Some(ir), Some(et), _) if ir == et => true,
        (Some(ir), _, Some(lm)) if ir == lm => true,
        (Some(_), _, _) => false,
        (None, _, _) => true,
    };

    let (status_line, start_offset, partial) =
        if let (Some(start), true, true) = (range_start, route.honor_range, if_range_matches) {
            if start < route.body.len() as u64 {
                ("HTTP/1.1 206 Partial Content", start as usize, true)
            } else {
                ("HTTP/1.1 200 OK", 0usize, false)
            }
        } else {
            ("HTTP/1.1 200 OK", 0usize, false)
        };

    let slice = &route.body[start_offset..];
    let declared_len = slice.len() + route.overlong_extra.as_ref().map(|e| e.len()).unwrap_or(0);
    let mut headers =
        format!("{status_line}\r\nContent-Length: {declared_len}\r\nConnection: close\r\n");
    if partial {
        headers.push_str(&format!(
            "Content-Range: bytes {start_offset}-{}/{}\r\n",
            route.body.len() - 1,
            route.body.len()
        ));
    }
    if route.honor_range {
        headers.push_str("Accept-Ranges: bytes\r\n");
    }
    if let Some(etag) = &route.etag {
        headers.push_str(&format!("ETag: {etag}\r\n"));
    }
    if let Some(lm) = &route.last_modified {
        headers.push_str(&format!("Last-Modified: {lm}\r\n"));
    }
    if let Some(enc) = &route.content_encoding {
        headers.push_str(&format!("Content-Encoding: {enc}\r\n"));
    }
    headers.push_str("\r\n");
    if stream.write_all(headers.as_bytes()).is_err() {
        return;
    }

    let payload = if let Some(limit) = route.truncate_after {
        &slice[..limit.min(slice.len())]
    } else {
        slice
    };

    if let Some((chunk_size, delay)) = route.throttle_chunk {
        for chunk in payload.chunks(chunk_size) {
            if stream.write_all(chunk).is_err() {
                return;
            }
            let _ = stream.flush();
            thread::sleep(delay);
        }
    } else if stream.write_all(payload).is_err() {
        return;
    }

    if let Some(extra) = route.overlong_extra {
        let _ = stream.write_all(&extra);
    }
    let _ = stream.flush();
}

fn sample_snapshot(server: &TestServer) -> CatalogSnapshot {
    let source = SourceRevision::from_body(CATALOG_URL, 1_700_000_000, b"test-html");
    let mut locales = BTreeMap::new();
    locales.insert("pt-pt".into(), "Portuguese (Portugal)".into());
    locales.insert("en-us".into(), "English".into());

    let mut products = BTreeMap::new();
    products.insert(
        "office-2024".into(),
        Product {
            id: "office-2024".into(),
            family: "Office".into(),
            generation: "2024".into(),
        },
    );
    products.insert(
        "visio-2024".into(),
        Product {
            id: "visio-2024".into(),
            family: "Visio".into(),
            generation: "2024".into(),
        },
    );

    let mut editions = BTreeMap::new();
    editions.insert(
        "office-2024-proplus".into(),
        Edition {
            id: "office-2024-proplus".into(),
            product_id: "office-2024".into(),
            sku: "ProPlus2024Retail".into(),
            channel: "Current".into(),
            included_apps: vec!["Word".into(), "Excel".into()],
            locales: BTreeSet::from(["pt-pt".into(), "en-us".into()]),
        },
    );
    editions.insert(
        "visio-2024-pro".into(),
        Edition {
            id: "visio-2024-pro".into(),
            product_id: "visio-2024".into(),
            sku: "VisioPro2024Retail".into(),
            channel: "Current".into(),
            included_apps: vec!["Visio".into()],
            locales: BTreeSet::from(["en-us".into()]),
        },
    );

    let mut variants = BTreeMap::new();
    variants.insert(
        "v-img-dual".into(),
        Variant {
            id: "v-img-dual".into(),
            edition_id: "office-2024-proplus".into(),
            locale: "pt-pt".into(),
            architecture: Architecture::Dual,
            media: Media::Offline,
            url: server.url("/offline.img"),
            source_sha256: source.sha256.clone(),
        },
    );
    variants.insert(
        "v-online-pt-x64".into(),
        Variant {
            id: "v-online-pt-x64".into(),
            edition_id: "office-2024-proplus".into(),
            locale: "pt-pt".into(),
            architecture: Architecture::X64,
            media: Media::Online,
            url: server.url("/online-pt.exe"),
            source_sha256: source.sha256.clone(),
        },
    );
    variants.insert(
        "v-online-visio-x64".into(),
        Variant {
            id: "v-online-visio-x64".into(),
            edition_id: "visio-2024-pro".into(),
            locale: "en-us".into(),
            architecture: Architecture::X64,
            media: Media::Online,
            url: server.url("/online-visio.exe"),
            source_sha256: source.sha256.clone(),
        },
    );

    CatalogSnapshot {
        source,
        locales,
        products,
        editions,
        variants,
        unresolved: BTreeSet::new(),
        resolved_matrix_cells: BTreeSet::new(),
        withheld: Vec::new(),
    }
}

fn setup_manager(
    temp: &TempDirGuard,
    server: &TestServer,
    snapshot: CatalogSnapshot,
) -> (Arc<Mutex<Database>>, PathBuf, DownloadManager) {
    let paths = resolve_app_paths(Some(&temp.path), None).unwrap();
    fs::create_dir_all(&paths.data_dir).unwrap();
    fs::create_dir_all(&paths.downloads_dir).unwrap();
    let mut db = Database::open(&paths.data_dir.join("massdesk.sqlite3")).unwrap();
    db.save_refresh(
        massdesk_core::storage::db::RefreshUpdate::Accepted(snapshot),
        1_700_000_001,
    )
    .unwrap();
    let db = Arc::new(Mutex::new(db));
    let mgr = DownloadManager::with_origin_policy(
        Arc::clone(&db),
        paths.downloads_dir.clone(),
        OriginPolicy::TestLocalhost {
            allowed_ports: vec![server.port],
        },
        Arc::new(NoopSink),
    );
    (db, paths.downloads_dir, mgr)
}

fn wait_until<F: Fn() -> bool>(timeout: Duration, check: F) {
    let start = std::time::Instant::now();
    while start.elapsed() < timeout {
        if check() {
            return;
        }
        thread::sleep(Duration::from_millis(20));
    }
    panic!("condition not met within {timeout:?}");
}

#[test]
fn valid_range_resume_across_restart_preserves_dual_x86_and_renames_atomically() {
    let temp = TempDirGuard::new("range-resume");
    let server = TestServer::start();
    let payload: Vec<u8> = (0..131_072u32).map(|i| (i % 251) as u8).collect();
    server.set_route(
        "/offline.img",
        ServerRoute {
            body: payload.clone(),
            etag: Some("\"strong-img-v1\"".into()),
            last_modified: Some("Thu, 19 Sep 2024 04:35:52 GMT".into()),
            honor_range: true,
            throttle_chunk: Some((4096, Duration::from_millis(60))),
            ..Default::default()
        },
    );

    let snapshot = sample_snapshot(&server);
    let (db, downloads_dir, mgr) = setup_manager(&temp, &server, snapshot);

    let job = mgr
        .start_download("v-img-dual", InstallArchitecture::X86)
        .unwrap();
    assert_eq!(job.install_architecture, InstallArchitecture::X86);

    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&job.id)
            .map(|j| j.downloaded_bytes >= 4096)
            .unwrap_or(false)
    });

    let paused = mgr.pause_download(&job.id).unwrap();
    assert_eq!(paused.phase, DownloadPhase::Paused);
    assert!(paused.downloaded_bytes > 0);
    assert!(paused.downloaded_bytes < payload.len() as u64);

    // Remove artificial throttle for fast completion on resume.
    server.set_route(
        "/offline.img",
        ServerRoute {
            body: payload.clone(),
            etag: Some("\"strong-img-v1\"".into()),
            last_modified: Some("Thu, 19 Sep 2024 04:35:52 GMT".into()),
            honor_range: true,
            ..Default::default()
        },
    );

    let part_path = downloads_dir
        .join(&paused.job_dir)
        .join(format!("{}.part", paused.file_name));
    assert_eq!(
        fs::metadata(&part_path).unwrap().len(),
        paused.downloaded_bytes
    );

    // Simulate closing and reopening the core.
    drop(mgr);
    drop(db);
    let reopened_db = Arc::new(Mutex::new(
        Database::open(&temp.path.join("MassDesk/Data/massdesk.sqlite3")).unwrap(),
    ));
    let reopened_mgr = DownloadManager::with_origin_policy(
        Arc::clone(&reopened_db),
        downloads_dir.clone(),
        OriginPolicy::TestLocalhost {
            allowed_ports: vec![server.port],
        },
        Arc::new(NoopSink),
    );

    let reloaded = reopened_mgr.get_job(&job.id).unwrap();
    assert_eq!(reloaded.install_architecture, InstallArchitecture::X86);
    assert_eq!(reloaded.phase, DownloadPhase::Paused);

    reopened_mgr.resume_download(&job.id).unwrap();
    wait_until(Duration::from_secs(5), || {
        reopened_mgr
            .get_job(&job.id)
            .map(|j| j.phase == DownloadPhase::Completed)
            .unwrap_or(false)
    });

    let done = reopened_mgr.get_job(&job.id).unwrap();
    assert_eq!(done.downloaded_bytes, payload.len() as u64);
    assert_eq!(done.total_bytes, Some(payload.len() as u64));
    assert!(!part_path.exists());
    let final_path = downloads_dir.join(&done.job_dir).join(&done.file_name);
    assert_eq!(fs::read(&final_path).unwrap(), payload);
}

#[test]
fn ignored_range_and_missing_validators_require_explicit_restart_without_appending() {
    let temp = TempDirGuard::new("no-range");
    let server = TestServer::start();
    let payload: Vec<u8> = (0..131_072u32).map(|i| (i % 199) as u8).collect();
    server.set_route(
        "/online-pt.exe",
        ServerRoute {
            body: payload.clone(),
            etag: None,
            last_modified: None,
            honor_range: false,
            throttle_chunk: Some((4096, Duration::from_millis(60))),
            ..Default::default()
        },
    );

    let snapshot = sample_snapshot(&server);
    let (_db, downloads_dir, mgr) = setup_manager(&temp, &server, snapshot);

    let job = mgr
        .start_download("v-online-pt-x64", InstallArchitecture::X64)
        .unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&job.id)
            .map(|j| j.downloaded_bytes >= 4096)
            .unwrap_or(false)
    });

    let paused = mgr.pause_download(&job.id).unwrap();
    let paused_bytes = paused.downloaded_bytes;
    assert_eq!(paused.phase, DownloadPhase::Paused);

    // Resuming an online bootstrapper without validators cannot append bytes.
    let res = mgr.resume_download(&job.id).unwrap();
    assert_eq!(res.phase, DownloadPhase::RestartRequired);

    server.set_route(
        "/online-pt.exe",
        ServerRoute {
            body: payload.clone(),
            etag: None,
            last_modified: None,
            honor_range: false,
            ..Default::default()
        },
    );

    // Explicit restart resets cleanly from zero and produces uncorrupted bytes.
    mgr.restart_download(&job.id).unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&job.id)
            .map(|j| j.phase == DownloadPhase::Completed)
            .unwrap_or(false)
    });
    let done = mgr.get_job(&job.id).unwrap();
    let final_path = downloads_dir.join(&done.job_dir).join(&done.file_name);
    assert_eq!(fs::read(&final_path).unwrap(), payload);
    assert!(paused_bytes > 0);
}

#[test]
fn changed_etag_and_weak_etag_and_416_trigger_restart_required() {
    let temp = TempDirGuard::new("etag-change");
    let server = TestServer::start();
    let body_v1: Vec<u8> = vec![b'A'; 131_072];
    let body_v2: Vec<u8> = vec![b'B'; 131_072];
    server.set_route(
        "/offline.img",
        ServerRoute {
            body: body_v1.clone(),
            etag: Some("\"etag-1\"".into()),
            honor_range: true,
            throttle_chunk: Some((4096, Duration::from_millis(60))),
            ..Default::default()
        },
    );

    let snapshot = sample_snapshot(&server);
    let (_db, _downloads_dir, mgr) = setup_manager(&temp, &server, snapshot);

    let job = mgr
        .start_download("v-img-dual", InstallArchitecture::X64)
        .unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&job.id)
            .map(|j| j.downloaded_bytes >= 4096)
            .unwrap_or(false)
    });
    let paused = mgr.pause_download(&job.id).unwrap();

    // Server ETag changed while paused -> returns 200 with new ETag due to If-Range mismatch -> RestartRequired!
    server.set_route(
        "/offline.img",
        ServerRoute {
            body: body_v2,
            etag: Some("\"etag-2\"".into()),
            honor_range: true,
            ..Default::default()
        },
    );
    mgr.resume_download(&job.id).unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&job.id)
            .map(|j| j.phase == DownloadPhase::RestartRequired)
            .unwrap_or(false)
    });
    let after = mgr.get_job(&job.id).unwrap();
    assert_eq!(after.downloaded_bytes, paused.downloaded_bytes);
}

#[test]
fn rejects_unapproved_redirects_and_non_identity_encoding() {
    let temp = TempDirGuard::new("security");
    let server = TestServer::start();
    server.set_route(
        "/online-pt.exe",
        ServerRoute {
            redirect_to: Some("https://evil.example/OfficeSetup.exe".into()),
            ..Default::default()
        },
    );
    server.set_route(
        "/online-visio.exe",
        ServerRoute {
            body: b"compressed".to_vec(),
            content_encoding: Some("gzip".into()),
            ..Default::default()
        },
    );

    let snapshot = sample_snapshot(&server);
    let (_db, _downloads_dir, mgr) = setup_manager(&temp, &server, snapshot);

    let j1 = mgr
        .start_download("v-online-pt-x64", InstallArchitecture::X64)
        .unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&j1.id)
            .map(|j| j.phase == DownloadPhase::Failed)
            .unwrap_or(false)
    });

    let j2 = mgr
        .start_download("v-online-visio-x64", InstallArchitecture::X64)
        .unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&j2.id)
            .map(|j| j.phase == DownloadPhase::Failed)
            .unwrap_or(false)
    });

    // Production policy rejects localhost HTTP completely.
    assert!(OriginPolicy::Production
        .validate_url(&server.url("/online-pt.exe"))
        .is_err());
    assert!(OriginPolicy::Production
        .validate_url("https://c2rsetup.officeapps.live.com/c2r/download.aspx?ProductreleaseID=ProPlus2024Retail")
        .is_ok());
}

#[test]
fn two_officesetup_jobs_do_not_collide_and_catalog_refresh_preserves_snapshot() {
    let temp = TempDirGuard::new("two-setup");
    let server = TestServer::start();
    server.set_route(
        "/online-pt.exe",
        ServerRoute {
            body: b"pt-setup-bytes".to_vec(),
            ..Default::default()
        },
    );
    server.set_route(
        "/online-visio.exe",
        ServerRoute {
            body: b"visio-setup-bytes".to_vec(),
            ..Default::default()
        },
    );

    let snapshot = sample_snapshot(&server);
    let (db, downloads_dir, mgr) = setup_manager(&temp, &server, snapshot.clone());

    // Online architecture mismatch must fail.
    assert!(matches!(
        mgr.start_download("v-online-pt-x64", InstallArchitecture::X86),
        Err(DownloadError::IncompatibleArchitecture { .. })
    ));

    let j1 = mgr
        .start_download("v-online-pt-x64", InstallArchitecture::X64)
        .unwrap();
    let j2 = mgr
        .start_download("v-online-visio-x64", InstallArchitecture::X64)
        .unwrap();
    assert_ne!(j1.job_dir, j2.job_dir);
    assert_eq!(j1.file_name, "OfficeSetup.exe");
    assert_eq!(j2.file_name, "OfficeSetup.exe");

    // Duplicate active start for same variant + architecture must fail.
    assert!(matches!(
        mgr.start_download("v-online-pt-x64", InstallArchitecture::X64),
        Err(DownloadError::DuplicateActiveJob(_))
    ));

    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&j1.id).unwrap().phase == DownloadPhase::Completed
            && mgr.get_job(&j2.id).unwrap().phase == DownloadPhase::Completed
    });

    assert_eq!(
        fs::read(downloads_dir.join(&j1.job_dir).join(&j1.file_name)).unwrap(),
        b"pt-setup-bytes"
    );
    assert_eq!(
        fs::read(downloads_dir.join(&j2.job_dir).join(&j2.file_name)).unwrap(),
        b"visio-setup-bytes"
    );

    // Refresh catalog with a mutated URL; existing job keeps its immutable snapshot!
    let mut updated_snapshot = snapshot;
    updated_snapshot
        .variants
        .get_mut("v-online-pt-x64")
        .unwrap()
        .url = server.url("/changed.exe");
    updated_snapshot.source = SourceRevision::from_body(CATALOG_URL, 1_700_000_500, b"new-html");
    db.lock()
        .unwrap()
        .save_refresh(
            massdesk_core::storage::db::RefreshUpdate::Accepted(updated_snapshot),
            1_700_000_501,
        )
        .unwrap();

    let kept = mgr.get_job(&j1.id).unwrap();
    assert_eq!(kept.variant.url, server.url("/online-pt.exe"));
    assert_eq!(kept.catalog_revision.fetched_at_unix, 1_700_000_000);
}

#[test]
fn handles_truncated_and_overlong_bodies_and_cancel_cleanup() {
    let temp = TempDirGuard::new("trunc-over");
    let server = TestServer::start();
    server.set_route(
        "/online-pt.exe",
        ServerRoute {
            body: vec![b'X'; 10_000],
            truncate_after: Some(3_000),
            ..Default::default()
        },
    );
    // Offline 206 resume where Content-Range declares remaining bytes but body delivers 1000 extra bytes.
    let img_body = vec![b'Y'; 131_072];
    server.set_route(
        "/offline.img",
        ServerRoute {
            body: img_body.clone(),
            etag: Some("\"strong-v1\"".into()),
            honor_range: true,
            throttle_chunk: Some((4096, Duration::from_millis(60))),
            ..Default::default()
        },
    );

    let snapshot = sample_snapshot(&server);
    let (db, downloads_dir, mgr) = setup_manager(&temp, &server, snapshot);

    let j1 = mgr
        .start_download("v-online-pt-x64", InstallArchitecture::X64)
        .unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&j1.id).unwrap().phase == DownloadPhase::Failed
    });
    assert_eq!(mgr.get_job(&j1.id).unwrap().downloaded_bytes, 3_000);

    let j2 = mgr
        .start_download("v-img-dual", InstallArchitecture::X64)
        .unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&j2.id).unwrap().downloaded_bytes >= 4_096
    });
    mgr.pause_download(&j2.id).unwrap();

    server.set_route(
        "/offline.img",
        ServerRoute {
            body: img_body,
            etag: Some("\"strong-v1\"".into()),
            honor_range: true,
            overlong_extra: Some(vec![b'Z'; 1_000]),
            ..Default::default()
        },
    );
    mgr.resume_download(&j2.id).unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&j2.id).unwrap().phase == DownloadPhase::Failed
    });

    // Cancel with delete_files=true removes job files; cleanup cancels remaining jobs.
    mgr.cancel_download(&j1.id, true).unwrap();
    assert!(!downloads_dir.join(&j1.job_dir).exists());

    let registered = db.lock().unwrap().downloads(&downloads_dir).unwrap();
    cleanup_download_files(&downloads_dir, &registered).unwrap();
    mgr.mark_cleaned_for_destination(&downloads_dir).unwrap();
    assert_eq!(mgr.get_job(&j2.id).unwrap().phase, DownloadPhase::Cancelled);
}

#[test]
fn weak_etag_416_and_missing_destination_are_handled_explicitly() {
    let temp = TempDirGuard::new("edge-http");
    let server = TestServer::start();

    // Weak ETag cannot be used for safe resume.
    server.set_route(
        "/offline.img",
        ServerRoute {
            body: vec![b'W'; 131_072],
            etag: Some("W/\"weak-etag\"".into()),
            honor_range: true,
            throttle_chunk: Some((4096, Duration::from_millis(60))),
            ..Default::default()
        },
    );
    let snapshot = sample_snapshot(&server);
    let (db, _downloads_dir, mgr) = setup_manager(&temp, &server, snapshot.clone());
    let j = mgr
        .start_download("v-img-dual", InstallArchitecture::X64)
        .unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&j.id).unwrap().downloaded_bytes >= 4096
    });
    mgr.pause_download(&j.id).unwrap();
    let resumed = mgr.resume_download(&j.id).unwrap();
    assert_eq!(resumed.phase, DownloadPhase::RestartRequired);

    // 416 Range Not Satisfiable triggers RestartRequired.
    server.set_route(
        "/online-pt.exe",
        ServerRoute {
            body: vec![b'R'; 131_072],
            etag: Some("\"strong-416\"".into()),
            honor_range: true,
            throttle_chunk: Some((4096, Duration::from_millis(60))),
            ..Default::default()
        },
    );
    let j416 = mgr
        .start_download("v-online-pt-x64", InstallArchitecture::X64)
        .unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&j416.id).unwrap().downloaded_bytes >= 4096
    });
    mgr.pause_download(&j416.id).unwrap();
    server.set_route(
        "/online-pt.exe",
        ServerRoute {
            body: vec![b'R'; 131_072],
            etag: Some("\"strong-416\"".into()),
            force_416: true,
            ..Default::default()
        },
    );
    mgr.resume_download(&j416.id).unwrap();
    wait_until(Duration::from_secs(5), || {
        mgr.get_job(&j416.id).unwrap().phase == DownloadPhase::RestartRequired
    });

    // Unwritable destination (file blocking directory creation) returns DestinationUnavailable.
    let blocked = temp.path.join("blocked-dest");
    fs::write(&blocked, b"file").unwrap();
    let bad_mgr = DownloadManager::with_origin_policy(
        db,
        blocked,
        OriginPolicy::TestLocalhost {
            allowed_ports: vec![server.port],
        },
        Arc::new(NoopSink),
    );
    assert!(matches!(
        bad_mgr.start_download("v-online-visio-x64", InstallArchitecture::X64),
        Err(DownloadError::DestinationUnavailable(_))
    ));
}
