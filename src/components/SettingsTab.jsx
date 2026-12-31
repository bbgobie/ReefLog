import { useEffect, useState } from 'react';
import { Check, Copy, Download, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { api } from '../api.js';

const PRESET_COLORS = [
  '#06b6d4',
  '#3b82f6',
  '#a855f7',
  '#ec4899',
  '#10b981',
  '#eab308',
  '#f97316',
  '#14b8a6',
  '#ef4444',
];

export function SettingsTab({ settings, parameters, onDataChanged }) {
  const [tankForm, setTankForm] = useState({
    tank_name: settings.tank_name || 'My Reef Tank',
    tank_volume: settings.tank_volume || '',
    tank_notes: settings.tank_notes || '',
    volume_unit: settings.volume_unit === 'L' ? 'L' : 'gal',
    volume_mode: settings.volume_mode === 'breakdown' ? 'breakdown' : 'total',
    volume_total: settings.volume_total ?? '',
    volume_display: settings.volume_display ?? '',
    volume_sump: settings.volume_sump ?? '',
    volume_sump_fill_percent: settings.volume_sump_fill_percent ?? '60',
    volume_displacement_percent: settings.volume_displacement_percent ?? '15',
  });
  const [paramDrafts, setParamDrafts] = useState({});
  const [newParam, setNewParam] = useState({
    name: '',
    unit: 'ppm',
    target_min: '',
    target_max: '',
    decimals: 1,
    color: '#06b6d4',
  });
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [backupSettings, setBackupSettings] = useState({
    backup_interval_days: 1,
    backup_retention_days: 14,
  });
  const [backups, setBackups] = useState([]);
  const [backupBusy, setBackupBusy] = useState(false);

  const refreshBackups = async () => {
    const data = await api.getBackups();
    setBackupSettings(data.settings);
    setBackups(data.backups);
  };

  useEffect(() => {
    refreshBackups().catch((err) => setError(err.message || 'Failed to load backups'));
  }, []);

  useEffect(() => {
    setTankForm({
      tank_name: settings.tank_name || 'My Reef Tank',
      tank_volume: settings.tank_volume || '',
      tank_notes: settings.tank_notes || '',
      volume_unit: settings.volume_unit === 'L' ? 'L' : 'gal',
      volume_mode: settings.volume_mode === 'breakdown' ? 'breakdown' : 'total',
      volume_total: settings.volume_total ?? '',
      volume_display: settings.volume_display ?? '',
      volume_sump: settings.volume_sump ?? '',
      volume_sump_fill_percent: settings.volume_sump_fill_percent ?? '60',
      volume_displacement_percent: settings.volume_displacement_percent ?? '15',
    });
  }, [settings]);

  useEffect(() => {
    const drafts = {};
    for (const p of parameters) {
      drafts[p.id] = {
        name: p.name,
        unit: p.unit,
        target_min: p.target_min ?? '',
        target_max: p.target_max ?? '',
        decimals: p.decimals,
        tracked: p.tracked,
        color: p.color,
      };
    }
    setParamDrafts(drafts);
  }, [parameters]);

  const flashSuccess = (msg) => {
    setError('');
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(''), 3000);
  };

  const computedNetVolume = (() => {
    if (tankForm.volume_mode === 'breakdown') {
      const display = Math.max(0, Number(tankForm.volume_display || 0)) || 0;
      const sump = Math.max(0, Number(tankForm.volume_sump || 0)) || 0;
      const sumpFill = Math.min(100, Math.max(0, Number(tankForm.volume_sump_fill_percent ?? 100) || 0));
      const dispPct = Math.min(90, Math.max(0, Number(tankForm.volume_displacement_percent ?? 0) || 0));
      return (display + sump * (sumpFill / 100)) * (1 - dispPct / 100);
    }
    return Math.max(0, Number(tankForm.volume_total || 0)) || 0;
  })();
  const computedNetGal =
    tankForm.volume_unit === 'L' ? computedNetVolume / 3.785411784 : computedNetVolume;
  const computedNetLiters =
    tankForm.volume_unit === 'L' ? computedNetVolume : computedNetVolume * 3.785411784;

  const saveTankSettings = async (e) => {
    e.preventDefault();
    try {
      await api.updateSettings({
        ...tankForm,
        volume_total: String(tankForm.volume_total ?? ''),
        volume_display: String(tankForm.volume_display ?? ''),
        volume_sump: String(tankForm.volume_sump ?? ''),
        volume_sump_fill_percent: String(tankForm.volume_sump_fill_percent ?? '60'),
        volume_displacement_percent: String(tankForm.volume_displacement_percent ?? '15'),
      });
      onDataChanged();
      flashSuccess('Tank settings & system volume saved');
    } catch (err) {
      setError(err.message || 'Failed to save tank settings');
    }
  };

  const saveBackupSettings = async (e) => {
    e.preventDefault();
    try {
      await api.updateBackupSettings({
        backup_interval_days: Number(backupSettings.backup_interval_days),
        backup_retention_days: Number(backupSettings.backup_retention_days),
      });
      await refreshBackups();
      flashSuccess('Backup schedule saved');
    } catch (err) {
      setError(err.message || 'Failed to save backup settings');
    }
  };

  const handleCreateBackup = async () => {
    setBackupBusy(true);
    try {
      await api.createBackup();
      await refreshBackups();
      flashSuccess('Backup created');
    } catch (err) {
      setError(err.message || 'Failed to create backup');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleDownloadBackup = async (filename) => {
    try {
      const blob = await api.downloadBackup(filename);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err.message || 'Failed to download backup');
    }
  };

  const handleRestoreBackup = async (filename) => {
    if (!window.confirm(`Restore ${filename}? This replaces the current ReefLog data.`)) return;
    setBackupBusy(true);
    try {
      await api.restoreBackup(filename);
      await refreshBackups();
      onDataChanged();
      flashSuccess('Backup restored');
    } catch (err) {
      setError(err.message || 'Failed to restore backup');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleToggleTracked = async (param) => {
    try {
      await api.updateParameter(param.id, { tracked: !param.tracked });
      onDataChanged();
      flashSuccess(`${param.name} ${!param.tracked ? 'enabled' : 'disabled'}`);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveParam = async (param) => {
    const draft = paramDrafts[param.id];
    if (!draft) return;
    const minVal = draft.target_min === '' ? null : Number(draft.target_min);
    const maxVal = draft.target_max === '' ? null : Number(draft.target_max);
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      setError(`${param.name}: target min cannot exceed target max`);
      return;
    }
    try {
      await api.updateParameter(param.id, {
        name: draft.name,
        unit: draft.unit,
        target_min: minVal,
        target_max: maxVal,
        decimals: Number(draft.decimals),
        color: draft.color,
      });
      onDataChanged();
      flashSuccess(`Saved ${draft.name}`);
    } catch (err) {
      setError(err.message || 'Failed to update parameter');
    }
  };

  const handleCreateParam = async (e) => {
    e.preventDefault();
    if (!newParam.name.trim()) return;
    const minVal = newParam.target_min === '' ? null : Number(newParam.target_min);
    const maxVal = newParam.target_max === '' ? null : Number(newParam.target_max);
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      setError('Target min cannot exceed target max');
      return;
    }
    try {
      await api.createParameter({
        name: newParam.name.trim(),
        unit: newParam.unit.trim(),
        target_min: minVal,
        target_max: maxVal,
        decimals: Number(newParam.decimals),
        color: newParam.color,
        tracked: true,
      });
      setNewParam({
        name: '',
        unit: 'ppm',
        target_min: '',
        target_max: '',
        decimals: 1,
        color: '#06b6d4',
      });
      onDataChanged();
      flashSuccess('Custom parameter added');
    } catch (err) {
      setError(err.message || 'Failed to add parameter');
    }
  };

  const handleDeleteParam = async (param) => {
    if (!window.confirm(`Delete "${param.name}" and all of its readings?`)) return;
    try {
      await api.deleteParameter(param.id);
      onDataChanged();
      flashSuccess(`Deleted ${param.name}`);
    } catch (err) {
      setError(err.message);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://synology-nas:3000';
  const mcpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        reeflog: {
          url: `${origin}/mcp`,
        },
      },
    },
    null,
    2
  );

  const curlSnippet = `curl -X POST ${origin}/api/readings \\
  -H "Content-Type: application/json" \\
  -d '{"note":"Hanna test","values":{"alkalinity":8.5,"nitrate":6.0}}'`;

  const copyText = (id, text) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1800);
  };

  return (
    <div className="space-y-6">
      {(statusMsg || error) && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            error
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {error || statusMsg}
        </div>
      )}

      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Automated Backups</h2>
            <p className="mt-1 text-xs text-slate-400">
              Consistent SQLite snapshots are stored in the ReefLog data volume.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCreateBackup}
            disabled={backupBusy}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            Back Up Now
          </button>
        </div>

        <form onSubmit={saveBackupSettings} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Backup frequency (days)
            </label>
            <input
              type="number"
              min="1"
              max="365"
              required
              value={backupSettings.backup_interval_days}
              onChange={(e) =>
                setBackupSettings((value) => ({ ...value, backup_interval_days: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Keep backups for (days)
            </label>
            <input
              type="number"
              min="1"
              max="3650"
              required
              value={backupSettings.backup_retention_days}
              onChange={(e) =>
                setBackupSettings((value) => ({ ...value, backup_retention_days: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-cyan-300 hover:border-cyan-500 hover:text-white"
          >
            <Save className="h-4 w-4" />
            Save Schedule
          </button>
        </form>

        <div className="mt-5 border-t border-slate-800 pt-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Available backups
          </h3>
          {backups.length ? (
            <ul className="divide-y divide-slate-800">
              {backups.map((backup) => (
                <li
                  key={backup.filename}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm text-white">{backup.filename}</div>
                    <div className="text-xs text-slate-500">
                      {new Date(backup.created_at).toLocaleString()} ·{' '}
                      {(backup.size_bytes / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadBackup(backup.filename)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500 hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={() => handleRestoreBackup(backup.filename)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-700/60 px-3 py-1.5 text-xs text-amber-300 hover:bg-amber-500/10 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restore
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No backups have been created yet.</p>
          )}
        </div>
      </section>

      {/* Tank Profile & System Water Volume */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <h2 className="text-base font-semibold text-white">Tank Profile & Total System Volume</h2>
        <p className="mb-4 text-xs text-slate-400">
          Set your net system water volume in gallons or liters (or calculate it from display, sump fill level, and rock/sand displacement). All dosing math uses this number.
        </p>
        <form onSubmit={saveTankSettings} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Tank Name</label>
              <input
                type="text"
                value={tankForm.tank_name}
                onChange={(e) => setTankForm((f) => ({ ...f, tank_name: e.target.value }))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Header Display Label (optional)
              </label>
              <input
                type="text"
                value={tankForm.tank_volume}
                onChange={(e) => setTankForm((f) => ({ ...f, tank_volume: e.target.value }))}
                placeholder="e.g. 48 G (display label)"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-600 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                  Dosing System Volume
                </span>
                <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
                  {['gal', 'L'].map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setTankForm((f) => ({ ...f, volume_unit: u }))}
                      className={`rounded-md px-2.5 py-1 font-medium ${
                        tankForm.volume_unit === u
                          ? 'bg-cyan-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setTankForm((f) => ({ ...f, volume_mode: 'total' }))}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    tankForm.volume_mode === 'total'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Direct Total
                </button>
                <button
                  type="button"
                  onClick={() => setTankForm((f) => ({ ...f, volume_mode: 'breakdown' }))}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    tankForm.volume_mode === 'breakdown'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Display + Sump − Displacement
                </button>
              </div>
            </div>

            {tankForm.volume_mode === 'total' ? (
              <div className="max-w-xs">
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Net Water Volume ({tankForm.volume_unit})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder={tankForm.volume_unit === 'gal' ? 'e.g. 42.5' : 'e.g. 160'}
                  value={tankForm.volume_total}
                  onChange={(e) => setTankForm((f) => ({ ...f, volume_total: e.target.value }))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Display ({tankForm.volume_unit})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="48"
                    value={tankForm.volume_display}
                    onChange={(e) => setTankForm((f) => ({ ...f, volume_display: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Sump ({tankForm.volume_unit})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="15"
                    value={tankForm.volume_sump}
                    onChange={(e) => setTankForm((f) => ({ ...f, volume_sump: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Sump Fill (%)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    max="100"
                    value={tankForm.volume_sump_fill_percent}
                    onChange={(e) =>
                      setTankForm((f) => ({ ...f, volume_sump_fill_percent: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Rock/Sand Displ. (%)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    max="90"
                    value={tankForm.volume_displacement_percent}
                    onChange={(e) =>
                      setTankForm((f) => ({ ...f, volume_displacement_percent: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
              <div className="text-xs text-slate-300">
                Computed Net Water Volume:{' '}
                <strong className="text-cyan-300">
                  {computedNetVolume > 0
                    ? `${computedNetGal.toFixed(1)} gal (${computedNetLiters.toFixed(0)} L)`
                    : 'Not set'}
                </strong>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-500"
              >
                <Save className="h-4 w-4" />
                Save Tank & Volume
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Parameter Tracking & Target Ranges */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <h2 className="text-base font-semibold text-white">
          Tracked Parameters & Target Ranges
        </h2>
        <p className="mb-4 text-xs text-slate-400">
          Choose which parameters appear on your dashboard and log form, and set each parameter&apos;s target min/max range.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Track</th>
                <th className="px-3 py-2.5">Parameter</th>
                <th className="px-3 py-2.5">Unit</th>
                <th className="px-3 py-2.5">Target Min</th>
                <th className="px-3 py-2.5">Target Max</th>
                <th className="px-3 py-2.5">Decimals</th>
                <th className="px-3 py-2.5">Color</th>
                <th className="px-3 py-2.5 text-right">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {parameters.map((p) => {
                const draft = paramDrafts[p.id] || {};
                return (
                  <tr key={p.id} className="hover:bg-slate-800/30">
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleToggleTracked(p)}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                          p.tracked ? 'bg-cyan-500' : 'bg-slate-700'
                        }`}
                        title={p.tracked ? 'Tracking enabled' : 'Tracking disabled'}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                            p.tracked ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        value={draft.name ?? p.name}
                        onChange={(e) =>
                          setParamDrafts((d) => ({
                            ...d,
                            [p.id]: { ...d[p.id], name: e.target.value },
                          }))
                        }
                        className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-sm text-white"
                      />
                      <div className="mt-0.5 text-[10px] text-slate-500">key: {p.key}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        value={draft.unit ?? p.unit}
                        onChange={(e) =>
                          setParamDrafts((d) => ({
                            ...d,
                            [p.id]: { ...d[p.id], unit: e.target.value },
                          }))
                        }
                        className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-white"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        step="any"
                        value={draft.target_min ?? ''}
                        onChange={(e) =>
                          setParamDrafts((d) => ({
                            ...d,
                            [p.id]: { ...d[p.id], target_min: e.target.value },
                          }))
                        }
                        className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-white"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        step="any"
                        value={draft.target_max ?? ''}
                        onChange={(e) =>
                          setParamDrafts((d) => ({
                            ...d,
                            [p.id]: { ...d[p.id], target_max: e.target.value },
                          }))
                        }
                        className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-white"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min={0}
                        max={4}
                        value={draft.decimals ?? p.decimals}
                        onChange={(e) =>
                          setParamDrafts((d) => ({
                            ...d,
                            [p.id]: { ...d[p.id], decimals: e.target.value },
                          }))
                        }
                        className="w-16 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-white"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="color"
                        value={draft.color || p.color}
                        onChange={(e) =>
                          setParamDrafts((d) => ({
                            ...d,
                            [p.id]: { ...d[p.id], color: e.target.value },
                          }))
                        }
                        className="h-8 w-10 cursor-pointer rounded border border-slate-700 bg-slate-950 p-0.5"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSaveParam(p)}
                          className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-cyan-300 hover:border-cyan-500 hover:text-white"
                        >
                          Save
                        </button>
                        {!p.is_builtin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteParam(p)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                            title="Delete custom parameter"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Add Custom Parameter */}
        <form
          onSubmit={handleCreateParam}
          className="mt-5 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-4"
        >
          <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-cyan-400">
            Add Custom Parameter
          </div>
          <div className="grid gap-3 sm:grid-cols-6">
            <input
              type="text"
              required
              placeholder="Name (e.g. Strontium)"
              value={newParam.name}
              onChange={(e) => setNewParam((p) => ({ ...p, name: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500 sm:col-span-2"
            />
            <input
              type="text"
              placeholder="Unit (e.g. ppm)"
              value={newParam.unit}
              onChange={(e) => setNewParam((p) => ({ ...p, unit: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
            />
            <input
              type="number"
              step="any"
              placeholder="Target Min"
              value={newParam.target_min}
              onChange={(e) => setNewParam((p) => ({ ...p, target_min: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
            />
            <input
              type="number"
              step="any"
              placeholder="Target Max"
              value={newParam.target_max}
              onChange={(e) => setNewParam((p) => ({ ...p, target_max: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
            />
            <div className="flex items-center gap-2">
              <select
                value={newParam.color}
                onChange={(e) => setNewParam((p) => ({ ...p, color: e.target.value }))}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
                style={{ color: newParam.color }}
              >
                {PRESET_COLORS.map((c) => (
                  <option key={c} value={c}>
                    ● {c}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-cyan-500"
              >
                <Plus className="h-4 w-4" />
                Add
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* AI / MCP & API Integration */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <h2 className="text-base font-semibold text-white">AI MCP & REST API Endpoints</h2>
        <p className="mb-4 text-xs text-slate-400">
          Connect any AI assistant (Claude Desktop, Cursor, Antigravity, etc.) or automation script directly to your Synology container.
        </p>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                MCP Client Config (Streamable HTTP)
              </span>
              <button
                type="button"
                onClick={() => copyText('mcp', mcpConfigSnippet)}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
              >
                {copiedId === 'mcp' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto text-xs text-slate-300">{mcpConfigSnippet}</pre>
            <div className="mt-3 space-y-1 text-[11px] text-slate-400">
              <div>
                Legacy SSE endpoint: <code className="text-cyan-300">{origin}/mcp/sse</code>
              </div>
              <div>
                Tools: <code>get_tank_summary</code>, <code>log_parameters</code>,{' '}
                <code>get_parameter_history</code>, <code>configure_parameter</code>,{' '}
                <code>list_maintenance_tasks</code>, <code>complete_maintenance_task</code>,{' '}
                <code>list_dosing_channels</code>, <code>set_dosing_channel</code>,{' '}
                <code>list_livestock</code>, <code>add_livestock</code>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                REST API Example (Partial Update)
              </span>
              <button
                type="button"
                onClick={() => copyText('curl', curlSnippet)}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
              >
                {copiedId === 'curl' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto text-xs text-slate-300">{curlSnippet}</pre>
            <div className="mt-3 space-y-1 text-[11px] text-slate-400">
              <div>
                Summary: <code className="text-cyan-300">GET {origin}/api/summary</code>
              </div>
              <div>
                History: <code className="text-cyan-300">GET {origin}/api/history?days=30</code>
              </div>
              <div>
                OpenAPI Spec:{' '}
                <a
                  href="/api/openapi.json"
                  target="_blank"
                  rel="noreferrer"
                  className="text-cyan-300 underline"
                >
                  {origin}/api/openapi.json
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
