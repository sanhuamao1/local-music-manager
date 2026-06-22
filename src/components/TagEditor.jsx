import { useState } from 'react';

export default function TagEditor({ song, tags, songTags, onAddTag, onRemoveTag, onClose }) {
  const [newTagName, setNewTagName] = useState('');

  const songTagSet = new Set(
    (songTags || []).map((t) => (typeof t === 'object' ? t.id : t))
  );

  const handleAdd = async () => {
    const trimmed = newTagName.trim();
    if (!trimmed) return;
    await onAddTag(song.id, trimmed);
    setNewTagName('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleAdd();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>编辑标签</h3>
        <p className="modal-song-title">
          {song.title || song.file_name} — {song.artist || '未知歌手'}
        </p>

        <div className="tag-input-row">
          <input
            type="text"
            placeholder="输入标签名称..."
            value={newTagName}
            onChange={(e) => setNewTagName(e.target.value)}
            onKeyDown={handleKeyDown}
            autoFocus
          />
          <button onClick={handleAdd}>添加</button>
        </div>

        <div className="existing-tags">
          {tags.map((tag) => (
            <span
              key={tag.id}
              className="tag"
              style={{
                opacity: songTagSet.has(tag.id) ? 1 : 0.35,
              }}
            >
              {tag.name}
              {songTagSet.has(tag.id) && (
                <button onClick={() => onRemoveTag(song.id, tag.id)}>×</button>
              )}
            </span>
          ))}
          {tags.length === 0 && (
            <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              暂无标签，在上方创建新标签
            </span>
          )}
        </div>

        <button className="modal-close" onClick={onClose}>
          关闭
        </button>
      </div>
    </div>
  );
}
