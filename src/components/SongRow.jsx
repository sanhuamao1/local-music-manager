import { useRef } from 'react';
import CoverArt from './CoverArt.jsx';
import InlineTagEditor from './InlineTagEditor.jsx';

export default function SongRow({
  index,
  song,
  onPlay,
  onLocate,
  onEditTags,
  onAddTag,
  onRemoveTag,
  onTagFilterClick,
  onArtistFilterClick,
  onAlbumFilterClick,
  getCoverUrl,
  isPlaying,
  isEditing,
  allTags,
  formatDuration,
  formatSize,
  onCloseTagEdit,
}) {
  const songTags = song.tags || [];
  const clickTimerRef = useRef(null);

  return (
    <tr
      className={`${isPlaying ? 'playing' : ''} ${isEditing ? 'editing' : ''}`}
      onDoubleClick={() => onPlay(song)}
    >
      <td className="index">{index}</td>
      <td>
        <CoverArt songId={song.id} size={32} getCoverUrl={getCoverUrl} />
      </td>
      <td title={song.title}>{song.title || song.file_name}</td>
      <td
        className="filterable"
        onClick={(e) => {
          e.stopPropagation();
          onArtistFilterClick(song.artist);
        }}
      >
        {song.artist || '未知歌手'}
      </td>
      <td
        className="filterable"
        onClick={(e) => {
          e.stopPropagation();
          onAlbumFilterClick(song.album);
        }}
      >
        {song.album || '未知专辑'}
      </td>
      <td>{formatDuration(song.duration)}</td>
      <td>{formatSize(song.file_size)}</td>
      <td className="tag-cell" onDoubleClick={(e) => {
        e.stopPropagation();
        clearTimeout(clickTimerRef.current);
        onEditTags(song);
      }}>
        {isEditing ? (
          <InlineTagEditor
            song={song}
            allTags={allTags}
            songTags={songTags}
            onAddTag={onAddTag}
            onRemoveTag={onRemoveTag}
            onClose={onCloseTagEdit}
          />
        ) : songTags.length > 0 ? (
          songTags.map((t) => {
            const name = typeof t === 'object' ? t.name : t;
            return (
              <span
                key={typeof t === 'object' ? t.id : t}
                className="tag-chip tag-clickable"
                onClick={(e) => {
                  e.stopPropagation();
                  clickTimerRef.current = setTimeout(() => {
                    onTagFilterClick(name);
                  }, 200);
                }}
              >
                {name}
              </span>
            );
          })
        ) : (
          <span
            className="tag-placeholder"
            onDoubleClick={(e) => { e.stopPropagation(); onEditTags(song); }}
          >
            --
          </span>
        )}
      </td>
      <td>
        <button className="action-btn" onClick={() => onLocate(song.file_path)} title="在资源管理器中显示">
          📁
        </button>
      </td>
    </tr>
  );
}
