import { useState, useEffect } from 'react';

export default function CoverArt({ songId, size = 32, getCoverUrl }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (getCoverUrl && songId) {
      getCoverUrl(songId).then((result) => {
        if (!cancelled) {
          if (result) {
            setUrl(result);
            setError(false);
          } else {
            setUrl(null);
            setError(true);
          }
        }
      }).catch(() => {
        if (!cancelled) setError(true);
      });
    }
    return () => { cancelled = true; };
  }, [songId, getCoverUrl]);

  if (url) {
    return (
      <div className="cover-art" style={{ width: size, height: size }}>
        <img
          src={url}
          alt="cover"
          onError={() => setError(true)}
        />
      </div>
    );
  }

  return (
    <div className="cover-art" style={{ width: size, height: size }}>
      <div className="placeholder">🎵</div>
    </div>
  );
}
