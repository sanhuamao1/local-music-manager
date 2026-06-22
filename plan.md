# MP3 Manager — Implementation Plan (Tauri + React)

## Context

Build a high-performance desktop MP3 manager for Windows 11 using **Tauri v2 + React**. The app allows users to manage a local music library with tag-based organization, fast search, built-in audio playback, embedded cover art display, and Explorer integration.

**Architecture choice: Tauri** — Replaces Electron to eliminate the bundled Chromium overhead. Key wins:
- Install size: ~150MB → **~5MB**
- RAM: 200-400MB → **50-100MB**
- Startup: 2-4s → **<1s**
- Uses system WebView2 (built into Windows 11), no bundled browser
- Rust backend for scanner + database — native speed, no WASM compromise
- React frontend 100% unchanged — same components, same CSS

## Tech Stack

| Layer | Technology | Role |
|-------|-----------|------|
| Desktop shell | **Tauri v2** | Window management, system tray, native APIs |
| Frontend bundler | Vite + React 18 | Same as Electron plan |
| Frontend→Backend | `@tauri-apps/api` `invoke()` | Replaces IPC channels + preload.js |
| Database | **rusqlite** (Rust native SQLite) | Direct file persistence, no manual export |
| ID3 tag reading | **lofty** (Rust crate) | Tags + embedded pictures, native speed |
| Audio playback | HTML5 Audio | Via Tauri `convertFileSrc()` |
| File traversal | **walkdir** (Rust crate) | Parallel directory scanning |
| Packaging | `tauri-cli` → NSIS/MSI | `npm run tauri build` |

## File Structure

```
mp3Manager/
├── package.json                # npm deps: react, vite, @tauri-apps/api, etc.
├── vite.config.js              # Vite + React, base: './'
├── index.html                  # Vite entry HTML
├── src/                        # React frontend (100% SAME as Electron plan)
│   ├── main.jsx                # React entry point
│   ├── App.jsx                 # Root component + state orchestration
│   ├── App.css                 # Global styles (dark theme)
│   └── components/
│       ├── Toolbar.jsx         # [Select Folder] [Sync] + status
│       ├── SearchBar.jsx       # Debounced search input
│       ├── FilterRow.jsx       # Artist/Album dropdowns + Tag chips
│       ├── SongTable.jsx       # Songs table container
│       ├── SongRow.jsx         # Single row — double-click play, 📁 🏷
│       ├── CoverArt.jsx        # Reusable cover image w/ music-note placeholder
│       ├── TagEditor.jsx       # Tag edit modal (add/remove tags)
│       ├── PlayerBar.jsx       # Audio player + large cover art display
│       └── Onboarding.jsx      # Welcome screen when no folder selected
├── src-tauri/                  # Tauri Rust backend (NEW)
│   ├── Cargo.toml              # Rust deps: tauri, rusqlite, lofty, walkdir, serde
│   ├── tauri.conf.json         # Tauri config (window, bundle, protocol)
│   ├── capabilities/
│   │   └── default.json        # Permission grants for plugins
│   ├── src/
│   │   ├── main.rs             # Tauri bootstrap, command registration
│   │   ├── database.rs         # Schema, CRUD, search queries
│   │   ├── scanner.rs          # Folder scan + ID3 reading + cover extraction
│   │   └── commands.rs         # All #[tauri::command] functions (the "IPC" layer)
│   └── icons/                  # App icons (auto-generated)
└── assets/
    └── icon.png                # Source icon
```

## Database Schema (unchanged)

```sql
songs (id INTEGER PK, file_path TEXT UNIQUE, file_name, title, artist, album,
       duration REAL, file_size INTEGER, has_cover INTEGER DEFAULT 0,
       created_at, updated_at)
tags (id INTEGER PK, name TEXT UNIQUE)
song_tags (song_id FK, tag_id FK, PRIMARY KEY)
```
Indexes on `artist`, `album`, `title`, `file_path`.

**Key difference from Electron**: `rusqlite` writes directly to disk — no `export()`/`persistToDisk()` gymnastics. It's a real SQLite database file at all times.

## Rust Backend Design

### Cargo.toml dependencies
```toml
[dependencies]
tauri = { version = "2", features = ["protocol-asset"] }
tauri-plugin-dialog = "2"       # Native folder picker
tauri-plugin-shell = "2"        # Open Explorer (showItemInFolder)
tauri-plugin-fs = "2"           # File system access
serde = { version = "1", features = ["derive"] }
serde_json = "1"
rusqlite = { version = "0.31", features = ["bundled"] }
lofty = "0.21"                  # ID3/MP4/FLAC tag reading
walkdir = "2"
chrono = "0.4"
```

