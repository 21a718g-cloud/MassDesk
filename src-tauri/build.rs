fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&[
        "get_catalog",
        "refresh_catalog",
        "list_downloads",
        "start_download",
        "pause_download",
        "resume_download",
        "restart_download",
        "cancel_download",
        "get_inventory",
        "check_install_conflict",
        "install",
        "list_operations",
        "reconcile_operations",
        "get_artifact_provenance",
        "get_latest_diagnostic",
        "diagnose",
        "activate_office",
        "activate_windows",
        "export_redacted_report",
        "get_preferences",
        "set_preferences",
        "choose_downloads_folder",
        "reset_downloads_folder",
        "cleanup_download_files",
        "open_windows_apps_settings",
        "open_external_url",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to build MassDesk Tauri metadata");
}
