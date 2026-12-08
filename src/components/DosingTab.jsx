import { useEffect, useState } from 'react';
import { ArrowRight, Droplets, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { api } from '../api.js';
import { formatFullDateTime, toLocalDateTimeInput } from '../utils/format.js';

export function DosingTab({ parameters, refreshToken, onDataChanged }) {
  const [channels, setChannels] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingChannel, setEditingChannel] = useState(null);
  const [adjustForm, setAdjustForm] = useState({
    daily_amount: '',
    changed_at: toLocalDateTimeInput(),
    note: '',
  });
  const [newChannel, setNewChannel] = useState({
    name: '',
    supplement: '',
    parameter_key: 'alkalinity',
    daily_amount: '',
    unit: 'mL/day',
    schedule_note: '',
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, lRes] = await Promise.all([
        api.getDosingChannels(),
        api.getDosingLogs(150),
      ]);
      setChannels(cRes.channels || []);
      setLogs(lRes.logs || []);
    } catch (err) {
      setError(err.message || 'Failed to load dosing data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshToken]);

  const handleCreateChannel = async (e) => {
    e.preventDefault();
    if (!newChannel.name.trim()) return;
    try {
      await api.createDosingChannel({
        name: newChannel.name.trim(),
        supplement: newChannel.supplement.trim(),
        parameter_key: newChannel.parameter_key || null,
        daily_amount: Number(newChannel.daily_amount || 0),
        unit: newChannel.unit.trim() || 'mL/day',
        schedule_note: newChannel.schedule_note.trim() || null,
      });
      setNewChannel({
        name: '',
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

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Automated Doser Channels */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <div className="mb-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Droplets className="h-4 w-4 text-violet-400" />
            Automated Doser Settings
          </h2>
          <p className="text-xs text-slate-400">
            Track what each automated doser channel is currently set to. Whenever you adjust a daily dose, ReefLog records the change and marks it on that parameter&apos;s chart.
          </p>
        </div>

        {loading && channels.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">Loading doser channels...</div>
        ) : channels.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-6 text-center text-sm text-slate-400">
            No doser channels configured yet. Add your Alk, Ca, or Mg doser channel below.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {channels.map((ch) => {
              const linkedParam = parameters.find((p) => p.key === ch.parameter_key);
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
          <div className="grid gap-3 sm:grid-cols-6">
            <input
              type="text"
              required
              placeholder="Channel (e.g. Alk Doser)"
              value={newChannel.name}
              onChange={(e) => setNewChannel((c) => ({ ...c, name: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500"
            />
            <input
              type="text"
              placeholder="Supplement (e.g. Soda Ash)"
              value={newChannel.supplement}
              onChange={(e) => setNewChannel((c) => ({ ...c, supplement: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500"
            />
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
              Current setting: {editingChannel.daily_amount} {editingChannel.unit}. Changing this logs a chart marker automatically.
            </p>
            <div className="space-y-3">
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