### commands.rs — Tauri Commands (replaces all IPC handlers)

These `#[tauri::command]` functions are callable from React via `invoke()`:

```rust
// Each maps 1:1 to the old IPC channels
#[tauri::command] fn select_folder(app: tauri::AppHandle) -> Result<String, String>
#[tauri::command] fn get_saved_folder(app: tauri::AppHandle) -> Result<Option<String>, String>
#[tauri::command] fn init_library(app: tauri::AppHandle, folder: &str) -> Result<ScanResult, String>
#[tauri::command] fn sync_library(app: tauri::AppHandle, folder: &str) -> Result<SyncResult, String>
#[tauri::command] fn search_songs(app: tauri::AppHandle, filters: SearchFilters) -> Result<Vec<Song>, String>
#[tauri::command] fn get_all_songs(app: tauri::AppHandle) -> Result<Vec<Song>, String>
#[tauri::command] fn get_all_tags(app: tauri::AppHandle) -> Result<Vec<Tag>, String>
#[tauri::command] fn add_tag(app: tauri::AppHandle, song_id: i64, tag_name: &str) -> Result<Tag, String>
#[tauri::command] fn remove_tag(app: tauri::AppHandle, song_id: i64, tag_id: i64) -> Result<(), String>
#[tauri::command] fn show_in_folder(app: tauri::AppHandle, file_path: &str) -> Result<(), String>
#[tauri::command] fn get_audio_url(file_path: &str) -> Result<String, String>
#[tauri::command] fn get_cover_url(app: tauri::AppHandle, song_id: i64) -> Result<Option<String>, String>
```

### State management in Rust
```rust
// main.rs
use std::sync::Mutex;
use rusqlite::Connection;

struct AppState {
    db: Mutex<Connection>,
    folder: Mutex<Option<String>>,
    covers_dir: Mutex<PathBuf>,
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .manage(AppState { /* ... */ })
        .invoke_handler(tauri::generate_handler![
            commands::select_folder,
            commands::init_library,
            commands::sync_library,
            commands::search_songs,
            // ... all commands
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

### database.rs — rusqlite wrapper
```rust
pub fn init_db(db: &Connection) {
    db.execute_batch("
        CREATE TABLE IF NOT EXISTS songs (...);
        CREATE TABLE IF NOT EXISTS tags (...);
        CREATE TABLE IF NOT EXISTS song_tags (...);
        CREATE INDEX IF NOT EXISTS idx_songs_artist ON songs(artist);
        -- etc.
    ").unwrap();
}

pub fn search(db: &Connection, filters: &SearchFilters) -> Vec<Song> {
    let mut sql = String::from("SELECT DISTINCT s.* FROM songs s");
    let mut params: Vec<Box<dyn rusqlite::types::ToSql>> = vec![];
    // Build JOIN + WHERE dynamically (same logic as JS version)
    // ...
    let mut stmt = db.prepare(&sql).unwrap();
    let rows = stmt.query_map(params_from_iter, |row| { /* map to Song */ }).unwrap();
    rows.filter_map(|r| r.ok()).collect()
}
```

### scanner.rs — lofty + walkdir
```rust
use lofty::{read_from_path, AudioFile, ItemKey, TaggedFileExt};
use walkdir::WalkDir;

pub fn scan_folder(folder: &Path, db: &Connection, covers_dir: &Path) -> ScanResult {
    let mut new_songs = 0;
    let mut skipped = 0;

    for entry in WalkDir::new(folder)
        .follow_links(false)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        let path = entry.path();
        if path.extension().map_or(true, |ext| {
            ext.to_str().map_or(true, |e| e != "mp3")  // case-insensitive
        }) {
            continue;
        }

        let tagged = match read_from_path(path) {
            Ok(t) => t,
            Err(_) => { skipped += 1; continue; }
        };

        let tag = tagged.primary_tag().or_else(|| tagged.first_tag());
        let props = tagged.properties();

        // Read ID3 fields
        let title = tag.and_then(|t| t.get_string(&ItemKey::TrackTitle))
            .map(|s| s.to_string())
            .unwrap_or_else(|| path.file_stem().unwrap().to_string_lossy().to_string());
        let artist = tag.and_then(|t| t.get_string(&ItemKey::TrackArtist))
            .map(|s| s.to_string())
            .unwrap_or_else(|| "Unknown Artist".to_string());
        // ... album, duration, file_size

        // Extract cover
        let has_cover = extract_cover(&tagged, covers_dir, song_id);

        // INSERT INTO songs ...
        new_songs += 1;
    }
    ScanResult { new_songs, skipped, total: new_songs + skipped }
}
```

## Cover Art (lofty + file cache)

```rust
// cover.rs
use lofty::picture::PictureInformation;
use std::fs;

