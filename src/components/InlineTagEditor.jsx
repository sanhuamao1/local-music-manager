import { useState, useRef, useEffect, useCallback } from 'react';

export default function InlineTagEditor({ song, allTags, songTags, onAddTag, onRemoveTag, onClose }) {
  const [inputValue, setInputValue] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const inputRef = useRef(null);
  const dropdownRef = useRef(null);
  const containerRef = useRef(null);

  const currentTagNames = new Set(
    (songTags || []).map((t) => (typeof t === 'object' ? t.name.toLowerCase() : t.toLowerCase()))
  );

  // 过滤未添加的标签，匹配输入
  const filteredTags = (allTags || []).filter(
    (t) => !currentTagNames.has(t.name.toLowerCase()) &&
      t.name.toLowerCase().includes(inputValue.toLowerCase().trim())
  );

  const canCreateNew = inputValue.trim().length > 0
    && !currentTagNames.has(inputValue.trim().toLowerCase())
    && filteredTags.length === 0;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // 点击外部关闭
  useEffect(() => {
    const handleClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [onClose]);

  // 重置高亮
  useEffect(() => {
    setHighlightIndex(0);
  }, [inputValue]);

  const doAddTag = useCallback(async (tagName) => {
    const trimmed = tagName.trim();
    if (!trimmed) return;
    if (currentTagNames.has(trimmed.toLowerCase())) return;
    await onAddTag(song.id, trimmed);
    setInputValue('');
    setShowDropdown(false);
    inputRef.current?.focus();
  }, [song.id, onAddTag, currentTagNames]);

  const handleKeyDown = (e) => {
    if (!showDropdown && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setShowDropdown(true);
      return;
    }

    const totalItems = filteredTags.length + (canCreateNew ? 1 : 0);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((prev) => Math.min(prev + 1, totalItems - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (showDropdown && totalItems > 0) {
        if (highlightIndex < filteredTags.length) {
          doAddTag(filteredTags[highlightIndex].name);
        } else if (canCreateNew) {
          doAddTag(inputValue);
        }
      } else if (canCreateNew) {
        doAddTag(inputValue);
      }
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  const handleInput = (e) => {
    setInputValue(e.target.value);
    setShowDropdown(true);
  };

  const handleFocus = () => {
    setShowDropdown(true);
  };

  return (
    <div className="inline-tag-editor" ref={containerRef}>
      <div className="tag-input-wrap">
        <div className="tag-input-box">
          {(songTags || []).map((t) => {
            const name = typeof t === 'object' ? t.name : t;
            const id = typeof t === 'object' ? t.id : t;
            return (
              <span key={id} className="tag-chip-in-input">
                {name}
                <button
                  className="tag-chip-remove"
                  onClick={(e) => { e.stopPropagation(); onRemoveTag(song.id, id); }}
                >
                  ×
                </button>
              </span>
            );
          })}
          <input
            ref={inputRef}
            type="text"
            className="tag-input-inline"
            placeholder={(songTags || []).length === 0 ? '输入标签...' : ''}
            value={inputValue}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            onFocus={handleFocus}
          />
        </div>
        {showDropdown && (filteredTags.length > 0 || canCreateNew) && (
          <div className="tag-dropdown" ref={dropdownRef}>
            {filteredTags.map((tag, i) => (
              <div
                key={tag.id}
                className={`tag-dropdown-item ${i === highlightIndex ? 'highlighted' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); doAddTag(tag.name); }}
                onMouseEnter={() => setHighlightIndex(i)}
              >
                {tag.name}
              </div>
            ))}
            {canCreateNew && (
              <div
                className={`tag-dropdown-item new-tag ${highlightIndex === filteredTags.length ? 'highlighted' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); doAddTag(inputValue); }}
                onMouseEnter={() => setHighlightIndex(filteredTags.length)}
              >
                新增标签「{inputValue.trim()}」
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
