#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use rusqlite::Connection;

mod commands;
mod database;
mod scanner;

pub struct AppState {
    pub db: Mutex<Connection>,
    pub folder: Mutex<Option<String>>,
    pub covers_dir: Mutex<PathBuf>,
}

fn main() {
    // Determine app data directory early
    let app_data_dir = dirs_next().unwrap_or_else(|| PathBuf::from("."));
    let db_path = app_data_dir.join("music.db");

    // Ensure parent directory exists
    if let Some(parent) = db_path.parent() {
        fs::create_dir_all(parent).expect("Failed to create app data directory");
    }

    // Open SQLite connection
    let conn = Connection::open(&db_path).expect("Failed to open database");
    // Enable WAL mode for better concurrent access
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")
        .expect("Failed to set pragmas");

    database::init_db(&conn).expect("Failed to initialize database");

    let covers_dir = app_data_dir.join("covers");
    fs::create_dir_all(&covers_dir).ok();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .manage(AppState {
            db: Mutex::new(conn),
            folder: Mutex::new(None),
            covers_dir: Mutex::new(covers_dir),
        })
        .invoke_handler(tauri::generate_handler![
            commands::select_folder,
            commands::get_saved_folder,
            commands::init_library,
            commands::sync_library,
            commands::search_songs,
            commands::get_all_songs,
            commands::get_all_tags,
            commands::add_tag,
            commands::remove_tag,
            commands::show_in_folder,
            commands::get_cover_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// Get the app data directory (e.g. %APPDATA%/com.mp3manager.app/)
fn dirs_next() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var("APPDATA")
            .ok()
            .map(|p| PathBuf::from(p).join("com.mp3manager.app"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var("HOME")
            .or_else(|_| std::env::var("USERPROFILE"))
            .ok()
            .map(|p| PathBuf::from(p).join(".local").join("share").join("com.mp3manager.app"))
    }
}