pub fn extract_cover(tagged: &TaggedFile, covers_dir: &Path, song_id: i64) -> bool {
    let tag = match tagged.primary_tag().or_else(|| tagged.first_tag()) {
        Some(t) => t,
        None => return false,
    };

    let pictures = tag.pictures();
    if pictures.is_empty() {
        return false;
    }

    let pic = &pictures[0];
    let ext = match pic.mime_type() {
        Some(m) if m == "image/jpeg" => "jpg",
        Some(m) if m == "image/png" => "png",
        _ => "jpg",
    };

    let path = covers_dir.join(format!("{}.{}", song_id, ext));
    // pic.data() returns &[u8] — write directly
    fs::write(&path, pic.data()).is_ok()
}
```

## React Frontend Changes

### Old (Electron): `window.mp3API.searchSongs(filters)`
### New (Tauri): `import { invoke } from '@tauri-apps/api/core'; invoke('search_songs', { filters })`

```jsx
// App.jsx — example of invoke usage
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { convertFileSrc } from '@tauri-apps/api/core';

function App() {
  // Select folder
  const handleSelectFolder = async () => {
    const selected = await open({ directory: true, title: 'Select Music Folder' });
    if (selected) {
      const result = await invoke('init_library', { folder: selected });
      setSongs(result.songs);
      setTags(result.tags);
      setFolderPath(selected);
      setIsInitialized(true);
    }
  };

  // Search
  const handleSearch = async (filters) => {
    const songs = await invoke('search_songs', { filters });
    setSongs(songs);
  };

  // Play audio — convert file:// path to Tauri asset URL
  const playSong = (song) => {
    const assetUrl = convertFileSrc(song.file_path);
    audioRef.current.src = assetUrl;
    audioRef.current.play();
    setCurrentSong(song);
    setIsPlaying(true);
  };

  // Get cover URL
  const getCoverUrl = async (songId) => {
    return await invoke('get_cover_url', { songId });
  };

  // ...
}
```

## IPC Channel Mapping: Electron → Tauri

| Electron IPC (`preload.js`) | Tauri (`invoke`) |
|---------------------------|------------------|
| `mp3API.selectFolder()` | `invoke('select_folder')` or `open()` from plugin-dialog |
| `mp3API.initDatabase(folder)` | `invoke('init_library', { folder })` |
| `mp3API.syncDatabase()` | `invoke('sync_library', { folder })` |
| `mp3API.searchSongs(filters)` | `invoke('search_songs', { filters })` |
| `mp3API.getAllSongs()` | `invoke('get_all_songs')` |
| `mp3API.getAllTags()` | `invoke('get_all_tags')` |
| `mp3API.addTag(songId, name)` | `invoke('add_tag', { songId, tagName })` |
| `mp3API.removeTag(songId, tagId)` | `invoke('remove_tag', { songId, tagId })` |
| `mp3API.showItemInFolder(path)` | `invoke('show_in_folder', { filePath })` |
| `mp3API.getAudioUrl(path)` | `convertFileSrc(path)` (built-in!) |
| `mp3API.getCoverUrl(songId)` | `invoke('get_cover_url', { songId })` |

**Key simplification**: No `preload.js`, no `contextBridge`, no custom protocol setup. Tauri handles file→URL conversion natively via `convertFileSrc()`.

## Component Tree & Data Flow (unchanged)

```
App (state: songs, tags, filters, currentSong, isPlaying, folderPath, isInitialized)
├── Onboarding           (shown when !isInitialized)
├── Toolbar              (props: onSelectFolder, onSync, folderPath)
├── SearchBar            (props: value, onChange — debounced 200ms)
├── FilterRow            (props: artists, albums, tags, selectedFilters, onFilterChange)
├── SongTable            (props: songs, onPlay, onLocate, onEditTags)
│   └── SongRow[]        (props: song, onPlay, onLocate, onEditTags)
│         └── CoverArt   (props: songId, size=32)
├── TagEditor (modal)    (props: song, tags, onAddTag, onRemoveTag, onClose)
└── PlayerBar            (props: currentSong, isPlaying, audioRef)
      └── CoverArt       (props: songId, size=180)
