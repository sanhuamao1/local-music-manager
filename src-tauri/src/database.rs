use rusqlite::{params, Connection, Result as SqlResult};
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Song {
    pub id: i64,
    pub file_path: String,
    pub file_name: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration: f64,
    pub file_size: i64,
    pub has_cover: bool,
    pub file_type: String,
    pub tags: Vec<TagInfo>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct TagInfo {
    pub id: i64,
    pub name: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Tag {
    pub id: i64,
    pub name: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SearchFilters {
    pub query: Option<String>,
    pub artists: Option<Vec<String>>,
    pub albums: Option<Vec<String>>,
    pub tags: Option<Vec<String>>,
}

pub fn init_db(db: &Connection) -> SqlResult<()> {
    db.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS songs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            file_path TEXT UNIQUE NOT NULL,
            file_name TEXT NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            artist TEXT NOT NULL DEFAULT 'Unknown Artist',
            album TEXT NOT NULL DEFAULT 'Unknown Album',
            duration REAL DEFAULT 0,
            file_size INTEGER DEFAULT 0,
            has_cover INTEGER DEFAULT 0,
            file_type TEXT NOT NULL DEFAULT 'mp3',
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS tags (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL
        );

        CREATE TABLE IF NOT EXISTS song_tags (
            song_id INTEGER NOT NULL,
            tag_id INTEGER NOT NULL,
            PRIMARY KEY (song_id, tag_id),
            FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE,
            FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_songs_artist ON songs(artist);
        CREATE INDEX IF NOT EXISTS idx_songs_album ON songs(album);
        CREATE INDEX IF NOT EXISTS idx_songs_title ON songs(title);
        CREATE INDEX IF NOT EXISTS idx_songs_file_path ON songs(file_path);
        ",
    )?;

    // Migration: add file_type column for multi-format support
    // .ok() ensures idempotency — ignores error if column already exists
    db.execute(
        "ALTER TABLE songs ADD COLUMN file_type TEXT NOT NULL DEFAULT 'mp3'",
        [],
    ).ok();

    Ok(())
}

pub fn insert_song(db: &Connection, file_path: &str, file_name: &str, title: &str, artist: &str, album: &str, duration: f64, file_size: i64, has_cover: bool, file_type: &str) -> SqlResult<i64> {
    db.execute(
        "INSERT OR REPLACE INTO songs (file_path, file_name, title, artist, album, duration, file_size, has_cover, file_type, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, datetime('now'))",
        params![file_path, file_name, title, artist, album, duration, file_size, has_cover as i32, file_type],
    )?;
    Ok(db.last_insert_rowid())
}

pub fn delete_song(db: &Connection, file_path: &str) -> SqlResult<()> {
    db.execute("DELETE FROM songs WHERE file_path = ?1", params![file_path])?;
    Ok(())
}

/// Returns (file_name, song_id) for all songs, used for migration matching
pub fn get_song_name_map(db: &Connection) -> SqlResult<std::collections::HashMap<String, i64>> {
    let mut stmt = db.prepare("SELECT file_name, id FROM songs")?;
    let rows = stmt.query_map(params![], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
    })?;
    let mut map = std::collections::HashMap::new();
    for row in rows {
        if let Ok((name, id)) = row {
            map.insert(name, id);
        }
    }
    Ok(map)
}

/// Update song path after folder migration
pub fn update_song_path(db: &Connection, song_id: i64, new_path: &str, new_file_name: &str) -> SqlResult<()> {
    db.execute(
        "UPDATE songs SET file_path = ?1, file_name = ?2, updated_at = datetime('now') WHERE id = ?3",
        params![new_path, new_file_name, song_id],
    )?;
    Ok(())
}

pub fn get_all_songs(db: &Connection) -> SqlResult<Vec<Song>> {
    get_songs_with_tags(db, "SELECT s.* FROM songs s ORDER BY s.artist, s.album, s.title", params![])
}

pub fn search_songs(db: &Connection, filters: &SearchFilters) -> SqlResult<Vec<Song>> {
    let mut sql = String::from("SELECT s.* FROM songs s");
    let mut conditions: Vec<String> = Vec::new();
    let mut param_values: Vec<Box<dyn rusqlite::types::ToSql>> = Vec::new();
    let mut param_idx = 1;
    let mut group_by_clause: Option<String> = None;

    // Tag filter requires JOIN
    if let Some(ref tags) = filters.tags {
        if !tags.is_empty() {
            sql.push_str(" JOIN song_tags st ON s.id = st.song_id JOIN tags t ON st.tag_id = t.id");
            let placeholders: Vec<String> = tags.iter().map(|_| {
                let p = format!("?{}", param_idx);
                param_idx += 1;
                p
            }).collect();
            conditions.push(format!("t.name IN ({})", placeholders.join(",")));
            for tag in tags {
                param_values.push(Box::new(tag.clone()));
            }
            // AND semantics: song must have ALL selected tags
            group_by_clause = Some(format!(
                "GROUP BY s.id HAVING COUNT(DISTINCT t.id) = {}",
                tags.len()
            ));
        }
    }

    // Text query
    if let Some(ref query) = filters.query {
        let q = query.trim();
        if !q.is_empty() {
            let like = format!("%{}%", q);
            conditions.push(format!(
                "(s.title LIKE ?{p} OR s.artist LIKE ?{p} OR s.album LIKE ?{p} OR s.file_name LIKE ?{p})",
                p = param_idx
            ));
            param_values.push(Box::new(like));
            param_idx += 1;
        }
    }

    // Artist filter
    if let Some(ref artists) = filters.artists {
        if !artists.is_empty() {
            let placeholders: Vec<String> = artists.iter().map(|_| {
                let p = format!("?{}", param_idx);
                param_idx += 1;
                p
            }).collect();
            conditions.push(format!("s.artist IN ({})", placeholders.join(",")));
            for artist in artists {
                param_values.push(Box::new(artist.clone()));
            }
        }
    }

    // Album filter
    if let Some(ref albums) = filters.albums {
        if !albums.is_empty() {
            let placeholders: Vec<String> = albums.iter().map(|_| {
                let p = format!("?{}", param_idx);
                param_idx += 1;
                p
            }).collect();
            conditions.push(format!("s.album IN ({})", placeholders.join(",")));
            for album in albums {
                param_values.push(Box::new(album.clone()));
            }
        }
    }

    if !conditions.is_empty() {
        sql.push_str(" WHERE ");
        sql.push_str(&conditions.join(" AND "));
    }

    if let Some(ref gb) = group_by_clause {
        sql.push(' ');
        sql.push_str(gb);
    }

    sql.push_str(" ORDER BY s.artist, s.album, s.title");

    let params_refs: Vec<&dyn rusqlite::types::ToSql> = param_values.iter().map(|p| p.as_ref()).collect();
    get_songs_with_tags(db, &sql, params_refs.as_slice())
}

pub fn get_all_tags(db: &Connection) -> SqlResult<Vec<Tag>> {
    let mut stmt = db.prepare("SELECT id, name FROM tags ORDER BY name")?;
    let rows = stmt.query_map(params![], |row| {
        Ok(Tag {
            id: row.get(0)?,
            name: row.get(1)?,
        })
    })?;
    rows.collect()
}

pub fn add_tag(db: &Connection, song_id: i64, tag_name: &str) -> SqlResult<Tag> {
    // Insert tag if not exists
    db.execute(
        "INSERT OR IGNORE INTO tags (name) VALUES (?1)",
        params![tag_name],
    )?;

    let tag_id: i64 = db.query_row(
        "SELECT id FROM tags WHERE name = ?1",
        params![tag_name],
        |row| row.get(0),
    )?;

    // Link tag to song
    db.execute(
        "INSERT OR IGNORE INTO song_tags (song_id, tag_id) VALUES (?1, ?2)",
        params![song_id, tag_id],
    )?;

    // Update song timestamp
    db.execute(
        "UPDATE songs SET updated_at = datetime('now') WHERE id = ?1",
        params![song_id],
    )?;

    Ok(Tag {
        id: tag_id,
        name: tag_name.to_string(),
    })
}

pub fn remove_tag(db: &Connection, song_id: i64, tag_id: i64) -> SqlResult<()> {
    db.execute(
        "DELETE FROM song_tags WHERE song_id = ?1 AND tag_id = ?2",
        params![song_id, tag_id],
    )?;
    db.execute(
        "UPDATE songs SET updated_at = datetime('now') WHERE id = ?1",
        params![song_id],
    )?;
    Ok(())
}

pub fn cleanup_orphan_tags(db: &Connection) -> SqlResult<usize> {
    db.execute(
        "DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM song_tags)",
        params![],
    )
}

pub fn get_existing_paths(db: &Connection) -> SqlResult<std::collections::HashSet<String>> {
    let mut stmt = db.prepare("SELECT file_path FROM songs")?;
    let rows = stmt.query_map(params![], |row| row.get::<_, String>(0))?;
    let mut set = std::collections::HashSet::new();
    for row in rows {
        if let Ok(path) = row {
            set.insert(path);
        }
    }
    Ok(set)
}

// Helper: fetch songs with their tags
fn get_songs_with_tags(db: &Connection, sql: &str, params: &[&dyn rusqlite::types::ToSql]) -> SqlResult<Vec<Song>> {
    let mut stmt = db.prepare(sql)?;
    let rows = stmt.query_map(
        params_from_slice(params),
        |row| {
            Ok(Song {
                id: row.get(0)?,
                file_path: row.get(1)?,
                file_name: row.get(2)?,
                title: row.get(3)?,
                artist: row.get(4)?,
                album: row.get(5)?,
                duration: row.get(6)?,
                file_size: row.get(7)?,
                has_cover: row.get::<_, i32>(8)? != 0,
                file_type: row.get(9)?,
                tags: Vec::new(),
            })
        },
    )?;

    let mut songs: Vec<Song> = Vec::new();
    for row in rows {
        if let Ok(mut song) = row {
            // Fetch tags for this song
            if let Ok(tags) = get_tags_for_song(db, song.id) {
                song.tags = tags;
            }
            songs.push(song);
        }
    }
    Ok(songs)
}

fn get_tags_for_song(db: &Connection, song_id: i64) -> SqlResult<Vec<TagInfo>> {
    let mut stmt = db.prepare(
        "SELECT t.id, t.name FROM tags t
         JOIN song_tags st ON t.id = st.tag_id
         WHERE st.song_id = ?1
         ORDER BY t.name",
    )?;
    let rows = stmt.query_map(params![song_id], |row| {
        Ok(TagInfo {
            id: row.get(0)?,
            name: row.get(1)?,
        })
    })?;
    rows.collect()
}

// Workaround: rusqlite 0.31 requires a slice of &dyn ToSql, not an iterator
fn params_from_slice<'a>(params: &'a [&'a dyn rusqlite::types::ToSql]) -> &'a [&'a dyn rusqlite::types::ToSql] {
    params
}
