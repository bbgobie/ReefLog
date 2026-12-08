import { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import { api } from '../api.js';
import { formatTargetRange, toLocalDateTimeInput } from '../utils/format.js';

export function LogModal({ open, parameters, focusKey, onClose, onSaved }) {
  const [values, setValues] = useState({});
  const [measuredAt, setMeasuredAt] = useState(toLocalDateTimeInput());
  const [note, setNote] = useState('');
  const [showUntracked, setShowUntracked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setValues({});
      setMeasuredAt(toLocalDateTimeInput());
      setNote('');
      setError('');
      const focused = parameters.find((p) => p.key === focusKey);
      setShowUntracked(Boolean(focused && !focused.tracked));
    }
  }, [open, focusKey, parameters]);

  if (!open) return null;

  const visibleParams = showUntracked
    ? parameters
    : parameters.filter((p) => p.tracked);

  const filledEntries = Object.entries(values).filter(
    ([, val]) => val !== '' && val !== null && val !== undefined && !Number.isNaN(Number(val))
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (filledEntries.length === 0) {
      setError('Enter at least one parameter reading.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payloadValues = {};
      for (const [key, val] of filledEntries) {
        payloadValues[key] = Number(val);
      }
      await api.logReadings({
        values: payloadValues,
        measured_at: new Date(measuredAt).toISOString(),
        note: note.trim() || null,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save readings');
    } finally {
      setSaving(false);
    }
  };

  const getInputStatus = (param, raw) => {
    if (raw === '' || raw === undefined) return null;
    const num = Number(raw);
    if (Number.isNaN(num)) return null;
    if (param.target_min !== null && num < param.target_min) return 'low';
    if (param.target_max !== null && num > param.target_max) return 'high';
    return 'in_range';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Log Water Parameters</h2>
            <p className="text-xs text-slate-400">
              Enter only the parameters you tested right now — leave the rest blank.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[calc(90vh-72px)] overflow-y-auto p-6">
          <div className="mb-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                Test Date & Time
              </label>
              <input
                type="datetime-local"
                value={measuredAt}
                onChange={(e) => setMeasuredAt(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Note (optional)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Hanna checker, after 15% water change"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Parameters ({filledEntries.length} entered)
            </span>
            {parameters.some((p) => !p.tracked) && (
              <button
                type="button"
                onClick={() => setShowUntracked((v) => !v)}
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                {showUntracked ? 'Hide untracked parameters' : 'Show untracked parameters'}
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {visibleParams.map((param) => {
              const val = values[param.key] ?? '';
              const status = getInputStatus(param, val);
              return (
                <div
                  key={param.key}
                  className={`rounded-xl border p-3 transition ${
                    val !== ''
                      ? 'border-cyan-500/50 bg-slate-950/90'
                      : 'border-slate-800 bg-slate-950/50'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor={`input-${param.key}`}
                      className="flex items-center gap-2 text-sm font-medium text-white"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: param.color }}
                      />
                      {param.name}
                    </label>
                    <span className="text-[11px] text-slate-400">
                      {formatTargetRange(param)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      id={`input-${param.key}`}
                      type="number"
                      step="any"
                      autoFocus={focusKey === param.key}
                      value={val}
                      onChange={(e) =>
                        setValues((prev) => ({ ...prev, [param.key]: e.target.value }))
                      }
                      placeholder="Leave blank to skip"
                      className="w-full rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-600 focus:border-cyan-400 focus:outline-none"
                    />
                    {param.unit && (
                      <span className="min-w-[38px] text-right text-xs font-medium text-slate-400">
                        {param.unit}
                      </span>
                    )}
                  </div>

                  {status && (
                    <div className="mt-1.5 flex items-center gap-1 text-[11px]">
                      {status === 'in_range' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> Within target range
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-400">
                          <AlertTriangle className="h-3 w-3" />
                          {status === 'low' ? 'Below target min' : 'Above target max'}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
              {error}
            </div>
          )}

          <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || filledEntries.length === 0}
              className="rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving
                ? 'Saving...'
                : filledEntries.length === 0
                  ? 'Enter at least 1 parameter'
                  : `Save ${filledEntries.length} ${filledEntries.length === 1 ? 'Reading' : 'Readings'}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
