import { useState, useRef, useCallback, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { readFile } from '@tauri-apps/plugin-fs';
import Onboarding from './components/Onboarding.jsx';
import Toolbar from './components/Toolbar.jsx';
import FilterRow from './components/FilterRow.jsx';
import SongTable from './components/SongTable.jsx';
import PlayerBar from './components/PlayerBar.jsx';

const MIME_MAP = {
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg; codecs=opus',
  aac: 'audio/aac',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  wma: 'audio/x-ms-wma',
};

function getMimeType(filePath) {
  const parts = (filePath || '').split('.');
  const ext = (parts.length > 1 ? parts[parts.length - 1] : '').toLowerCase();
  return MIME_MAP[ext] || 'audio/mpeg';
}

export default function App() {
  const [songs, setSongs] = useState([]);
  const [tags, setTags] = useState([]);
  const [artists, setArtists] = useState([]);
  const [albums, setAlbums] = useState([]);
  const [currentSong, setCurrentSong] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [folderPath, setFolderPath] = useState(null);
  const [isInitialized, setIsInitialized] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [selectedFilters, setSelectedFilters] = useState({ artists: [], albums: [], tags: [] });
  const [editingSongId, setEditingSongId] = useState(null);

  const audioRef = useRef(new Audio());

  // 启动时尝试加载上次保存的文件夹
  useEffect(() => {
    invoke('get_saved_folder').then(async (saved) => {
      if (saved) {
        setFolderPath(saved);
        try {
          const result = await invoke('get_all_songs');
          setSongs(result || []);
        } catch (_) {
          // 数据库可能还不存在，忽略
        }
        try {
          const allTags = await invoke('get_all_tags');
          setTags(allTags || []);
        } catch (_) {}
        setIsInitialized(true);
      }
    }).catch(() => {});
  }, []);

  const loadData = useCallback(async () => {
    const [newSongs, newTags] = await Promise.all([
      invoke('get_all_songs'),
      invoke('get_all_tags'),
    ]);
    setSongs(newSongs || []);
    setTags(newTags || []);
    setArtists([...new Set((newSongs || []).map(s => s.artist).filter(Boolean))]);
    setAlbums([...new Set((newSongs || []).map(s => s.album).filter(Boolean))]);
  }, []);

  const handleSelectFolder = async () => {
    const selected = await open({ directory: true, title: '选择音乐文件夹' });
    if (!selected) return;

    setFolderPath(selected);
    setIsScanning(true);
    try {
      const result = await invoke('init_library', { folder: selected });
      setSongs(result.songs || []);
      setTags(result.tags || []);
      setArtists([...new Set((result.songs || []).map(s => s.artist).filter(Boolean))]);
      setAlbums([...new Set((result.songs || []).map(s => s.album).filter(Boolean))]);
      setIsInitialized(true);
    } catch (err) {
      console.error('初始化库失败:', err);
    } finally {
      setIsScanning(false);
    }
  };

  const handleSync = async () => {
    if (!folderPath) return;
    setIsScanning(true);
    try {
      await invoke('sync_library', { folder: folderPath });
      await loadData();
    } catch (err) {
      console.error('同步失败:', err);
    } finally {
      setIsScanning(false);
    }
  };

  const handleSearch = useCallback(async (text, filters) => {
    setSearchText(text);
    setSelectedFilters(filters);
    try {
      const result = await invoke('search_songs', {
        filters: {
          query: text,
          artists: filters.artists,
          albums: filters.albums,
          tags: filters.tags,
        },
      });
      setSongs(result || []);
    } catch (err) {
      console.error('搜索失败:', err);
    }
  }, []);

  const handlePlaySong = useCallback(async (song) => {
    try {
      const data = await readFile(song.file_path);
      const blob = new Blob([data], { type: getMimeType(song.file_path) });
      const url = URL.createObjectURL(blob);
      if (audioRef.current.src && audioRef.current.src.startsWith('blob:')) {
        URL.revokeObjectURL(audioRef.current.src);
      }
      audioRef.current.src = url;
      await audioRef.current.play();
      setCurrentSong(song);
      setIsPlaying(true);
    } catch (err) {
      console.error('播放失败:', err);
      setIsPlaying(false);
    }
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (!currentSong) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().catch(err => {
        console.error('恢复播放失败:', err);
      });
      setIsPlaying(true);
    }
  }, [currentSong, isPlaying]);

  // 空格键播放/暂停
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.code === 'Space' && e.target === document.body) {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const handleSkip = useCallback((direction) => {
    if (!currentSong || songs.length === 0) return;
    const idx = songs.findIndex(s => s.id === currentSong.id);
    const newIdx = direction === 'prev'
      ? (idx <= 0 ? songs.length - 1 : idx - 1)
      : (idx >= songs.length - 1 ? 0 : idx + 1);
    handlePlaySong(songs[newIdx]);
  }, [currentSong, songs, handlePlaySong]);

  const handleShowInFolder = async (filePath) => {
    try {
      await invoke('show_in_folder', { filePath });
    } catch (err) {
      console.error('打开文件夹失败:', err);
    }
  };

  // 双击标签列 → 进入行内编辑模式
  const handleEditTags = (song) => {
    setEditingSongId(prev => prev === song.id ? null : song.id);
  };

  const handleCloseTagEdit = () => {
    setEditingSongId(null);
  };

  // 单击标签 → 加入过滤
  const handleTagFilterClick = useCallback((tagName) => {
    const current = selectedFilters.tags || [];
    if (!current.includes(tagName)) {
      const newFilters = { ...selectedFilters, tags: [...current, tagName] };
      handleSearch(searchText, newFilters);
    }
  }, [selectedFilters, searchText, handleSearch]);

  const handleArtistFilterClick = useCallback((artistName) => {
    const current = selectedFilters.artists || [];
    if (!current.includes(artistName)) {
      const newFilters = { ...selectedFilters, artists: [...current, artistName] };
      handleSearch(searchText, newFilters);
    }
  }, [selectedFilters, searchText, handleSearch]);

  const handleAlbumFilterClick = useCallback((albumName) => {
    const current = selectedFilters.albums || [];
    if (!current.includes(albumName)) {
      const newFilters = { ...selectedFilters, albums: [...current, albumName] };
      handleSearch(searchText, newFilters);
    }
  }, [selectedFilters, searchText, handleSearch]);

  const handleAddTag = async (songId, tagName) => {
    try {
      const newTag = await invoke('add_tag', { songId, tagName });
      await loadData();
      return newTag;
    } catch (err) {
      console.error('添加标签失败:', err);
    }
  };

  const handleRemoveTag = async (songId, tagId) => {
    try {
      await invoke('remove_tag', { songId, tagId });
      await loadData();
    } catch (err) {
      console.error('移除标签失败:', err);
    }
  };

  const handleGetCoverUrl = async (songId) => {
    try {
      return await invoke('get_cover_url', { songId });
    } catch (_) {
      return null;
    }
  };

  if (!isInitialized) {
    return (
      <div className="app">
        <Onboarding onSelectFolder={handleSelectFolder} isLoading={isScanning} />
      </div>
    );
  }

  return (
    <div className="app">
      <Toolbar
        folderPath={folderPath}
        isScanning={isScanning}
        onSelectFolder={handleSelectFolder}
        onSync={handleSync}
      />
      <FilterRow
        tags={tags}
        selectedFilters={selectedFilters}
        onFilterChange={(filters) => handleSearch(searchText, filters)}
        onSearchChange={(text) => handleSearch(text, selectedFilters)}
      />
      <div className="app-content">
        <SongTable
          songs={songs}
          onPlay={handlePlaySong}
          onLocate={handleShowInFolder}
          onEditTags={handleEditTags}
          onAddTag={handleAddTag}
          onRemoveTag={handleRemoveTag}
          onTagFilterClick={handleTagFilterClick}
          onArtistFilterClick={handleArtistFilterClick}
          onAlbumFilterClick={handleAlbumFilterClick}
          getCoverUrl={handleGetCoverUrl}
          currentSong={currentSong}
          editingSongId={editingSongId}
          allTags={tags}
          onCloseTagEdit={handleCloseTagEdit}
        />
      </div>
      <PlayerBar
        currentSong={currentSong}
        isPlaying={isPlaying}
        onTogglePlay={handleTogglePlay}
        onSkip={handleSkip}
        onLocate={handleShowInFolder}
        getCoverUrl={handleGetCoverUrl}
        audioRef={audioRef}
        setIsPlaying={setIsPlaying}
        setCurrentSong={setCurrentSong}
      />
    </div>
  );
}
