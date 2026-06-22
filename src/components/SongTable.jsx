import SongRow from './SongRow.jsx';

export default function SongTable({
  songs,
  onPlay,
  onLocate,
  onEditTags,
  onAddTag,
  onRemoveTag,
  onTagFilterClick,
  onArtistFilterClick,
  onAlbumFilterClick,
  getCoverUrl,
  currentSong,
  editingSongId,
  allTags,
  onCloseTagEdit,
}) {
  if (!songs || songs.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
        暂无歌曲。请选择文件夹并点击同步来扫描你的音乐库。
      </div>
    );
  }

  const formatDuration = (secs) => {
    if (!secs || secs <= 0) return '--';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const formatSize = (bytes) => {
    if (!bytes) return '--';
    const mb = bytes / (1024 * 1024);
    return mb >= 1 ? `${mb.toFixed(1)} MB` : `${(bytes / 1024).toFixed(0)} KB`;
  };

  return (
    <table className="song-table">
      <thead>
        <tr>
          <th style={{ width: 30 }}>#</th>
          <th style={{ width: 36 }}></th>
          <th>标题</th>
          <th>歌手</th>
          <th style={{ width: 120 }}>专辑</th>
          <th style={{ width: 80 }}>时长</th>
          <th style={{ width: 80 }}>大小</th>
          <th style={{ width: 200 }}>标签</th>
          <th style={{ width: 70 }}>操作</th>
        </tr>
      </thead>
      <tbody>
        {songs.map((song, i) => (
          <SongRow
            key={song.id || i}
            index={i + 1}
            song={song}
            onPlay={onPlay}
            onLocate={onLocate}
            onEditTags={onEditTags}
            onAddTag={onAddTag}
            onRemoveTag={onRemoveTag}
            onTagFilterClick={onTagFilterClick}
            onArtistFilterClick={onArtistFilterClick}
            onAlbumFilterClick={onAlbumFilterClick}
            getCoverUrl={getCoverUrl}
            isPlaying={currentSong?.id === song.id}
            isEditing={editingSongId === song.id}
            allTags={allTags}
            formatDuration={formatDuration}
            formatSize={formatSize}
            onCloseTagEdit={onCloseTagEdit}
          />
        ))}
      </tbody>
    </table>
  );
}
