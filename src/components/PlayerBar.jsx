import { useState, useEffect, useCallback, useRef } from 'react';
import CoverArt from './CoverArt.jsx';

function formatTime(secs) {
  if (!secs || !isFinite(secs)) return '0:00';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function PlayerBar({
  currentSong,
  isPlaying,
  onTogglePlay,
  onSkip,
  onLocate,
  getCoverUrl,
  audioRef,
  setIsPlaying,
  setCurrentSong,
}) {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const seekValueRef = useRef(0);

  // ---------- 修复：只接受有效正数时长 ----------
  const updateDuration = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const d = audio.duration;
    if (isFinite(d) && d > 0) {
      setDuration(d);
    }
  }, [audioRef]);

  // ---------- 绑定事件 ----------
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      if (!isSeeking) {
        setCurrentTime(audio.currentTime);
      }
    };

    // 修复：不再重置 duration
    const onEnded = () => {
      setIsPlaying(false);
      setCurrentSong(null);
      setCurrentTime(0);
      // duration 保留原值，等待切歌时重置
    };

    audio.addEventListener('loadedmetadata', updateDuration);
    audio.addEventListener('durationchange', updateDuration);
    audio.addEventListener('canplay', updateDuration);
    audio.addEventListener('loadeddata', updateDuration);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);

    if (audio.readyState >= 1) {
      updateDuration();
    }

    return () => {
      audio.removeEventListener('loadedmetadata', updateDuration);
      audio.removeEventListener('durationchange', updateDuration);
      audio.removeEventListener('canplay', updateDuration);
      audio.removeEventListener('loadeddata', updateDuration);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
    };
  }, [audioRef, setIsPlaying, setCurrentSong, updateDuration, isSeeking]);

  // ---------- 切歌重置，并主动尝试获取时长 ----------
  useEffect(() => {
    setCurrentTime(0);
    setDuration(0); // 重置为 0，等待新歌元数据加载后更新
    const timer = setTimeout(() => {
      updateDuration();
    }, 100);
    return () => clearTimeout(timer);
  }, [currentSong?.id, updateDuration]);

  // ---------- 拖动逻辑（不变） ----------
  const handleSeekChange = useCallback((e) => {
    const val = parseFloat(e.target.value);
    setCurrentTime(val);
    seekValueRef.current = val;
  }, []);

  const handleSeekStart = useCallback(() => {
    setIsSeeking(true);
  }, []);

  const handleSeekEnd = useCallback((e) => {
    setIsSeeking(false);
    let val = parseFloat(e.target.value);
    if (duration > 0) {
      val = Math.min(val, duration);
    } else {
      val = 0;
    }
    if (isFinite(val) && val >= 0) {
      audioRef.current.currentTime = val;
      setCurrentTime(val);
    }
  }, [audioRef, duration]);

  // ---------- 渲染 ----------
  if (!currentSong) {
    return (
      <div className="player-bar">
        <span className="no-song">🎵 未在播放 — 双击歌曲开始播放</span>
      </div>
    );
  }

  const maxVal = duration > 0 ? duration : 1;
  const currentVal = duration > 0 ? Math.min(currentTime, duration) : 0;
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div className="player-bar">
      <div className="player-cover">
        <CoverArt songId={currentSong.id} size={56} getCoverUrl={getCoverUrl} />
      </div>
      <div className="player-info" onClick={() => onLocate(currentSong.file_path)}>
        <div className="song-title">{currentSong.title || currentSong.file_name}</div>
        <div className="song-artist">{currentSong.artist || '未知歌手'}</div>
      </div>
      <div className="player-progress">
        <span className="time-label">{formatTime(currentVal)}</span>
        <div className="progress-wrap">
          <input
            type="range"
            className="progress-slider"
            min="0"
            max={maxVal}
            step="0.1"
            value={currentVal}
            onMouseDown={handleSeekStart}
            onMouseUp={handleSeekEnd}
            onTouchStart={handleSeekStart}
            onTouchEnd={handleSeekEnd}
            onChange={handleSeekChange}
            style={{
              background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${progress}%, rgba(255,255,255,0.1) ${progress}%, rgba(255,255,255,0.1) 100%)`,
            }}
          />
        </div>
        <span className="time-label">{formatTime(duration)}</span>
      </div>
      <div className="player-controls">
        <button
          className="skip-btn"
          onClick={() => onSkip('prev')}
          title="上一首"
        >
          ⏮
        </button>
        <button onClick={onTogglePlay} className="skip-btn">
          {isPlaying ? '⏸' : '▶'}
        </button>
        <button
          className="skip-btn"
          onClick={() => onSkip('next')}
          title="下一首"
        >
          ⏭
        </button>
      </div>
    </div>
  );
}