import { useEffect, useRef } from 'react';

export default function SearchBar({ value, onChange }) {
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleInput = (e) => {
    const val = e.target.value;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => onChange(val), 200);
  };

  return (
    <input
      className="search-input"
      type="text"
      placeholder="🔍 搜索歌曲、歌手、专辑..."
      defaultValue={value}
      onInput={handleInput}
    />
  );
}
