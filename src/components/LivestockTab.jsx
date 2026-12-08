import { useEffect, useState } from 'react';
import { Fish, Plus, Trash2 } from 'lucide-react';
import { api } from '../api.js';
import { formatFullDateTime, toLocalDateTimeInput } from '../utils/format.js';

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
  const [items, setItems] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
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

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    try {
      await api.createLivestock({
        name: form.name.trim(),
        species: form.species.trim() || null,
        category: form.category,
        quantity: Number(form.quantity || 1),
        acquired_at: new Date(form.acquired_at).toISOString(),
        source_vendor: form.source_vendor.trim() || null,
        placement: form.placement.trim() || null,
        status: form.status,
        notes: form.notes.trim() || null,
      });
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
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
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
    if (!window.confirm('Remove this livestock entry?')) return;
    try {
      await api.deleteLivestock(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Add Livestock */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-white">
          <Fish className="h-4 w-4 text-amber-400" />
          Add Livestock
        </h2>
        <p className="mb-4 text-xs text-slate-400">
          Log corals, fish, and invertebrates — acquisition dates can also appear as timeline markers on your parameter charts.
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
              className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-500"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>
          <input
            type="text"
            placeholder="Notes (acclimation, lighting/flow needs, coral behavior...)"
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 sm:col-span-4"
          />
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
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const stMeta = STATUSES.find((s) => s.value === item.status) || STATUSES[0];
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-white">
                          {item.quantity > 1 ? `${item.quantity}× ` : ''}
                          {item.name}
                        </h3>
                        {item.species && (
                          <div className="text-xs italic text-slate-400">{item.species}</div>
                        )}
                      </div>
                      <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] uppercase tracking-wider text-slate-300">
                        {item.category}
                      </span>
                    </div>

                    <div className="mt-3 space-y-1 text-xs text-slate-400">
                      <div>Added: {formatFullDateTime(item.acquired_at)}</div>
                      {item.placement && <div>Placement: {item.placement}</div>}
                      {item.source_vendor && <div>Source: {item.source_vendor}</div>}
                      {item.notes && <div className="pt-1 text-slate-300">{item.notes}</div>}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3">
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
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
