import { useEffect, useState } from 'react';
import { Download, Pencil, Trash2, Check, X } from 'lucide-react';
import { api } from '../api.js';
import {
  formatFullDateTime,
  formatTargetRange,
  formatValue,
  STATUS_META,
  toLocalDateTimeInput,
} from '../utils/format.js';

export function HistoryTab({ parameters, refreshToken, onDataChanged }) {
  const [selectedParam, setSelectedParam] = useState('');
  const [readings, setReadings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ value: '', measured_at: '', note: '' });
  const [error, setError] = useState('');

  const loadReadings = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getReadings({
        parameter: selectedParam || undefined,
        limit: 500,
      });
      setReadings(data.readings || []);
    } catch (err) {
      setError(err.message || 'Failed to load readings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReadings();
  }, [selectedParam, refreshToken]);

  const startEdit = (row) => {
    setEditingId(row.id);
    setEditForm({
      value: String(row.value),
      measured_at: toLocalDateTimeInput(row.measured_at),
      note: row.note || '',
    });
  };

  const saveEdit = async (id) => {
    try {
      await api.updateReading(id, {
        value: Number(editForm.value),
        measured_at: new Date(editForm.measured_at).toISOString(),
        note: editForm.note.trim() || null,
      });
      setEditingId(null);
      await loadReadings();
      onDataChanged();
    } catch (err) {
      setError(err.message || 'Failed to update reading');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this reading?')) return;
    try {
      await api.deleteReading(id);
      await loadReadings();
      onDataChanged();
    } catch (err) {
      setError(err.message || 'Failed to delete reading');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/65 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-slate-400">Filter parameter:</label>
          <select
            value={selectedParam}
            onChange={(e) => setSelectedParam(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
          >
            <option value="">All Parameters</option>
            {parameters.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name} ({p.unit || 'unitless'})
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-400">
            {readings.length} {readings.length === 1 ? 'reading' : 'readings'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/api/export?format=csv"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
          <a
            href="/api/export?format=json"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </a>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/65">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 bg-slate-950/60 text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Date & Time</th>
                <th className="px-4 py-3">Parameter</th>
                <th className="px-4 py-3">Value</th>
                <th className="px-4 py-3">Target Range</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Note</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    Loading readings...
                  </td>
                </tr>
              ) : readings.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No readings logged yet. Click &ldquo;Log Parameters&rdquo; to add your first test!
                  </td>
                </tr>
              ) : (
                readings.map((row) => {
                  const isEditing = editingId === row.id;
                  const meta = STATUS_META[row.status] || STATUS_META.no_data;
                  return (
                    <tr key={row.id} className="hover:bg-slate-800/35">
                      <td className="whitespace-nowrap px-4 py-3 text-slate-300">
                        {isEditing ? (
                          <input
                            type="datetime-local"
                            value={editForm.measured_at}
                            onChange={(e) =>
                              setEditForm((f) => ({ ...f, measured_at: e.target.value }))
                            }
                            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                          />
                        ) : (
                          formatFullDateTime(row.measured_at)
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-white">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: row.color }}
                          />
                          {row.parameter_name}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold text-white">
                        {isEditing ? (
                          <input
                            type="number"
                            step="any"
                            value={editForm.value}
                            onChange={(e) =>
                              setEditForm((f) => ({ ...f, value: e.target.value }))
                            }
                            className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                          />
                        ) : (
                          `${formatValue(row.value, row.decimals)} ${row.unit}`
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-400">
                        {formatTargetRange(row)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="max-w-xs px-4 py-3 text-xs text-slate-300">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editForm.note}
                            onChange={(e) =>
                              setEditForm((f) => ({ ...f, note: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                          />
                        ) : (
                          row.note || <span className="text-slate-600">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] uppercase tracking-wider text-slate-400">
                          {row.source}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => saveEdit(row.id)}
                              className="rounded-lg p-1.5 text-emerald-400 hover:bg-emerald-500/15"
                              title="Save"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800"
                              title="Cancel"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(row)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-cyan-300"
                              title="Edit"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(row.id)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                              title="Delete"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
