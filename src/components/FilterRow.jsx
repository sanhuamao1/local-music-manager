import { useState, useRef, useEffect } from 'react';
import SearchBar from './SearchBar.jsx';

export default function FilterRow({
  tags,
  selectedFilters,
  onFilterChange,
  onSearchChange,
}) {
  const [tagSearch, setTagSearch] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const wrapRef = useRef(null);

  const selectedTagNames = new Set(selectedFilters.tags || []);

  const filteredTags = (tags || []).filter((t) =>
    !selectedTagNames.has(t.name) &&
    t.name.toLowerCase().includes(tagSearch.toLowerCase().trim())
  );

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const updateFilter = (key, value) => {
    const current = selectedFilters[key] || [];
    const next = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    onFilterChange({ ...selectedFilters, [key]: next });
  };

  const removeFilter = (key, value) => {
    onFilterChange({
      ...selectedFilters,
      [key]: (selectedFilters[key] || []).filter((v) => v !== value),
    });
  };

  const selectTag = (tagName) => {
    updateFilter('tags', tagName);
    setTagSearch('');
    setShowDropdown(false);
  };

  const allChips = [
    ...(selectedFilters.artists || []).map((v) => ({ type: 'artists', label: v, value: v })),
    ...(selectedFilters.albums || []).map((v) => ({ type: 'albums', label: v, value: v })),
    ...(selectedFilters.tags || []).map((v) => ({ type: 'tags', label: v, value: v })),
  ];

  return (
    <div className="filter-row">
      <SearchBar value={selectedFilters.query || ''} onChange={onSearchChange} />

      <div className="tag-filter-wrap" ref={wrapRef}>
        <input
          type="text"
          className="tag-filter-input"
          placeholder="搜索标签..."
          value={tagSearch}
          onChange={(e) => {
            setTagSearch(e.target.value);
            setShowDropdown(true);
          }}
          onFocus={() => setShowDropdown(true)}
        />
        {showDropdown && (
          <div className="tag-filter-dropdown">
            {tagSearch.trim() ? (
              filteredTags.length > 0 ? (
                filteredTags.map((t) => (
                  <div
                    key={t.id}
                    className="tag-filter-item"
                    onMouseDown={(e) => { e.preventDefault(); selectTag(t.name); }}
                  >
                    {t.name}
                  </div>
                ))
              ) : (
                <div className="tag-filter-empty">无匹配标签</div>
              )
            ) : (
              (tags || []).map((t) => (
                <div
                  key={t.id}
                  className={`tag-filter-item ${selectedTagNames.has(t.name) ? 'selected' : ''}`}
                  onMouseDown={(e) => { e.preventDefault(); selectTag(t.name); }}
                >
                  {t.name}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {allChips.length > 0 && (
        <div className="filter-chips">
          {allChips.map((chip, i) => (
            <span key={i} className="filter-chip">
              {chip.label}
              <span
                className="chip-remove"
                onClick={() => removeFilter(chip.type, chip.value)}
              >
                ×
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