```

## Key Design Decisions

1. **React 前端 100% 不变** — 组件结构、CSS、暗色主题、交互逻辑完全复用
2. **`invoke()` 替代 IPC** — Tauri 的类型安全命令系统，替代 preload.js 的 contextBridge
3. **rusqlite (`bundled` feature)** — 编译时静态链接 SQLite，零系统依赖，直接文件持久化
4. **lofty** — Rust 原生 ID3 读取，比 music-metadata (JS) 快 3-5x
5. **`convertFileSrc()`** — Tauri 内置将本地文件路径转为 WebView 可访问的 URL，无需自定义协议
6. **双击播放 + 隐式播放列表** — 与 Electron 版设计一致
7. **封面文件缓存** — 提取到 `app_data/covers/{songId}.{ext}`，不在 DB 中存 BLOB
8. **Debounced search 200ms** — 搜索逻辑在 Rust 端执行 SQL LIKE/JOIN
9. **Config persistence** — `app_data/config.json` 存储 lastFolder

## Build & Dev Setup

```json
// package.json scripts
{
  "dev": "vite",
  "build": "vite build",
  "tauri": "tauri"
}
```

```bash
# Development
npm run tauri dev
# → Starts Vite dev server → compiles Rust backend → opens Tauri window

# Production build
npm run tauri build
# → Vite builds React to dist/ → cargo builds Rust → NSIS installer
```

**Dev workflow**: `npm run tauri dev` does everything — no `concurrently` + `wait-on` needed. Tauri CLI orchestrates Vite + Cargo itself.

## Implementation Order

### Phase 1: Project scaffolding
1. `npm create vite@latest mp3Manager -- --template react` → scaffold Vite+React
2. `npm install @tauri-apps/cli @tauri-apps/api @tauri-apps/plugin-dialog @tauri-apps/plugin-shell`
3. `npx tauri init` → generate `src-tauri/`
4. Configure `tauri.conf.json` (window title, size, bundle settings)
5. Add Rust deps to `Cargo.toml`

### Phase 2: Rust backend
6. **`database.rs`** — schema migration, CRUD, search query builder
7. **`scanner.rs`** — walkdir traversal, lofty ID3 reading, cover extraction
8. **`commands.rs`** — all `#[tauri::command]` functions wired to DB/scanner
9. **`main.rs`** — app builder, plugin registration, state management

### Phase 3: React frontend (same as Electron plan)
10. `App.jsx` + `App.css` — layout shell, state, invoke wiring
11. `Onboarding.jsx` — welcome + folder selection
12. `Toolbar.jsx` — select folder + sync buttons
13. `SearchBar.jsx` — debounced search input
14. `FilterRow.jsx` — artist/album dropdowns + tag chips
15. `SongTable.jsx` + `SongRow.jsx` — table with cover thumbnails
16. `CoverArt.jsx` — reusable cover display with fallback
17. `TagEditor.jsx` — modal for add/remove tags
18. `PlayerBar.jsx` — audio player + large cover art

## Verification

1. `npm run tauri dev` → Vite starts → Rust compiles → Tauri window opens (~5s first build, <1s hot reload)
2. Onboarding shows → click "Select Folder" → native folder picker opens → pick folder → songs populate with cover thumbnails
3. Search/filter in real-time — debounced queries hit Rust backend, SQL results return instantly
4. **Double-click** a row → audio plays via `convertFileSrc()`; PlayerBar shows cover art + progress
5. Click 📁 → Windows Explorer opens with file highlighted (via `tauri-plugin-shell`)
6. Click 🏷 → tag editor modal → add/remove tags → persists via rusqlite
7. Click Sync → scanner detects new/removed files → table updates
8. Close and reopen → all data persists, auto-loads last folder
9. Build: `npm run tauri build` → NSIS installer (~5MB) → install → run
10. Check `%APPDATA%/com.mp3manager.app/covers/` → one image per song with embedded art
11. Open `%APPDATA%/com.mp3manager.app/music.db` with any SQLite tool → verify data
