import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Droplets,
  FlaskConical,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { api } from '../api.js';
import { formatFullDateTime, toLocalDateTimeInput } from '../utils/format.js';
import { DosingRecommendationsSection } from './DosingRecommendationsSection.jsx';

export function DosingTab({ parameters, refreshToken, onDataChanged, onOpenSettings }) {
  const [channels, setChannels] = useState([]);
  const [products, setProducts] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingChannel, setEditingChannel] = useState(null);
  const [adjustForm, setAdjustForm] = useState({
    product_id: '',
    daily_amount: '',
    changed_at: toLocalDateTimeInput(),
    note: '',
  });
  const [newChannel, setNewChannel] = useState({
    name: '',
    product_id: '',
    supplement: '',
    parameter_key: 'alkalinity',
    daily_amount: '',
    unit: 'mL/day',
    schedule_note: '',
  });
  const [productDrafts, setProductDrafts] = useState({});
  const [newProduct, setNewProduct] = useState({
    brand: '',
    name: '',
    parameter_key: 'alkalinity',
    potency_per_ml_per_gal: '',
    max_daily_ml_per_gal: '',
    source_note: '',
    potency_verified: true,
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, lRes, pRes] = await Promise.all([
        api.getDosingChannels(),
        api.getDosingLogs(150),
        api.getDosingProducts(),
      ]);
      setChannels(cRes.channels || []);
      setLogs(lRes.logs || []);
      const prods = pRes.products || [];
      setProducts(prods);
      const drafts = {};
      for (const p of prods) {
        drafts[p.id] = {
          potency_per_ml_per_gal: String(p.potency_per_ml_per_gal),
          max_daily_ml_per_gal:
            p.max_daily_ml_per_gal !== null && p.max_daily_ml_per_gal !== undefined
              ? String(p.max_daily_ml_per_gal)
              : '',
          source_note: p.source_note || '',
          potency_verified: Boolean(p.potency_verified),
        };
      }
      setProductDrafts(drafts);
    } catch (err) {
      setError(err.message || 'Failed to load dosing data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshToken]);

  const handleSelectNewChannelProduct = (productId) => {
    if (!productId) {
      setNewChannel((c) => ({ ...c, product_id: '' }));
      return;
    }
    const prod = products.find((p) => String(p.id) === String(productId));
    if (!prod) return;
    setNewChannel((c) => ({
      ...c,
      product_id: String(prod.id),
      parameter_key: prod.parameter_key,
      supplement: `${prod.brand ? `${prod.brand} ` : ''}${prod.name}`,
    }));
  };

  const handleCreateChannel = async (e) => {
    e.preventDefault();
    if (!newChannel.name.trim()) return;
    try {
      await api.createDosingChannel({
        name: newChannel.name.trim(),
        product_id: newChannel.product_id ? Number(newChannel.product_id) : null,
        supplement: newChannel.supplement.trim(),
        parameter_key: newChannel.parameter_key || null,
        daily_amount: Number(newChannel.daily_amount || 0),
        unit: newChannel.unit.trim() || 'mL/day',
        schedule_note: newChannel.schedule_note.trim() || null,
      });
      setNewChannel({
        name: '',
        product_id: '',
        supplement: '',
        parameter_key: 'alkalinity',
        daily_amount: '',
        unit: 'mL/day',
        schedule_note: '',
      });
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const openAdjust = (ch) => {
    setEditingChannel(ch);
    setAdjustForm({
      product_id: ch.product_id ? String(ch.product_id) : '',
      daily_amount: String(ch.daily_amount),
      changed_at: toLocalDateTimeInput(),
      note: '',
    });
  };

  const submitAdjust = async (e) => {
    e.preventDefault();
    if (!editingChannel) return;
    try {
      await api.updateDosingChannel(editingChannel.id, {
        product_id: adjustForm.product_id ? Number(adjustForm.product_id) : null,
        daily_amount: Number(adjustForm.daily_amount),
        changed_at: new Date(adjustForm.changed_at).toISOString(),
        note: adjustForm.note.trim() || null,
      });
      setEditingChannel(null);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteChannel = async (id) => {
    if (!window.confirm('Remove this doser channel? Change history is preserved.')) return;
    try {
      await api.deleteDosingChannel(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteLog = async (id) => {
    if (!window.confirm('Delete this dosing change entry?')) return;
    try {
      await api.deleteDosingLog(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveProduct = async (prod) => {
    const draft = productDrafts[prod.id];
    if (!draft) return;
    try {
      await api.updateDosingProduct(prod.id, {
        potency_per_ml_per_gal: Number(draft.potency_per_ml_per_gal),
        max_daily_ml_per_gal:
          draft.max_daily_ml_per_gal === '' ? null : Number(draft.max_daily_ml_per_gal),
        source_note: draft.source_note.trim() || null,
        potency_verified: Boolean(draft.potency_verified),
      });
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message || 'Failed to save product');
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    if (!newProduct.name.trim() || !newProduct.potency_per_ml_per_gal) return;
    try {
      await api.createDosingProduct({
        brand: newProduct.brand.trim(),
        name: newProduct.name.trim(),
        parameter_key: newProduct.parameter_key,
        potency_per_ml_per_gal: Number(newProduct.potency_per_ml_per_gal),
        max_daily_ml_per_gal:
          newProduct.max_daily_ml_per_gal === '' ? null : Number(newProduct.max_daily_ml_per_gal),
        source_note: newProduct.source_note.trim() || null,
        potency_verified: newProduct.potency_verified,
      });
      setNewProduct({
        brand: '',
        name: '',
        parameter_key: 'alkalinity',
        potency_per_ml_per_gal: '',
        max_daily_ml_per_gal: '',
        source_note: '',
        potency_verified: true,
      });
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message || 'Failed to add product');
    }
  };

  const handleDeleteProduct = async (prod) => {
    if (!window.confirm(`Delete "${prod.name}" from the product catalog?`)) return;
    try {
      await api.deleteDosingProduct(prod.id);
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

      {/* Recommended Doses */}
      <DosingRecommendationsSection
        refreshToken={refreshToken}
        onDataChanged={() => {
          load();
          onDataChanged();
        }}
        onOpenSettings={onOpenSettings}
      />

      {/* Automated Doser Channels */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <div className="mb-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Droplets className="h-4 w-4 text-violet-400" />
            Automated Doser Settings
          </h2>
          <p className="text-xs text-slate-400">
            Assign a catalog product to each doser channel so ReefLog knows its potency and label max. Adjusting daily dose automatically records a chart marker.
          </p>
        </div>

        {loading && channels.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">Loading doser channels...</div>
        ) : channels.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-6 text-center text-sm text-slate-400">
            No doser channels configured yet. Add your Alk, Ca, or Nitrate doser channel below.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {channels.map((ch) => {
              const linkedParam = parameters.find((p) => p.key === ch.parameter_key);
              const prod = ch.product;
              return (
                <div
                  key={ch.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/65 p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-white">{ch.name}</h3>
                        {ch.supplement && (
                          <div className="text-xs text-slate-400">{ch.supplement}</div>
                        )}
                      </div>
                      {linkedParam && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: linkedParam.color }}
                          />
                          {linkedParam.name}
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex items-baseline gap-1.5">
                      <span className="text-3xl font-bold text-white">{ch.daily_amount}</span>
                      <span className="text-xs font-medium text-violet-300">{ch.unit}</span>
                    </div>

                    {prod && (
                      <div className="mt-1.5 text-[11px] text-slate-400">
                        Potency: {prod.potency_per_ml_per_gal} {linkedParam?.unit || ''}/mL/gal
                        {prod.max_daily_ml_per_gal ? ` • Max: ${prod.max_daily_ml_per_gal} mL/gal/d` : ''}
                      </div>
                    )}
                    {ch.schedule_note && (
                      <div className="mt-1 text-xs text-slate-400">{ch.schedule_note}</div>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3">
                    <span className="text-[11px] text-slate-500">
                      Updated {formatFullDateTime(ch.updated_at)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDeleteChannel(ch.id)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Remove channel"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openAdjust(ch)}
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Adjust Dose
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Add Channel Form */}
        <form
          onSubmit={handleCreateChannel}
          className="mt-5 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-4"
        >
          <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-violet-400">
            Add Automated Doser Channel
          </div>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <input
              type="text"
              required
              placeholder="Channel (e.g. Alk Doser)"
              value={newChannel.name}
              onChange={(e) => setNewChannel((c) => ({ ...c, name: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500"
            />
            <select
              value={newChannel.product_id}
              onChange={(e) => handleSelectNewChannelProduct(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
            >
              <option value="">Product: Custom / None</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.brand ? `${p.brand} ` : ''}
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={newChannel.parameter_key}
              onChange={(e) => setNewChannel((c) => ({ ...c, parameter_key: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
            >
              <option value="">All / General</option>
              {parameters.map((p) => (
                <option key={p.key} value={p.key}>
                  Linked: {p.name}
                </option>
              ))}
            </select>
            <div className="flex gap-1.5">
              <input
                type="number"
                step="any"
                min={0}
                required
                placeholder="Daily qty"
                value={newChannel.daily_amount}
                onChange={(e) => setNewChannel((c) => ({ ...c, daily_amount: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white placeholder-slate-500"
              />
              <input
                type="text"
                value={newChannel.unit}
                onChange={(e) => setNewChannel((c) => ({ ...c, unit: e.target.value }))}
                className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
              />
            </div>
            <input
              type="text"
              placeholder="Schedule (e.g. 24x/day)"
              value={newChannel.schedule_note}
              onChange={(e) => setNewChannel((c) => ({ ...c, schedule_note: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-violet-500"
            >
              <Plus className="h-4 w-4" />
              Add Channel
            </button>
          </div>
        </form>
      </section>

      {/* Dosing Product Catalog */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <div className="mb-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <FlaskConical className="h-4 w-4 text-cyan-400" />
            Dosing Product Catalog
          </h2>
          <p className="text-xs text-slate-400">
            Potency is stored as parameter rise per 1 mL per 1 US gallon. Update or verify label figures anytime.
          </p>
        </div>

        <div className="space-y-3">
          {products.map((prod) => {
            const param = parameters.find((p) => p.key === prod.parameter_key);
            const draft = productDrafts[prod.id] || {};
            return (
              <div
                key={prod.id}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">
                        {prod.brand ? `${prod.brand} ` : ''}
                        {prod.name}
                      </span>
                      <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] uppercase text-slate-300">
                        {param?.name || prod.parameter_key}
                      </span>
                      {draft.potency_verified ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                          <AlertTriangle className="h-3 w-3" />
                          Check bottle label
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.potency_verified)}
                        onChange={(e) =>
                          setProductDrafts((d) => ({
                            ...d,
                            [prod.id]: { ...d[prod.id], potency_verified: e.target.checked },
                          }))
                        }
                        className="rounded border-slate-600 bg-slate-900"
                      />
                      Label verified
                    </label>
                    <button
                      type="button"
                      onClick={() => handleSaveProduct(prod)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-cyan-300 hover:border-cyan-500 hover:text-white"
                    >
                      <Save className="h-3 w-3" />
                      Save
                    </button>
                    {!prod.is_builtin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(prod)}
                        className="rounded-lg p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Delete product"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Potency ({param?.unit || 'unit'} per mL/gal)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.0001"
                      value={draft.potency_per_ml_per_gal ?? ''}
                      onChange={(e) =>
                        setProductDrafts((d) => ({
                          ...d,
                          [prod.id]: { ...d[prod.id], potency_per_ml_per_gal: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Max Daily Dose (mL/gal/day)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="No max"
                      value={draft.max_daily_ml_per_gal ?? ''}
                      onChange={(e) =>
                        setProductDrafts((d) => ({
                          ...d,
                          [prod.id]: { ...d[prod.id], max_daily_ml_per_gal: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-white placeholder-slate-600"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] text-slate-400">Source / Label Note</label>
                    <input
                      type="text"
                      value={draft.source_note ?? ''}
                      onChange={(e) =>
                        setProductDrafts((d) => ({
                          ...d,
                          [prod.id]: { ...d[prod.id], source_note: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Add Custom Product */}
        <form
          onSubmit={handleCreateProduct}
          className="mt-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-4"
        >
          <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-cyan-400">
            Add Supplement to Catalog
          </div>
          <div className="grid gap-3 sm:grid-cols-6">
            <input
              type="text"
              placeholder="Brand (e.g. BRS)"
              value={newProduct.brand}
              onChange={(e) => setNewProduct((p) => ({ ...p, brand: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500"
            />
            <input
              type="text"
              required
              placeholder="Product Name"
              value={newProduct.name}
              onChange={(e) => setNewProduct((p) => ({ ...p, name: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500"
            />
            <select
              value={newProduct.parameter_key}
              onChange={(e) => setNewProduct((p) => ({ ...p, parameter_key: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
            >
              {parameters.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name} ({p.unit})
                </option>
              ))}
            </select>
            <input
              type="number"
              step="any"
              min="0.0001"
              required
              placeholder="Potency / mL / gal"
              value={newProduct.potency_per_ml_per_gal}
              onChange={(e) =>
                setNewProduct((p) => ({ ...p, potency_per_ml_per_gal: e.target.value }))
              }
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500"
            />
            <input
              type="number"
              step="any"
              min="0"
              placeholder="Max mL/gal/day"
              value={newProduct.max_daily_ml_per_gal}
              onChange={(e) =>
                setNewProduct((p) => ({ ...p, max_daily_ml_per_gal: e.target.value }))
              }
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-cyan-500"
            >
              <Plus className="h-4 w-4" />
              Add Product
            </button>
          </div>
        </form>
      </section>

      {/* Dosing Change Log */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <h2 className="mb-3 text-base font-semibold text-white">Doser Setting Change History</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Effective Date</th>
                <th className="px-3 py-2.5">Channel</th>
                <th className="px-3 py-2.5">Setting Change</th>
                <th className="px-3 py-2.5">Reason / Note</th>
                <th className="px-3 py-2.5">Source</th>
                <th className="px-3 py-2.5 text-right">Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-slate-400">
                    No dosing changes recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/30">
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-300">
                      {formatFullDateTime(log.changed_at)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium text-white">
                      {log.channel_name}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {log.previous_amount === null || log.previous_amount === undefined ? (
                        <span className="font-semibold text-violet-300">
                          Set to {log.new_amount} {log.unit}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                          <span className="text-slate-400">{log.previous_amount}</span>
                          <ArrowRight className="h-3.5 w-3.5 text-violet-400" />
                          <span className="text-violet-300">
                            {log.new_amount} {log.unit}
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-300">
                      {log.note || <span className="text-slate-600">—</span>}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] uppercase text-slate-400">
                        {log.source}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteLog(log.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Adjust Dose Modal */}
      {editingChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={submitAdjust}
            className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl"
          >
            <h3 className="text-lg font-semibold text-white">
              Adjust {editingChannel.name}
            </h3>
            <p className="mb-4 text-xs text-slate-400">
              Current setting: {editingChannel.daily_amount} {editingChannel.unit}. Changing daily dose logs a chart marker automatically.
            </p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Catalog Product
                </label>
                <select
                  value={adjustForm.product_id}
                  onChange={(e) => setAdjustForm((f) => ({ ...f, product_id: e.target.value }))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="">None / Custom</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brand ? `${p.brand} ` : ''}
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  New Daily Amount ({editingChannel.unit})
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  required
                  value={adjustForm.daily_amount}
                  onChange={(e) =>
                    setAdjustForm((f) => ({ ...f, daily_amount: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Effective Date & Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={adjustForm.changed_at}
                  onChange={(e) =>
                    setAdjustForm((f) => ({ ...f, changed_at: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Reason / Note (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Alk trending down from 8.5 to 8.1"
                  value={adjustForm.note}
                  onChange={(e) => setAdjustForm((f) => ({ ...f, note: e.target.value }))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingChannel(null)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500"
              >
                Save New Setting
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
