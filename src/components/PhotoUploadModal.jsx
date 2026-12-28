import { useEffect, useRef, useState } from 'react';
import { Calendar, Camera, Upload, X } from 'lucide-react';
import { toLocalDateTimeInput } from '../utils/format.js';
import { formatBytes, readExifCaptureDate } from '../utils/imageResize.js';
import { buildPhotoFormData } from './AuthImage.jsx';

export function UploadProgressBar({ progress }) {
  if (!progress) return null;
  const pct = progress.phase === 'preparing' ? 12 : Math.max(0, Math.min(100, progress.percent || 0));
  let label = 'Preparing thumbnail & large preview...';
  if (progress.phase === 'uploading') {
    label =
      progress.total > 0
        ? `Uploading ${formatBytes(progress.loaded)} / ${formatBytes(progress.total)} (${pct}%)`
        : `Uploading (${pct}%)`;
  } else if (progress.phase === 'processing') {
    label =
      progress.total > 0
        ? `Uploaded ${formatBytes(progress.total)} (100%) — saving & embedding metadata...`
        : 'Uploaded (100%) — saving & embedding metadata...';
  }

  return (
    <div className="space-y-1.5 rounded-xl border border-cyan-500/30 bg-cyan-950/25 p-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-cyan-200">{label}</span>
        <span className="font-mono text-[11px] font-semibold text-cyan-300">
          {progress.phase === 'preparing' ? '…' : `${pct}%`}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-150 ${
            progress.phase === 'processing'
              ? 'animate-pulse bg-emerald-400'
              : 'bg-gradient-to-r from-cyan-500 to-blue-500'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function PhotoUploadModal({
  open,
  title = 'Log Progression Photo',
  subtitle = '',
  onUpload,
  onClose,
}) {
  const fileInputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [takenAt, setTakenAt] = useState(toLocalDateTimeInput());
  const [photoTitle, setPhotoTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [exifDateUsed, setExifDateUsed] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setFile(null);
      setTakenAt(toLocalDateTimeInput());
      setPhotoTitle('');
      setNotes('');
      setExifDateUsed(false);
      setError('');
      setUploading(false);
      setUploadProgress(null);
    }
  }, [open]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!open) return null;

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Select a photo to upload.');
      return;
    }
    setUploading(true);
    setUploadProgress({ phase: 'preparing', loaded: 0, total: file.size, percent: 0 });
    setError('');
    try {
      const fd = await buildPhotoFormData(file, {
        takenAt: new Date(takenAt).toISOString(),
        title: photoTitle.trim() || null,
        notes: notes.trim() || null,
      });
      await onUpload(fd, (prog) => setUploadProgress(prog));
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to upload photo');
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const hasDifferentFileDate =
    file &&
    file.lastModified &&
    Math.abs(Date.now() - file.lastModified) > 3600_000;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-lg overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Camera className="h-4 w-4 text-cyan-400" />
              {title}
            </h2>
            {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[calc(92vh-72px)] space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Dropzone / Preview */}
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
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-4 text-center transition ${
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
              <div className="space-y-2">
                <img
                  src={previewUrl}
                  alt="Preview"
                  className="mx-auto max-h-56 rounded-xl object-contain"
                />
                <div className="text-xs text-slate-400">
                  {file.name} ({formatBytes(file.size)}) • Click or drop to replace
                </div>
              </div>
            ) : (
              <div className="py-6">
                <Upload className="mx-auto mb-2 h-8 w-8 text-slate-500" />
                <p className="text-sm font-medium text-slate-200">
                  Drop an image here or click to browse
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Full original is archived; optimized thumbnail & large view are generated automatically.
                </p>
              </div>
            )}
          </div>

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
                  Use file modified date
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
              placeholder="e.g. Day 1 frag, New heads splitting, Month 6"
              value={photoTitle}
              onChange={(e) => setPhotoTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Notes (optional)
            </label>
            <input
              type="text"
              placeholder="Coloration, polyp extension, PAR/flow changes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
            />
          </div>

          <UploadProgressBar progress={uploadProgress} />

          <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              disabled={uploading}
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading || !file}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Processing & Uploading...' : 'Save Photo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
