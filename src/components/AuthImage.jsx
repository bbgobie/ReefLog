import { useEffect, useState } from 'react';
import { api, getStoredApiKey } from '../api.js';
import { preparePhotoUpload } from '../utils/imageResize.js';

export function AuthImage({ src, alt = '', className = '', loading = 'lazy', ...rest }) {
  const apiKey = getStoredApiKey();
  const [blobUrl, setBlobUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!apiKey || !src) {
      setBlobUrl('');
      return;
    }

    let cancelled = false;
    let createdUrl = '';
    api
      .fetchPhotoBlob(src)
      .then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [src, apiKey]);

  if (!src || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-900/80 text-xs text-slate-500 ${className}`}
      >
        Image unavailable
      </div>
    );
  }

  if (apiKey && !blobUrl) {
    return <div className={`animate-pulse bg-slate-800/70 ${className}`} />;
  }

  return (
    <img
      src={apiKey ? blobUrl : src}
      alt={alt}
      loading={loading}
      className={className}
      onError={() => setFailed(true)}
      {...rest}
    />
  );
}

export async function buildPhotoFormData(file, { takenAt, title, notes } = {}) {
  const prepared = await preparePhotoUpload(file);
  const fd = new FormData();
  fd.append('original', prepared.original, prepared.original.name || 'photo');
  if (prepared.large) {
    const ext = prepared.large.type === 'image/webp' ? 'webp' : 'jpg';
    fd.append('large', prepared.large, `large.${ext}`);
  }
  if (prepared.thumb) {
    const ext = prepared.thumb.type === 'image/webp' ? 'webp' : 'jpg';
    fd.append('thumb', prepared.thumb, `thumb.${ext}`);
  }
  if (prepared.width) fd.append('width', String(prepared.width));
  if (prepared.height) fd.append('height', String(prepared.height));
  if (takenAt) fd.append('taken_at', takenAt);
  if (title) fd.append('title', title);
  if (notes) fd.append('notes', notes);
  fd.append('source', 'web');
  return fd;
}

export async function openOriginalPhoto(photo) {
  if (!photo) return;
  const apiKey = getStoredApiKey();
  if (!apiKey) {
    window.open(photo.original_url, '_blank', 'noopener,noreferrer');
    return;
  }
  const blob = await api.fetchPhotoBlob(photo.original_url);
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadOriginalPhoto(photo) {
  if (!photo) return;
  const blob = await api.fetchPhotoBlob(`${photo.original_url}?download=1`);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = photo.original_filename || `reeflog-photo-${photo.id}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
