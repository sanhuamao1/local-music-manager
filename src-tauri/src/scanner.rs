use lofty::prelude::*;
use lofty::file::TaggedFileExt;
use lofty::picture::{MimeType, Picture};
use lofty::tag::ItemKey;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::Path;
use walkdir::WalkDir;

use crate::database;

/// Audio file extensions supported for scanning and playback
const SUPPORTED_EXTENSIONS: &[&str] = &[
    "mp3", "flac", "wav", "ogg", "opus", "aac", "m4a", "mp4", "wma",
];

#[derive(Debug, Serialize, Deserialize)]
pub struct ScanResult {
    pub new_songs: usize,
    pub skipped: usize,
    pub migrated: usize,
    pub total: usize,
}

pub fn scan_folder(folder: &Path, db: &Connection, covers_dir: &Path) -> ScanResult {
    // Ensure covers directory exists
    fs::create_dir_all(covers_dir).ok();

    let existing = database::get_existing_paths(db).unwrap_or_default();
    let mut name_map = database::get_song_name_map(db).unwrap_or_default();

    let mut new_songs = 0;
    let mut skipped = 0;
    let mut migrated = 0;
    let mut scanned_paths = HashSet::new();

    for entry in WalkDir::new(folder)
        .follow_links(false)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        let path = entry.path();

        if !path.is_file() {
            continue;
        }

        // Check extension (case-insensitive)
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase())
            .unwrap_or_default();

        if !SUPPORTED_EXTENSIONS.contains(&ext.as_str()) {
            continue;
        }

        let abs_path = path.to_string_lossy().to_string();
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Unknown")
            .to_string();

        scanned_paths.insert(abs_path.clone());

        // Skip if already in database at same path
        if existing.contains(&abs_path) {
            // Remove from name_map so it's not used for migration
            name_map.remove(&file_name);
            continue;
        }

        // Try to match by file name (folder migration)
        if let Some(song_id) = name_map.remove(&file_name) {
            database::update_song_path(db, song_id, &abs_path, &file_name).ok();
            migrated += 1;
            continue;
        }

        match process_file(path, &abs_path, db, covers_dir, &ext) {
            Ok(_) => new_songs += 1,
            Err(_) => skipped += 1,
        }
    }

    // Remove songs that no longer exist on disk (and weren't migrated)
    for old_path in &existing {
        if !scanned_paths.contains(old_path) {
            database::delete_song(db, old_path).ok();
        }
    }

    ScanResult {
        new_songs,
        skipped,
        migrated,
        total: new_songs + skipped + migrated,
    }
}

fn process_file(path: &Path, abs_path: &str, db: &Connection, covers_dir: &Path, file_type: &str) -> Result<(), String> {
    let tagged_file = lofty::read_from_path(path)
        .map_err(|e| format!("Failed to read tags from {}: {}", path.display(), e))?;

    let tag = tagged_file.primary_tag().or_else(|| tagged_file.first_tag());
    let properties = tagged_file.properties();

    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Unknown")
        .to_string();

    let title = tag
        .and_then(|t| t.get_string(&ItemKey::TrackTitle))
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            path.file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Unknown")
                .to_string()
        });

    let artist = tag
        .and_then(|t| t.get_string(&ItemKey::TrackArtist))
        .map(|s| s.to_string())
        .unwrap_or_else(|| "Unknown Artist".to_string());

    let album = tag
        .and_then(|t| t.get_string(&ItemKey::AlbumTitle))
        .map(|s| s.to_string())
        .unwrap_or_else(|| "Unknown Album".to_string());

    let duration = properties.duration().as_secs_f64();
    let file_size = match fs::metadata(path) {
        Ok(m) => m.len() as i64,
        Err(_) => 0,
    };

    // Insert into database
    let song_id = database::insert_song(db, abs_path, &file_name, &title, &artist, &album, duration, file_size, false, file_type)
        .map_err(|e| format!("DB insert failed: {}", e))?;

    // Extract cover art
    let has_cover = extract_cover(&tagged_file, covers_dir, song_id);
    if has_cover {
        db.execute(
            "UPDATE songs SET has_cover = 1 WHERE id = ?1",
            rusqlite::params![song_id],
        )
        .map_err(|e| format!("DB update failed: {}", e))?;
    }

    Ok(())
}

fn extract_cover(tagged_file: &lofty::file::TaggedFile, covers_dir: &Path, song_id: i64) -> bool {
    let tag = match tagged_file.primary_tag().or_else(|| tagged_file.first_tag()) {
        Some(t) => t,
        None => return false,
    };

    let pictures: Vec<&Picture> = tag.pictures().into_iter().collect();
    if pictures.is_empty() {
        return false;
    }

    let pic = &pictures[0];
    let ext = match pic.mime_type() {
        Some(MimeType::Jpeg) => "jpg",
        Some(MimeType::Png) => "png",
        _ => "jpg",
    };

    let cover_path = covers_dir.join(format!("{}.{}", song_id, ext));
    fs::write(&cover_path, pic.data()).is_ok()
}
