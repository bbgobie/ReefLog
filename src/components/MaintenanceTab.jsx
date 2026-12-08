import { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Plus, Trash2, Wrench } from 'lucide-react';
import { api } from '../api.js';
import { formatFullDateTime, formatRelativeTime, toLocalDateTimeInput } from '../utils/format.js';

const CATEGORIES = [
  { value: 'water_change', label: 'Water Change' },
  { value: 'filtration', label: 'Filtration / Media' },
  { value: 'equipment', label: 'Equipment / Cleaning' },
  { value: 'testing', label: 'Testing / Calibration' },
  { value: 'general', label: 'General' },
];

const TASK_STATUS_META = {
  overdue: { label: 'Overdue', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  due_soon: { label: 'Due Soon', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  ok: { label: 'Scheduled', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  unscheduled: { label: 'As Needed', cls: 'bg-slate-700/40 text-slate-300 border-slate-600/40' },
};

export function MaintenanceTab({ refreshToken, onDataChanged }) {
  const [tasks, setTasks] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [completingTask, setCompletingTask] = useState(null);
  const [completeForm, setCompleteForm] = useState({
    completed_at: toLocalDateTimeInput(),
    details: '',
    notes: '',
  });
  const [newTask, setNewTask] = useState({
    title: '',
    category: 'water_change',
    interval_days: '7',
    show_on_charts: true,
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [tRes, lRes] = await Promise.all([
        api.getMaintenanceTasks(false),
        api.getMaintenanceLogs(100),
      ]);
      setTasks(tRes.tasks || []);
      setLogs(lRes.logs || []);
    } catch (err) {
      setError(err.message || 'Failed to load maintenance data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshToken]);

  const handleCreateTask = async (e) => {
    e.preventDefault();
    if (!newTask.title.trim()) return;
    try {
      await api.createMaintenanceTask({
        title: newTask.title.trim(),
        category: newTask.category,
        interval_days: newTask.interval_days ? Number(newTask.interval_days) : null,
        show_on_charts: newTask.show_on_charts,
        notes: newTask.notes.trim() || null,
      });
      setNewTask({
        title: '',
        category: 'water_change',
        interval_days: '7',
        show_on_charts: true,
        notes: '',
      });
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const openComplete = (task) => {
    setCompletingTask(task);
    setCompleteForm({
      completed_at: toLocalDateTimeInput(),
      details: '',
      notes: '',
    });
  };

  const submitComplete = async (e) => {
    e.preventDefault();
    if (!completingTask) return;
    try {
      await api.completeMaintenanceTask(completingTask.id, {
        completed_at: new Date(completeForm.completed_at).toISOString(),
        details: completeForm.details.trim() || null,
        notes: completeForm.notes.trim() || null,
      });
      setCompletingTask(null);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteTask = async (id) => {
    if (!window.confirm('Delete this maintenance reminder?')) return;
    try {
      await api.deleteMaintenanceTask(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteLog = async (id) => {
    if (!window.confirm('Delete this maintenance log entry?')) return;
    try {
      await api.deleteMaintenanceLog(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleChartVisibility = async (task) => {
    try {
      await api.updateMaintenanceTask(task.id, { show_on_charts: !task.show_on_charts });
      await load();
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

      {/* Scheduled Reminders */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <CalendarClock className="h-4 w-4 text-cyan-400" />
              Maintenance Tasks & Reminders
            </h2>
            <p className="text-xs text-slate-400">
              Complete tasks in one click to advance their next due date and optionally drop an event marker on your charts.
            </p>
          </div>
        </div>

        {loading && tasks.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">Loading tasks...</div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {tasks.map((task) => {
              const meta = TASK_STATUS_META[task.status] || TASK_STATUS_META.unscheduled;
              return (
                <div
                  key={task.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-white">{task.title}</h3>
                        <span className="text-[11px] uppercase tracking-wider text-slate-400">
                          {task.interval_days ? `Every ${task.interval_days} days` : 'One-off'}
                        </span>
                      </div>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.cls}`}
                      >
                        {meta.label}
                      </span>
                    </div>

                    {task.notes && (
                      <p className="mt-2 text-xs text-slate-400">{task.notes}</p>
                    )}

                    <div className="mt-3 space-y-1 text-xs text-slate-400">
                      <div>
                        Next due:{' '}
                        <span className="text-slate-200">
                          {task.next_due_at ? formatFullDateTime(task.next_due_at) : 'Unscheduled'}
                        </span>
                        {task.days_until_due !== null && (
                          <span className="ml-1 text-slate-500">
                            (
                            {task.days_until_due < 0
                              ? `${Math.abs(task.days_until_due)}d overdue`
                              : task.days_until_due === 0
                                ? 'today'
                                : `in ${task.days_until_due}d`}
                            )
                          </span>
                        )}
                      </div>
                      <div>
                        Last done:{' '}
                        <span className="text-slate-300">
                          {task.last_completed_at
                            ? formatRelativeTime(task.last_completed_at)
                            : 'Never'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3">
                    <button
                      type="button"
                      onClick={() => toggleChartVisibility(task)}
                      className={`text-[11px] font-medium ${
                        task.show_on_charts ? 'text-cyan-400' : 'text-slate-500'
                      }`}
                    >
                      {task.show_on_charts ? '● Shown on charts' : '○ Hidden from charts'}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDeleteTask(task.id)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Delete task"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openComplete(task)}
                        className="inline-flex items-center gap-1 rounded-lg bg-cyan-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Complete
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Add Task Form */}
        <form
          onSubmit={handleCreateTask}
          className="mt-5 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-4"
        >
          <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-cyan-400">
            Add Maintenance Reminder
          </div>
          <div className="grid gap-3 sm:grid-cols-6">
            <input
              type="text"
              required
              placeholder="Task (e.g. Clean Return Pump)"
              value={newTask.title}
              onChange={(e) => setNewTask((t) => ({ ...t, title: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500 sm:col-span-2"
            />
            <select
              value={newTask.category}
              onChange={(e) => setNewTask((t) => ({ ...t, category: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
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
              placeholder="Every X days"
              value={newTask.interval_days}
              onChange={(e) => setNewTask((t) => ({ ...t, interval_days: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500"
            />
            <input
              type="text"
              placeholder="Notes (optional)"
              value={newTask.notes}
              onChange={(e) => setNewTask((t) => ({ ...t, notes: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder-slate-500"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-cyan-500"
            >
              <Plus className="h-4 w-4" />
              Add Task
            </button>
          </div>
        </form>
      </section>

      {/* Maintenance History */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-white">
          <Wrench className="h-4 w-4 text-cyan-400" />
          Maintenance History
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Completed</th>
                <th className="px-3 py-2.5">Task</th>
                <th className="px-3 py-2.5">Details</th>
                <th className="px-3 py-2.5">Notes</th>
                <th className="px-3 py-2.5">Source</th>
                <th className="px-3 py-2.5 text-right">Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-slate-400">
                    No completed maintenance logged yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/30">
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-300">
                      {formatFullDateTime(log.completed_at)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium text-white">
                      {log.title}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-cyan-300">
                      {log.details || <span className="text-slate-600">—</span>}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-300">
                      {log.notes || <span className="text-slate-600">—</span>}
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

      {/* Complete Task Modal */}
      {completingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={submitComplete}
            className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl"
          >
            <h3 className="text-lg font-semibold text-white">
              Complete: {completingTask.title}
            </h3>
            <p className="mb-4 text-xs text-slate-400">
              Logs this event on your timeline and resets the reminder schedule.
            </p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Date & Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={completeForm.completed_at}
                  onChange={(e) =>
                    setCompleteForm((f) => ({ ...f, completed_at: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Details (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 15% (15 gal)"
                  value={completeForm.details}
                  onChange={(e) =>
                    setCompleteForm((f) => ({ ...f, details: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Notes (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Vacuumed sandbed, matched 1.025 SG"
                  value={completeForm.notes}
                  onChange={(e) =>
                    setCompleteForm((f) => ({ ...f, notes: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompletingTask(null)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-500"
              >
                Save Completion
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
