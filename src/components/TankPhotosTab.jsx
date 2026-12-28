import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Camera, Columns2, LayoutGrid, ListOrdered, Trash2, Upload, X } from 'lucide-react';
import { api } from '../api.js';
import { formatFullDateTime, toLocalDateTimeInput } from '../utils/format.js';
import { formatBytes, formatDayOffset, readExifCaptureDate } from '../utils/imageResize.js';
import { AuthImage, buildPhotoFormData } from './AuthImage.jsx';
import { PhotoLightbox } from './PhotoLightbox.jsx';
import { UploadProgressBar } from './PhotoUploadModal.jsx';

export function TankPhotosTab({ tankName = 'My Reef Tank', refreshToken, onDataChanged }) {
  const fileInputRef = useRef(null);
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'timeline'
  const [dragOver, setDragOver] = useState(false);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [takenAt, setTakenAt] = useState(toLocalDateTimeInput());
  const [exifDateUsed, setExifDateUsed] = useState(false);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerInitialId, setViewerInitialId] = useState(null);
  const [viewerCompare, setViewerCompare] = useState(false);

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getTankPhotos('asc');
      setPhotos(data.photos || []);
    } catch (err) {
      setError(err.message || 'Failed to load tank photos');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshToken]);

  const firstPhoto = photos[0] || null;
  const displayedPhotos = useMemo(() => {
    if (viewMode === 'timeline') return photos;
    return [...photos].reverse();
  }, [photos, viewMode]);

  const pickFile = async (selected) => {
    if (!selected) return;
    if (selected.type && !selected.type.startsWith('image/')) {
      setError('Please select an image file.');
      return;
    }
    setError('');
    setExifDateUsed(false);
    setFile(selected);
    const exifIso = await readExifCaptureDate(selected);
    if (exifIso) {
      setTakenAt(toLocalDateTimeInput(exifIso));
      setExifDateUsed(true);
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Select a full tank shot image to upload.');
      return;
    }
    const fileSize = file.size;
    setUploading(true);
    setUploadProgress({ phase: 'preparing', loaded: 0, total: fileSize, percent: 0 });
    setSuccessMsg('');
    setError('');
    try {
      const fd = await buildPhotoFormData(file, {
        takenAt: new Date(takenAt).toISOString(),
        title: title.trim() || null,
        notes: notes.trim() || null,
      });
      await api.uploadTankPhoto(fd, (prog) => setUploadProgress(prog));
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setTakenAt(toLocalDateTimeInput());
      setExifDateUsed(false);
      setTitle('');
      setNotes('');
      await load();
      onDataChanged();
      setSuccessMsg(`Full tank shot saved (${formatBytes(fileSize)} original archived).`);
    } catch (err) {
      setError(err.message || 'Failed to upload full tank shot');
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const handleDelete = async (e, photoId) => {
    e.stopPropagation();
    if (!window.confirm('Delete this full tank shot permanently?')) return;
    try {
      await api.deletePhoto(photoId);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message || 'Failed to delete photo');
    }
  };

  const openViewer = (photoId = null, compare = false) => {
    setViewerInitialId(photoId);
    setViewerCompare(compare);
    setViewerOpen(true);
  };

  const hasDifferentFileDate =
    file &&
    file.lastModified &&
    Math.abs(Date.now() - file.lastModified) > 3600_000;

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300">
          <span>{successMsg}</span>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            className="text-emerald-300/80 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Upload Full Tank Shot */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-white">
          <Camera className="h-4 w-4 text-cyan-400" />
          Log Full Tank Shot (FTS)
        </h2>
        <p className="mb-4 text-xs text-slate-400">
          Archive full-resolution tank photos with dates to track coral fill-in, aquascape changes, and long-term reef progression.
        </p>

        <form onSubmit={handleUpload} className="grid gap-4 lg:grid-cols-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              pickFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex min-h-[150px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-4 text-center transition ${
              dragOver
                ? 'border-cyan-400 bg-cyan-500/10'
                : 'border-slate-700 bg-slate-950/60 hover:border-slate-600'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
            {file && previewUrl ? (
              <div className="relative w-full">
                <img
                  src={previewUrl}
                  alt="FTS Preview"
                  className="mx-auto max-h-40 rounded-xl object-contain"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="absolute right-1 top-1 rounded-full bg-slate-950/80 p-1 text-slate-300 hover:text-white"
                  title="Clear selection"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <div className="mt-1.5 text-[11px] text-slate-400">
                  {file.name} ({formatBytes(file.size)})
                </div>
              </div>
            ) : (
              <div>
                <Upload className="mx-auto mb-2 h-7 w-7 text-slate-500" />
                <p className="text-xs font-medium text-slate-200">
                  Drop Full Tank Shot or click to select
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Stores untouched original + fast thumbnail & large view
                </p>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-2">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                  Photo Date & Time
                  {exifDateUsed && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      EXIF date
                    </span>
                  )}
                </label>
                {hasDifferentFileDate && !exifDateUsed && (
                  <button
                    type="button"
                    onClick={() => setTakenAt(toLocalDateTimeInput(file.lastModified))}
                    className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300"
                  >
                    Use file date
                  </button>
                )}
              </div>
              <input
                type="datetime-local"
                required
                value={takenAt}
                onChange={(e) => setTakenAt(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Label / Milestone (optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Month 6 FTS, Post-rescape, Under daylights"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Notes (optional)
              </label>
              <input
                type="text"
                placeholder="Lighting settings, new coral additions, maintenance notes..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
              />
            </div>

            {uploadProgress && (
              <div className="sm:col-span-2">
                <UploadProgressBar progress={uploadProgress} />
              </div>
            )}

            <div className="flex items-end justify-end sm:col-span-2">
              <button
                type="submit"
                disabled={uploading || !file}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-5 py-2 text-sm font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
              >
                <Upload className="h-4 w-4" />
                {uploading ? 'Uploading...' : 'Save Tank Shot'}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Gallery / Progression Timeline */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Tank Progression ({photos.length})
            </h2>
            {photos.length >= 2 && (
              <p className="text-xs text-slate-400">
                Spanning {formatDayOffset(firstPhoto?.taken_at, photos[photos.length - 1]?.taken_at)} from{' '}
                {formatFullDateTime(firstPhoto?.taken_at)}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {photos.length >= 2 && (
              <button
                type="button"
                onClick={() => openViewer(photos[photos.length - 1].id, true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
              >
                <Columns2 className="h-3.5 w-3.5" />
                Compare Before & After
              </button>
            )}

            <div className="flex items-center rounded-xl border border-slate-800 bg-slate-950 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                  viewMode === 'grid' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Grid
              </button>
              <button
                type="button"
                onClick={() => setViewMode('timeline')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                  viewMode === 'timeline' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <ListOrdered className="h-3.5 w-3.5" />
                Timeline
              </button>
            </div>
          </div>
        </div>

        {loading && photos.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">Loading tank photos...</div>
        ) : photos.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            No full tank shots logged yet. Upload your first tank photo above to start tracking progression.
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {displayedPhotos.map((photo) => (
              <div
                key={photo.id}
                onClick={() => openViewer(photo.id, false)}
                className="group cursor-pointer overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60 transition hover:border-cyan-500/50"
              >
                <div className="relative overflow-hidden bg-slate-950">
                  <AuthImage
                    src={photo.thumb_url}
                    alt={photo.title || 'Full Tank Shot'}
                    className="h-52 w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  {photos.length > 1 && (
                    <span className="absolute left-2.5 top-2.5 rounded-full border border-slate-700/80 bg-slate-950/85 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300 backdrop-blur">
                      {formatDayOffset(firstPhoto?.taken_at, photo.taken_at)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => handleDelete(e, photo.id)}
                    className="absolute right-2.5 top-2.5 rounded-lg bg-slate-950/80 p-1.5 text-slate-400 opacity-0 transition hover:bg-rose-500/20 hover:text-rose-300 group-hover:opacity-100"
                    title="Delete tank shot"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      {formatFullDateTime(photo.taken_at)}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {formatBytes(photo.original_size)}
                    </span>
                  </div>
                  {photo.title && (
                    <div className="mt-1 text-xs font-medium text-cyan-300">{photo.title}</div>
                  )}
                  {photo.notes && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-400">{photo.notes}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="relative space-y-4 border-l border-slate-800 pl-5">
            {displayedPhotos.map((photo) => (
              <div
                key={photo.id}
                onClick={() => openViewer(photo.id, false)}
                className="group relative flex cursor-pointer flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950/60 p-3 transition hover:border-cyan-500/50 sm:flex-row"
              >
                <span className="absolute -left-[26px] top-6 h-3 w-3 rounded-full border-2 border-slate-950 bg-cyan-400" />
                <AuthImage
                  src={photo.thumb_url}
                  alt={photo.title || 'Full Tank Shot'}
                  className="h-36 w-full shrink-0 rounded-xl object-cover sm:w-56"
                />
                <div className="flex flex-1 flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {photos.length > 1 && (
                          <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                            {formatDayOffset(firstPhoto?.taken_at, photo.taken_at)}
                          </span>
                        )}
                        <span className="text-sm font-semibold text-white">
                          {formatFullDateTime(photo.taken_at)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDelete(e, photo.id)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Delete tank shot"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {photo.title && (
                      <div className="mt-1 text-xs font-medium text-cyan-300">{photo.title}</div>
                    )}
                    {photo.notes && <p className="mt-1.5 text-xs text-slate-300">{photo.notes}</p>}
                  </div>
                  <div className="mt-2 text-[11px] text-slate-500">
                    Click to view large image, compare dates, or open full original ({formatBytes(photo.original_size)})
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <PhotoLightbox
        open={viewerOpen}
        photos={photos}
        initialPhotoId={viewerInitialId}
        initialCompare={viewerCompare}
        subjectTitle={`${tankName} — Full Tank Shots`}
        subjectSubtitle="Tank Progression"
        onClose={() => setViewerOpen(false)}
        onUpdated={async () => {
          await load();
          onDataChanged();
        }}
      />
    </div>
  );
}
