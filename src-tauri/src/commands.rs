use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

use crate::database;
use crate::scanner;
use crate::AppState;

fn get_app_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
}

fn get_db_path(app: &AppHandle) -> PathBuf {
    get_app_dir(app).join("music.db")
}

fn get_config_path(app: &AppHandle) -> PathBuf {
    get_app_dir(app).join("config.json")
}

fn get_covers_dir(app: &AppHandle) -> PathBuf {
    get_app_dir(app).join("covers")
}

#[tauri::command]
pub fn get_saved_folder(app: AppHandle) -> Result<Option<String>, String> {
    let config_path = get_config_path(&app);
    if config_path.exists() {
        let content = fs::read_to_string(&config_path).map_err(|e| e.to_string())?;
        let config: serde_json::Value = serde_json::from_str(&content).map_err(|e| e.to_string())?;
        Ok(config.get("lastFolder").and_then(|v| v.as_str()).map(|s| s.to_string()))
    } else {
        Ok(None)
    }
}

fn save_folder(app: &AppHandle, folder: &str) -> Result<(), String> {
    let config_path = get_config_path(app);
    if let Some(parent) = config_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let config = serde_json::json!({ "lastFolder": folder });
    fs::write(&config_path, serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn select_folder(app: AppHandle) -> Result<String, String> {
    // This is typically handled via plugin-dialog on the frontend side.
    // We keep this for programmatic use.
    let state = app.state::<AppState>();
    let guard = state.folder.lock().map_err(|e| e.to_string())?;
    guard.clone().ok_or_else(|| "No folder selected".to_string())
}

#[tauri::command]
pub fn init_library(app: AppHandle, folder: String) -> Result<InitResult, String> {
    // Save folder preference
    save_folder(&app, &folder)?;

    let db_path = get_db_path(&app);
    let covers_dir = get_covers_dir(&app);

    // Ensure app data directory exists
    if let Some(parent) = db_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let state = app.state::<AppState>();
    let db = state.db.lock().map_err(|e| e.to_string())?;

    database::init_db(&db).map_err(|e| e.to_string())?;

    // Store folder + covers_dir in state
    {
        let mut f = state.folder.lock().map_err(|e| e.to_string())?;
        *f = Some(folder.clone());
    }
    {
        let mut c = state.covers_dir.lock().map_err(|e| e.to_string())?;
        *c = covers_dir.clone();
    }

    let scan_result = scanner::scan_folder(
        &PathBuf::from(&folder),
        &db,
        &covers_dir,
    );

    // Clean up tags that are no longer used by any song
    database::cleanup_orphan_tags(&db).map_err(|e| e.to_string())?;

    let songs = database::get_all_songs(&db).map_err(|e| e.to_string())?;
    let tags = database::get_all_tags(&db).map_err(|e| e.to_string())?;

    Ok(InitResult {
        scan_result,
        songs,
        tags,
    })
}

#[tauri::command]
pub fn sync_library(app: AppHandle, folder: String) -> Result<scanner::ScanResult, String> {
    let state = app.state::<AppState>();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    let covers_dir = get_covers_dir(&app);

    fs::create_dir_all(&covers_dir).map_err(|e| e.to_string())?;

    let scan_result = scanner::scan_folder(
        &PathBuf::from(&folder),
        &db,
        &covers_dir,
    );

    // Clean up tags that are no longer used by any song
    database::cleanup_orphan_tags(&db).map_err(|e| e.to_string())?;

    Ok(scan_result)
}

#[tauri::command]
pub fn search_songs(app: AppHandle, filters: database::SearchFilters) -> Result<Vec<database::Song>, String> {
    let state = app.state::<AppState>();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    database::search_songs(&db, &filters).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_all_songs(app: AppHandle) -> Result<Vec<database::Song>, String> {
    let state = app.state::<AppState>();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    database::get_all_songs(&db).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_all_tags(app: AppHandle) -> Result<Vec<database::Tag>, String> {
    let state = app.state::<AppState>();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    database::get_all_tags(&db).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn add_tag(app: AppHandle, song_id: i64, tag_name: String) -> Result<database::Tag, String> {
    let state = app.state::<AppState>();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    database::add_tag(&db, song_id, &tag_name).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn remove_tag(app: AppHandle, song_id: i64, tag_id: i64) -> Result<(), String> {
    let state = app.state::<AppState>();
    let db = state.db.lock().map_err(|e| e.to_string())?;
    database::remove_tag(&db, song_id, tag_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn show_in_folder(_app: AppHandle, file_path: String) -> Result<(), String> {
    // On Windows, use explorer /select to highlight the file
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("explorer")
            .args(["/select,", &file_path])
            .spawn();
    }
    #[cfg(not(target_os = "windows"))]
    {
        // Fallback: open the parent folder
        if let Some(parent) = std::path::Path::new(&file_path).parent() {
            shell.open(parent.to_string_lossy(), None).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn get_cover_url(app: AppHandle, song_id: i64) -> Result<Option<String>, String> {
    let covers_dir = get_covers_dir(&app);

    // Check both jpg and png extensions
    for ext in &["jpg", "png"] {
        let path = covers_dir.join(format!("{}.{}", song_id, ext));
        if path.exists() {
            let data = fs::read(&path).map_err(|e| e.to_string())?;
            let mime = if *ext == "png" { "image/png" } else { "image/jpeg" };
            let b64 = base64_encode(&data);
            return Ok(Some(format!("data:{};base64,{}", mime, b64)));
        }
    }
    Ok(None)
}

fn base64_encode(data: &[u8]) -> String {
    const CHARS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut result = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        result.push(CHARS[((n >> 18) & 0x3F) as usize] as char);
        result.push(CHARS[((n >> 12) & 0x3F) as usize] as char);
        result.push(if chunk.len() > 1 { CHARS[((n >> 6) & 0x3F) as usize] } else { b'=' } as char);
        result.push(if chunk.len() > 2 { CHARS[(n & 0x3F) as usize] } else { b'=' } as char);
    }
    result
}

#[derive(serde::Serialize)]
pub struct InitResult {
    pub scan_result: scanner::ScanResult,
    pub songs: Vec<database::Song>,
    pub tags: Vec<database::Tag>,
}
