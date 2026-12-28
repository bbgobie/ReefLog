import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  Fish,
  Images,
  MessageSquarePlus,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { formatFullDateTime, formatShortDateTime, toLocalDateTimeInput } from '../utils/format.js';
import { formatBytes } from '../utils/imageResize.js';
import { AuthImage, buildPhotoFormData } from './AuthImage.jsx';
import { PhotoLightbox } from './PhotoLightbox.jsx';
import { PhotoUploadModal, UploadProgressBar } from './PhotoUploadModal.jsx';

const CATEGORIES = [
  { value: 'coral', label: 'Coral' },
  { value: 'fish', label: 'Fish' },
  { value: 'invert', label: 'Invertebrate' },
  { value: 'anemone', label: 'Anemone' },
  { value: 'macroalgae', label: 'Macroalgae' },
  { value: 'other', label: 'Other' },
];

const STATUSES = [
  { value: 'active', label: 'Active', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  { value: 'quarantine', label: 'Quarantine', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  { value: 'rehomed', label: 'Rehomed', cls: 'bg-slate-700/40 text-slate-300 border-slate-600/40' },
  { value: 'passed', label: 'Passed', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
];

export function LivestockTab({ refreshToken, onDataChanged }) {
  const initialFileRef = useRef(null);
  const [items, setItems] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingLivestockId, setPendingLivestockId] = useState(null);
  const [initialUploadProgress, setInitialUploadProgress] = useState(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [error, setError] = useState('');
  const [initialFile, setInitialFile] = useState(null);
  const [initialPreviewUrl, setInitialPreviewUrl] = useState('');
  const [form, setForm] = useState({
    name: '',
    species: '',
    category: 'coral',
    quantity: 1,
    acquired_at: toLocalDateTimeInput(),
    source_vendor: '',
    placement: '',
    status: 'active',
    notes: '',
  });

  // Photo progression viewer & upload modal state
  const [uploadTarget, setUploadTarget] = useState(null);
  const [viewerItem, setViewerItem] = useState(null);
  const [viewerPhotos, setViewerPhotos] = useState([]);
  const [viewerInitialPhotoId, setViewerInitialPhotoId] = useState(null);

  // Edit livestock modal state
  const [editingItem, setEditingItem] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editSaving, setEditSaving] = useState(false);

  // Dated notes modal state
  const [notesTarget, setNotesTarget] = useState(null);
  const [notesList, setNotesList] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [newNoteForm, setNewNoteForm] = useState({ noted_at: toLocalDateTimeInput(), note: '' });
  const [noteSaving, setNoteSaving] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editingNoteForm, setEditingNoteForm] = useState({ noted_at: '', note: '' });

  useEffect(() => {
    if (!initialFile) {
      setInitialPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(initialFile);
    setInitialPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [initialFile]);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getLivestock({
        category: categoryFilter || undefined,
        status: statusFilter || undefined,
      });
      setItems(data.livestock || []);
    } catch (err) {
      setError(err.message || 'Failed to load livestock');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [categoryFilter, statusFilter, refreshToken]);

  const loadViewerPhotos = async (livestockItem, focusPhotoId = null) => {
    try {
      const data = await api.getLivestockPhotos(livestockItem.id, 'asc');
      setViewerItem(data.livestock || livestockItem);
      setViewerPhotos(data.photos || []);
      setViewerInitialPhotoId(focusPhotoId);
    } catch (err) {
      setError(err.message || 'Failed to load livestock photos');
    }
  };

  const openNotesModal = async (item) => {
    setNotesTarget(item);
    setNewNoteForm({ noted_at: toLocalDateTimeInput(), note: '' });
    setEditingNoteId(null);
    setNotesLoading(true);
    try {
      const data = await api.getLivestockNotes(item.id, 'desc');
      setNotesList(data.notes || []);
    } catch (err) {
      setError(err.message || 'Failed to load livestock notes');
    } finally {
      setNotesLoading(false);
    }
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setEditForm({
      name: item.name || '',
      species: item.species || '',
      category: item.category || 'coral',
      quantity: item.quantity || 1,
      acquired_at: toLocalDateTimeInput(item.acquired_at),
      source_vendor: item.source_vendor || '',
      placement: item.placement || '',
      status: item.status || 'active',
      notes: item.notes || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingItem || !editForm?.name.trim()) return;
    setEditSaving(true);
    setError('');
    try {
      await api.updateLivestock(editingItem.id, {
        name: editForm.name.trim(),
        species: editForm.species.trim() || null,
        category: editForm.category,
        quantity: Math.max(1, Number(editForm.quantity || 1)),
        acquired_at: new Date(editForm.acquired_at).toISOString(),
        source_vendor: editForm.source_vendor.trim() || null,
        placement: editForm.placement.trim() || null,
        status: editForm.status,
        notes: editForm.notes.trim() || null,
      });
      setSuccessMsg(`Updated ${editForm.name.trim()}.`);
      setEditingItem(null);
      setEditForm(null);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message || 'Failed to update livestock');
    } finally {
      setEditSaving(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!notesTarget || !newNoteForm.note.trim()) return;
    setNoteSaving(true);
    setError('');
    try {
      await api.addLivestockNote(notesTarget.id, {
        noted_at: new Date(newNoteForm.noted_at).toISOString(),
        note: newNoteForm.note.trim(),
      });
      setNewNoteForm({ noted_at: toLocalDateTimeInput(), note: '' });
      const data = await api.getLivestockNotes(notesTarget.id, 'desc');
      setNotesList(data.notes || []);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message || 'Failed to add note');
    } finally {
      setNoteSaving(false);
    }
  };

  const handleSaveNoteEdit = async (noteId) => {
    if (!editingNoteForm.note.trim()) return;
    try {
      await api.updateLivestockNote(noteId, {
        noted_at: new Date(editingNoteForm.noted_at).toISOString(),
        note: editingNoteForm.note.trim(),
      });
      setEditingNoteId(null);
      const data = await api.getLivestockNotes(notesTarget.id, 'desc');
      setNotesList(data.notes || []);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message || 'Failed to update note');
    }
  };

  const handleDeleteNote = async (noteId) => {
    if (!window.confirm('Delete this dated note?')) return;
    try {
      await api.deleteLivestockNote(noteId);
      const data = await api.getLivestockNotes(notesTarget.id, 'desc');
      setNotesList(data.notes || []);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message || 'Failed to delete note');
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const targetName = form.name.trim();
    const attachedSize = initialFile?.size || 0;
    setSaving(true);
    setError('');
    setSuccessMsg('');
    if (initialFile) {
      setInitialUploadProgress({ phase: 'preparing', loaded: 0, total: attachedSize, percent: 0 });
    }
    try {
      const acquiredIso = new Date(form.acquired_at).toISOString();
      const payload = {
        name: targetName,
        species: form.species.trim() || null,
        category: form.category,
        quantity: Number(form.quantity || 1),
        acquired_at: acquiredIso,
        source_vendor: form.source_vendor.trim() || null,
        placement: form.placement.trim() || null,
        status: form.status,
        notes: form.notes.trim() || null,
      };

      let targetId = pendingLivestockId;
      if (targetId) {
        const updated = await api.updateLivestock(targetId, payload);
        targetId = updated?.item?.id || targetId;
      } else {
        const created = await api.createLivestock(payload);
        targetId = created?.item?.id || null;
        if (targetId) setPendingLivestockId(targetId);
      }

      if (initialFile && targetId) {
        try {
          const fd = await buildPhotoFormData(initialFile, {
            takenAt: acquiredIso,
            title: 'Added to tank',
          });
          await api.uploadLivestockPhoto(targetId, fd, (prog) => setInitialUploadProgress(prog));
        } catch (photoErr) {
          try {
            await api.deleteLivestock(targetId);
            setPendingLivestockId(null);
          } catch {
            // Keep pendingLivestockId so retrying reuses this record instead of duplicating it
          }
          await load();
          throw photoErr;
        }
      }

      setPendingLivestockId(null);
      setForm({
        name: '',
        species: '',
        category: 'coral',
        quantity: 1,
        acquired_at: toLocalDateTimeInput(),
        source_vendor: '',
        placement: '',
        status: 'active',
        notes: '',
      });
      setInitialFile(null);
      if (initialFileRef.current) initialFileRef.current.value = '';
      await load();
      onDataChanged();
      setSuccessMsg(
        attachedSize > 0
          ? `Added ${targetName} and uploaded photo (${formatBytes(attachedSize)}).`
          : `Added ${targetName}.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
      setInitialUploadProgress(null);
    }
  };

  const handleStatusChange = async (id, nextStatus) => {
    try {
      await api.updateLivestock(id, { status: nextStatus });
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Remove this livestock entry and all of its photos and notes?')) return;
    try {
      await api.deleteLivestock(id);
      if (viewerItem?.id === id) {
        setViewerItem(null);
        setViewerPhotos([]);
      }
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUploadLivestockPhoto = async (fd, onProgress) => {
    if (!uploadTarget) return;
    const targetName = uploadTarget.name;
    const res = await api.uploadLivestockPhoto(uploadTarget.id, fd, onProgress);
    await load();
    if (viewerItem && viewerItem.id === uploadTarget.id) {
      await loadViewerPhotos(uploadTarget, res?.photo?.id || null);
    }
    onDataChanged();
    setSuccessMsg(
      res?.photo?.original_size
        ? `Photo uploaded for ${targetName} (${formatBytes(res.photo.original_size)} original archived).`
        : `Photo uploaded for ${targetName}.`
    );
  };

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

      {/* Add Livestock */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-white">
          <Fish className="h-4 w-4 text-amber-400" />
          Add Livestock
        </h2>
        <p className="mb-4 text-xs text-slate-400">
          Log corals, fish, and invertebrates — upload dated photos and notes to track growth, placement, and coloration over time.
        </p>

        <form onSubmit={handleAdd} className="grid gap-3 sm:grid-cols-4">
          <input
            type="text"
            required
            placeholder="Name (e.g. Green Hammer Coral)"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 sm:col-span-2"
          />
          <input
            type="text"
            placeholder="Species / Morph (optional)"
            value={form.species}
            onChange={(e) => setForm((f) => ({ ...f, species: e.target.value }))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
          />
          <div className="flex gap-2">
            <select
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={form.quantity}
              onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
              title="Quantity"
              className="w-20 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
            />
          </div>

          <input
            type="datetime-local"
            value={form.acquired_at}
            onChange={(e) => setForm((f) => ({ ...f, acquired_at: e.target.value }))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <input
            type="text"
            placeholder="Placement (e.g. Mid rockwork)"
            value={form.placement}
            onChange={(e) => setForm((f) => ({ ...f, placement: e.target.value }))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
          />
          <input
            type="text"
            placeholder="Vendor / Source (optional)"
            value={form.source_vendor}
            onChange={(e) => setForm((f) => ({ ...f, source_vendor: e.target.value }))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
          />
          <div className="flex gap-2">
            <select
              value={form.status}
              onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {saving ? 'Saving...' : 'Add'}
            </button>
          </div>
          <input
            type="text"
            placeholder="Description / Notes (acclimation, lighting/flow needs, coral behavior...)"
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 sm:col-span-3"
          />
          <div className="flex items-center gap-2 sm:col-span-1">
            <input
              ref={initialFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setInitialFile(e.target.files?.[0] || null)}
            />
            {initialFile && initialPreviewUrl ? (
              <div className="flex w-full items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5">
                <img
                  src={initialPreviewUrl}
                  alt="Initial preview"
                  className="h-7 w-7 rounded object-cover"
                />
                <span className="min-w-0 flex-1 truncate text-xs text-slate-300">
                  {initialFile.name} ({formatBytes(initialFile.size)})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setInitialFile(null);
                    if (initialFileRef.current) initialFileRef.current.value = '';
                  }}
                  className="text-slate-400 hover:text-white"
                  title="Remove photo"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => initialFileRef.current?.click()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-3 py-2 text-xs text-slate-300 hover:border-amber-500/50 hover:text-white"
              >
                <Upload className="h-3.5 w-3.5 text-amber-400" />
                Attach Initial Photo
              </button>
            )}
          </div>
          {initialUploadProgress && (
            <div className="sm:col-span-4">
              <UploadProgressBar progress={initialUploadProgress} />
            </div>
          )}
        </form>
      </section>

      {/* Inventory List */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-white">
            Tank Inventory ({items.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            >
              <option value="">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            >
              <option value="">All Statuses</option>
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">Loading livestock...</div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            No livestock matching the current filter.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const stMeta = STATUSES.find((s) => s.value === item.status) || STATUSES[0];
              const latestPhoto = item.latest_photo;
              const photoCount = item.photo_count || 0;
              const noteCount = item.note_count || 0;
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-800 bg-slate-950/60"
                >
                  <div>
                    {/* Thumbnail Preview */}
                    {latestPhoto ? (
                      <button
                        type="button"
                        onClick={() => loadViewerPhotos(item, latestPhoto.id)}
                        className="group relative block w-full overflow-hidden border-b border-slate-800/80 bg-slate-950 text-left"
                        title="Open progression viewer"
                      >
                        <AuthImage
                          src={latestPhoto.thumb_url}
                          alt={item.name}
                          className="h-44 w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-slate-950/95 via-slate-950/65 to-transparent px-3 py-2 text-[11px] text-slate-200">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <Images className="h-3.5 w-3.5 text-cyan-400" />
                            {photoCount} {photoCount === 1 ? 'photo' : 'photos'}
                          </span>
                          <span className="text-slate-300">
                            {formatShortDateTime(latestPhoto.taken_at)}
                          </span>
                        </div>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setUploadTarget(item)}
                        className="flex h-24 w-full flex-col items-center justify-center gap-1 border-b border-slate-800/80 bg-slate-950/70 text-xs text-slate-500 transition hover:bg-slate-900/70 hover:text-cyan-300"
                      >
                        <Camera className="h-5 w-5" />
                        <span>Add first progression photo</span>
                      </button>
                    )}

                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-white">
                            {item.quantity > 1 ? `${item.quantity}× ` : ''}
                            {item.name}
                          </h3>
                          {item.species && (
                            <div className="text-xs italic text-slate-400">{item.species}</div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] uppercase tracking-wider text-slate-300">
                            {item.category}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                            title="Edit livestock details"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 space-y-1 text-xs text-slate-400">
                        <div>Added: {formatFullDateTime(item.acquired_at)}</div>
                        {item.placement && <div>Placement: {item.placement}</div>}
                        {item.source_vendor && <div>Source: {item.source_vendor}</div>}
                        {item.notes && <div className="pt-1 text-slate-300">{item.notes}</div>}
                        {item.latest_note && (
                          <div className="mt-2 rounded-lg border border-slate-800/80 bg-slate-900/60 px-2.5 py-1.5 text-[11px] text-slate-300">
                            <span className="font-medium text-cyan-300">
                              Note ({formatShortDateTime(item.latest_note.noted_at)}):
                            </span>{' '}
                            {item.latest_note.note}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 px-4 py-3">
                    <select
                      value={item.status}
                      onChange={(e) => handleStatusChange(item.id, e.target.value)}
                      className={`rounded-lg border px-2 py-1 text-xs font-medium ${stMeta.cls}`}
                    >
                      {STATUSES.map((s) => (
                        <option key={s.value} value={s.value} className="bg-slate-900 text-white">
                          {s.label}
                        </option>
                      ))}
                    </select>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openNotesModal(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300"
                        title="Add or view dated notes over time"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        Notes{noteCount > 0 ? ` (${noteCount})` : ''}
                      </button>
                      {photoCount > 0 && (
                        <button
                          type="button"
                          onClick={() => loadViewerPhotos(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300"
                          title="View progression timeline"
                        >
                          <Images className="h-3.5 w-3.5" />
                          Photos
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setUploadTarget(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-amber-300 hover:border-amber-500/50 hover:text-amber-200"
                        title="Log new dated photo"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        + Photo
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Delete livestock"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit Livestock Modal */}
      {editingItem && editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-xl overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Pencil className="h-4 w-4 text-amber-400" />
                Edit Livestock — {editingItem.name}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setEditForm(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="max-h-[calc(92vh-72px)] space-y-3 overflow-y-auto p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-300">Name</label>
                  <input
                    type="text"
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Species / Morph
                  </label>
                  <input
                    type="text"
                    value={editForm.species}
                    onChange={(e) => setEditForm((f) => ({ ...f, species: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <label className="mb-1 block text-xs font-medium text-slate-300">Category</label>
                    <select
                      value={editForm.category}
                      onChange={(e) => setEditForm((f) => ({ ...f, category: e.target.value }))}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="w-20">
                    <label className="mb-1 block text-xs font-medium text-slate-300">Qty</label>
                    <input
                      type="number"
                      min={1}
                      value={editForm.quantity}
                      onChange={(e) => setEditForm((f) => ({ ...f, quantity: e.target.value }))}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Added Date</label>
                  <input
                    type="datetime-local"
                    required
                    value={editForm.acquired_at}
                    onChange={(e) => setEditForm((f) => ({ ...f, acquired_at: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Status</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    {STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Placement</label>
                  <input
                    type="text"
                    value={editForm.placement}
                    onChange={(e) => setEditForm((f) => ({ ...f, placement: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Vendor / Source
                  </label>
                  <input
                    type="text"
                    value={editForm.source_vendor}
                    onChange={(e) => setEditForm((f) => ({ ...f, source_vendor: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Description / General Notes
                  </label>
                  <textarea
                    rows={3}
                    value={editForm.notes}
                    onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                    placeholder="Acclimation, lighting/flow needs, coral behavior..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setEditForm(null);
                  }}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Livestock Notes Over Time Modal */}
      {notesTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                  <MessageSquarePlus className="h-4 w-4 text-cyan-400" />
                  Notes Over Time — {notesTarget.name}
                </h2>
                {notesTarget.species && (
                  <p className="text-xs italic text-slate-400">{notesTarget.species}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setNotesTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[calc(92vh-72px)] space-y-5 overflow-y-auto p-5">
              <form
                onSubmit={handleAddNote}
                className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                    <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                    Note Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={newNoteForm.noted_at}
                    onChange={(e) => setNewNoteForm((f) => ({ ...f, noted_at: e.target.value }))}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  placeholder="Add an observation (growth, polyp extension, placement move, feeding, treatment...)"
                  value={newNoteForm.note}
                  onChange={(e) => setNewNoteForm((f) => ({ ...f, note: e.target.value }))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={noteSaving || !newNoteForm.note.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {noteSaving ? 'Saving...' : 'Add Note'}
                  </button>
                </div>
              </form>

              {notesLoading ? (
                <div className="py-6 text-center text-xs text-slate-400">Loading notes...</div>
              ) : notesList.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  No dated notes logged yet for {notesTarget.name}.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {notesList.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/50 p-3"
                    >
                      {editingNoteId === n.id ? (
                        <div className="space-y-2">
                          <input
                            type="datetime-local"
                            value={editingNoteForm.noted_at}
                            onChange={(e) =>
                              setEditingNoteForm((f) => ({ ...f, noted_at: e.target.value }))
                            }
                            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white"
                          />
                          <textarea
                            rows={2}
                            value={editingNoteForm.note}
                            onChange={(e) =>
                              setEditingNoteForm((f) => ({ ...f, note: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveNoteEdit(n.id)}
                              className="rounded-lg bg-cyan-600 px-2.5 py-1 text-xs font-semibold text-white"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="text-[11px] font-semibold text-cyan-300">
                              {formatFullDateTime(n.noted_at)}
                            </div>
                            <p className="whitespace-pre-wrap text-xs text-slate-200">{n.note}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNoteId(n.id);
                                setEditingNoteForm({
                                  noted_at: toLocalDateTimeInput(n.noted_at),
                                  note: n.note,
                                });
                              }}
                              className="rounded-lg p-1 text-slate-500 hover:bg-slate-800 hover:text-white"
                              title="Edit note"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteNote(n.id)}
                              className="rounded-lg p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                              title="Delete note"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <PhotoUploadModal
        open={Boolean(uploadTarget)}
        title={uploadTarget ? `Log Photo — ${uploadTarget.name}` : 'Log Photo'}
        subtitle={uploadTarget?.species || 'Track growth, polyp extension, and coloration by date.'}
        onUpload={handleUploadLivestockPhoto}
        onClose={() => setUploadTarget(null)}
      />

      <PhotoLightbox
        open={Boolean(viewerItem)}
        photos={viewerPhotos}
        initialPhotoId={viewerInitialPhotoId}
        subjectTitle={viewerItem?.name || 'Livestock Progression'}
        subjectSubtitle={viewerItem?.species || ''}
        onClose={() => {
          setViewerItem(null);
          setViewerPhotos([]);
        }}
        onAddPhoto={viewerItem ? () => setUploadTarget(viewerItem) : undefined}
        onUpdated={async () => {
          await load();
          if (viewerItem) await loadViewerPhotos(viewerItem);
          onDataChanged();
        }}
      />
    </div>
  );
}
