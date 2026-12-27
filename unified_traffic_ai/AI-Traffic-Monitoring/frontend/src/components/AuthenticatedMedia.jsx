import { useEffect, useState } from 'react';
import api from '../services/api';

const isVideoPath = (path = '') => /\.(mp4|webm|mov|avi|mkv)$/i.test(path);

/**
 * Fetches protected `/violations/...` media assets with the session Bearer token
 * and renders them via an object URL so <img> and <video> tags load cleanly.
 */
export default function AuthenticatedMedia({ path, alt = 'Evidence media', className = '', style, controls = true }) {
  const [objectUrl, setObjectUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!path) {
      setObjectUrl('');
      setFailed(false);
      return undefined;
    }
    let active = true;
    let url = '';
    setFailed(false);
    const normalized = path.replace(/^\/+/, '');
    const route = normalized.startsWith('violations/') ? `/${normalized}` : `/violations/${normalized}`;
    const rootBase = api.defaults.baseURL.replace(/\/api$/, '');

    api.get(route, { baseURL: rootBase, responseType: 'blob' })
      .then((response) => {
        if (!active) return;
        url = URL.createObjectURL(response.data);
        setObjectUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);

  if (!path || failed) return null;
  if (!objectUrl) return <div className={className} style={{ ...style, opacity: 0.45, fontSize: '11px', padding: '8px' }}>Loading media…</div>;
  if (isVideoPath(path)) {
    return <video controls={controls} src={objectUrl} className={className} style={style} />;
  }
  return <img src={objectUrl} alt={alt} className={className} style={style} />;
}
