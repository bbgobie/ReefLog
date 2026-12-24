import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { formatFullDateTime, toLocalDateTimeInput } from '../utils/format.js';
import { formatBytes, formatDayOffset } from '../utils/imageResize.js';
import { AuthImage, downloadOriginalPhoto, openOriginalPhoto } from './AuthImage.jsx';

export function PhotoLightbox({
  open,
  photos = [],
  initialPhotoId = null,
  initialCompare = false,
  subjectTitle = 'Progression',
  subjectSubtitle = '',
  onClose,
  onAddPhoto,
  onUpdated,
}) {
  const ordered = useMemo(() => {
    return [...photos].sort((a, b) => {
      const diff = new Date(a.taken_at).getTime() - new Date(b.taken_at).getTime();
      return diff !== 0 ? diff : a.id - b.id;
    });
  }, [photos]);

  const [selectedId, setSelectedId] = useState(null);
  const [compareMode, setCompareMode] = useState(false);
  const [leftId, setLeftId] = useState(null);
  const [rightId, setRightId] = useState(null);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ taken_at: '', title: '', notes: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setEditing(false);
    setCompareMode(Boolean(initialCompare && ordered.length >= 2));
    if (ordered.length === 0) {
      setSelectedId(null);
      return;
    }
    const found = initialPhotoId ? ordered.find((p) => p.id === initialPhotoId) : null;
    const initial = found || ordered[ordered.length - 1];
    setSelectedId(initial.id);
    setLeftId(ordered[0].id);
    setRightId(ordered[ordered.length - 1].id);
  }, [open, initialPhotoId, initialCompare, ordered]);

  const currentIdx = ordered.findIndex((p) => p.id === selectedId);
  const current = currentIdx >= 0 ? ordered[currentIdx] : ordered[ordered.length - 1] || null;
  const firstPhoto = ordered[0] || null;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (!editing && !compareMode && ordered.length > 1) {
        if (e.key === 'ArrowLeft' && currentIdx > 0) {
          setSelectedId(ordered[currentIdx - 1].id);
        } else if (e.key === 'ArrowRight' && currentIdx < ordered.length - 1) {
          setSelectedId(ordered[currentIdx + 1].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, editing, compareMode, ordered, currentIdx, onClose]);

  if (!open) return null;

  const startEdit = () => {
    if (!current) return;
    setEditForm({
      taken_at: toLocalDateTimeInput(current.taken_at),
      title: current.title || '',
      notes: current.notes || '',
    });
    setEditing(true);
    setError('');
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!current) return;
    setSaving(true);
    setError('');
    try {
      await api.updatePhoto(current.id, {
        taken_at: new Date(editForm.taken_at).toISOString(),
        title: editForm.title.trim() || null,
        notes: editForm.notes.trim() || null,
      });
      setEditing(false);
      await onUpdated?.();
    } catch (err) {
      setError(err.message || 'Failed to update photo');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (photo) => {
    if (!photo) return;
    if (!window.confirm('Delete this photo permanently?')) return;
    setError('');
    try {
      await api.deletePhoto(photo.id);
      if (ordered.length <= 1) {
        await onUpdated?.();
        onClose();
        return;
      }
      const nextFallback = ordered[currentIdx > 0 ? currentIdx - 1 : 1];
      setSelectedId(nextFallback?.id || null);
      await onUpdated?.();
    } catch (err) {
      setError(err.message || 'Failed to delete photo');
    }
  };

  const leftPhoto = ordered.find((p) => p.id === leftId) || ordered[0] || null;
  const rightPhoto = ordered.find((p) => p.id === rightId) || ordered[ordered.length - 1] || null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/92 backdrop-blur-md">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/90 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold text-white">{subjectTitle}</h2>
            {subjectSubtitle && (
              <span className="text-xs italic text-slate-400">{subjectSubtitle}</span>
            )}
            {ordered.length > 0 && (
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300">
                {compareMode
                  ? `${ordered.length} photos`
                  : `${currentIdx + 1} / ${ordered.length}`}
              </span>
            )}
            {current && firstPhoto && ordered.length > 1 && !compareMode && (
              <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-300">
                {formatDayOffset(firstPhoto.taken_at, current.taken_at)}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {ordered.length >= 2 && (
            <button
              type="button"
              onClick={() => setCompareMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                compareMode
                  ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              {compareMode ? 'Single View' : 'Compare'}
            </button>
          )}
          {onAddPhoto && (
            <button
              type="button"
              onClick={onAddPhoto}
              className="inline-flex items-center gap-1 rounded-xl bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Log Photo
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-white"
            title="Close (Esc)"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-4 mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-300 sm:mx-6">
          {error}
        </div>
      )}

      {/* Main Viewer Stage */}
      <div className="relative flex flex-1 flex-col overflow-y-auto px-4 py-4 sm:px-6">
        {ordered.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-slate-400">
            <ImageIcon className="h-10 w-10 text-slate-600" />
            <p className="text-sm">No photos logged yet.</p>
            {onAddPhoto && (
              <button
                type="button"
                onClick={onAddPhoto}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
              >
                <Plus className="h-4 w-4" />
                Upload First Photo
              </button>
            )}
          </div>
        ) : compareMode ? (
          <div className="mx-auto grid w-full max-w-6xl flex-1 gap-4 md:grid-cols-2">
            {[
              { label: 'Before', value: leftPhoto?.id, set: setLeftId, photo: leftPhoto },
              { label: 'After', value: rightPhoto?.id, set: setRightId, photo: rightPhoto },
            ].map((pane) => (
              <div
                key={pane.label}
                className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/70 p-3"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {pane.label}
                  </span>
                  <select
                    value={pane.value || ''}
                    onChange={(e) => pane.set(Number(e.target.value))}
                    className="max-w-[260px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white"
                  >
                    {ordered.map((p) => (
                      <option key={p.id} value={p.id}>
                        {formatDayOffset(firstPhoto?.taken_at, p.taken_at)} —{' '}
                        {formatFullDateTime(p.taken_at)}
                        {p.title ? ` (${p.title})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-xl bg-slate-950">
                  {pane.photo && (
                    <AuthImage
                      src={pane.photo.large_url}
                      alt={pane.photo.title || pane.label}
                      className="max-h-[55vh] w-full object-contain"
                    />
                  )}
                </div>
                {pane.photo && (
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-400">
                    <div className="truncate">
                      <span className="font-medium text-slate-200">
                        {formatFullDateTime(pane.photo.taken_at)}
                      </span>
                      {pane.photo.title && (
                        <span className="ml-2 text-cyan-300">• {pane.photo.title}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => openOriginalPhoto(pane.photo)}
                      className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-400 hover:text-cyan-300"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Original
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          current && (
            <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-between gap-4">
              {/* Large Image Stage */}
              <div className="relative flex min-h-[300px] flex-1 items-center justify-center overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-950/90 p-2">
                {currentIdx > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedId(ordered[currentIdx - 1].id)}
                    className="absolute left-3 z-10 rounded-full border border-slate-700/80 bg-slate-900/85 p-2 text-slate-200 shadow-lg hover:border-cyan-500/60 hover:text-white"
                    title="Previous photo (Left arrow)"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                )}

                <AuthImage
                  src={current.large_url}
                  alt={current.title || subjectTitle}
                  loading="eager"
                  className="max-h-[60vh] max-w-full rounded-lg object-contain"
                />

                {currentIdx < ordered.length - 1 && (
                  <button
                    type="button"
                    onClick={() => setSelectedId(ordered[currentIdx + 1].id)}
                    className="absolute right-3 z-10 rounded-full border border-slate-700/80 bg-slate-900/85 p-2 text-slate-200 shadow-lg hover:border-cyan-500/60 hover:text-white"
                    title="Next photo (Right arrow)"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                )}
              </div>

              {/* Metadata & Controls */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                {editing ? (
                  <form onSubmit={handleSaveEdit} className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Photo Date & Time
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={editForm.taken_at}
                        onChange={(e) => setEditForm((f) => ({ ...f, taken_at: e.target.value }))}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Label / Milestone
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Month 3 growth"
                        value={editForm.title}
                        onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Notes
                      </label>
                      <input
                        type="text"
                        placeholder="Lighting, polyp extension, changes..."
                        value={editForm.notes}
                        onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2 sm:col-span-3">
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex items-center gap-1 rounded-xl bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {saving ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                        <span className="inline-flex items-center gap-1 font-semibold text-white">
                          <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                          {formatFullDateTime(current.taken_at)}
                        </span>
                        {current.title && (
                          <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
                            {current.title}
                          </span>
                        )}
                      </div>
                      {current.notes && (
                        <p className="text-xs text-slate-300">{current.notes}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                        <span>
                          Original: {current.original_filename || 'image'} •{' '}
                          {formatBytes(current.original_size)}
                          {current.width && current.height
                            ? ` • ${current.width}×${current.height}px`
                            : ''}
                        </span>
                        {current.livestock_name && (
                          <span className="text-amber-300/90">
                            • {current.livestock_name}
                            {current.livestock_species ? ` (${current.livestock_species})` : ''}
                            {current.livestock_placement ? ` • ${current.livestock_placement}` : ''}
                          </span>
                        )}
                        {current.exif && (
                          <span>
                            •{' '}
                            {[
                              current.exif.model || current.exif.make,
                              current.exif.focal_length,
                              current.exif.f_number,
                              current.exif.exposure,
                              current.exif.iso ? `ISO ${current.exif.iso}` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={startEdit}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-500/50 hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openOriginalPhoto(current)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-500/50 hover:text-white"
                        title="Open full-resolution original image"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Full Original
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadOriginalPhoto(current)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-500/50 hover:text-white"
                        title="Download full-resolution original"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(current)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-400 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                        title="Delete photo"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </div>

      {/* Progression Thumbnail Filmstrip */}
      {ordered.length > 0 && !compareMode && (
        <div className="border-t border-slate-800 bg-slate-950/95 px-4 py-2.5 sm:px-6">
          <div className="mx-auto flex max-w-5xl items-center gap-2.5 overflow-x-auto pb-1">
            {ordered.map((p) => {
              const active = current && p.id === current.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(p.id);
                    setEditing(false);
                  }}
                  className={`group relative shrink-0 overflow-hidden rounded-xl border transition ${
                    active
                      ? 'border-cyan-400 ring-2 ring-cyan-400/30'
                      : 'border-slate-800 opacity-70 hover:opacity-100'
                  }`}
                >
                  <AuthImage
                    src={p.thumb_url}
                    alt={p.title || p.taken_at}
                    className="h-16 w-20 object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/70 to-transparent px-1 py-0.5 text-center text-[10px] font-medium text-slate-200">
                    {ordered.length > 1
                      ? formatDayOffset(firstPhoto?.taken_at, p.taken_at)
                      : new Date(p.taken_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
