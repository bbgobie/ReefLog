import { Component, useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CalendarClock,
  Camera,
  CheckCircle2,
  Droplets,
  Fish,
  History,
  KeyRound,
  Plus,
  RefreshCw,
  Settings,
  TrendingDown,
  TrendingUp,
  Waves,
} from 'lucide-react';
import { api, setStoredApiKey } from './api.js';
import { ParameterChart } from './components/ParameterChart.jsx';
import { LogModal } from './components/LogModal.jsx';
import { HistoryTab } from './components/HistoryTab.jsx';
import { MaintenanceTab } from './components/MaintenanceTab.jsx';
import { DosingTab } from './components/DosingTab.jsx';
import { DosingRecommendationsSection } from './components/DosingRecommendationsSection.jsx';
import { LivestockTab } from './components/LivestockTab.jsx';
import { TankPhotosTab } from './components/TankPhotosTab.jsx';
import { SettingsTab } from './components/SettingsTab.jsx';
import {
  formatRelativeTime,
  formatShortDateTime,
  formatTargetRange,
  formatValue,
  STATUS_META,
} from './utils/format.js';

const TIMEFRAMES = [
  { label: '7D', days: 7 },
  { label: '30D', days: 30 },
  { label: '90D', days: 90 },
  { label: '1Y', days: 365 },
  { label: 'All', days: null },
];

const EVENT_FILTERS = [
  { value: 'all', label: 'All Events' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'dosing', label: 'Dosing' },
  { value: 'livestock', label: 'Livestock' },
  { value: 'tank_photo', label: 'Tank Shots' },
  { value: 'none', label: 'Off' },
];

class TabErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-200">
          <div className="font-semibold text-white">Something went wrong rendering this view</div>
          <p className="mt-1 text-xs text-rose-300">
            {this.state.error.message || 'Unexpected rendering error'}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="mt-3 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500/30"
          >
            Retry View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [days, setDays] = useState(30);
  const [chartFilter, setChartFilter] = useState('');
  const [eventFilter, setEventFilter] = useState('all');
  const [summary, setSummary] = useState(null);
  const [history, setHistory] = useState(null);
  const [allParameters, setAllParameters] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [dosingChannels, setDosingChannels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [needsAuth, setNeedsAuth] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [logOpen, setLogOpen] = useState(false);
  const [logFocusKey, setLogFocusKey] = useState(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [sumData, histData, paramsData, tasksData, dosingData] = await Promise.all([
        api.getSummary(),
        api.getHistory({ days: days || undefined }),
        api.getParameters(false),
        api.getMaintenanceTasks(true),
        api.getDosingChannels(),
      ]);
      setSummary(sumData);
      setHistory(histData);
      setAllParameters(paramsData.parameters || []);
      setTasks(tasksData.tasks || []);
      setDosingChannels((dosingData.channels || []).filter((c) => c.active));
      setNeedsAuth(false);
    } catch (err) {
      if (err.status === 401) {
        setNeedsAuth(true);
      } else {
        setError(err.message || 'Failed to load ReefLog data');
      }
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshToken]);

  const triggerRefresh = () => {
    setRefreshToken((n) => n + 1);
  };

  const openLogModal = (focusKey = null) => {
    setLogFocusKey(focusKey);
    setLogOpen(true);
  };

  const handleQuickCompleteTask = async (taskId) => {
    try {
      await api.completeMaintenanceTask(taskId, {});
      triggerRefresh();
    } catch (err) {
      setError(err.message || 'Failed to complete maintenance task');
    }
  };

  const handleAuthSubmit = (e) => {
    e.preventDefault();
    setStoredApiKey(apiKeyInput.trim());
    setLoading(true);
    triggerRefresh();
  };

  if (needsAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <form
          onSubmit={handleAuthSubmit}
          className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl"
        >
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-white">ReefLog API Key Required</h1>
              <p className="text-xs text-slate-400">
                This server is protected by REEFLOG_API_KEY.
              </p>
            </div>
          </div>
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="Enter API key"
            required
            className="mb-4 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-cyan-600 py-2 text-sm font-semibold text-white hover:bg-cyan-500"
          >
            Unlock Dashboard
          </button>
        </form>
      </div>
    );
  }

  const tankName = summary?.tank?.tank_name || 'My Reef Tank';
  const sysVol = summary?.system_volume;
  const tankVolume =
    summary?.tank?.tank_volume ||
    (sysVol?.net_volume > 0 ? `${sysVol.net_volume} ${sysVol.unit}` : '');
  const trackedCards = summary?.parameters || [];
  const withReadings = trackedCards.filter((item) => item.status !== 'no_data');
  const inRangeCount = withReadings.filter((item) => item.status === 'in_range').length;

  const dueTaskCount = tasks.filter(
    (t) => t.status === 'overdue' || t.status === 'due_soon'
  ).length;

  const filteredSeries = (history?.series || []).filter(
    (s) => !chartFilter || s.parameter.key === chartFilter
  );

  const visibleEvents = (history?.events || []).filter((ev) => {
    if (eventFilter === 'none') return false;
    if (eventFilter === 'all') return true;
    return ev.type === eventFilter;
  });

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: Activity },
    { id: 'history', label: 'History', icon: History },
    {
      id: 'maintenance',
      label: 'Maintenance',
      icon: CalendarClock,
      badge: dueTaskCount > 0 ? dueTaskCount : null,
    },
    { id: 'dosing', label: 'Dosing', icon: Droplets },
    { id: 'livestock', label: 'Livestock', icon: Fish },
    { id: 'photos', label: 'Tank Photos', icon: Camera },
    { id: 'settings', label: 'Settings & AI', icon: Settings },
  ];

  return (
    <div className="min-h-screen pb-14">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#050c17]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/20">
              <Waves className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">ReefLog</h1>
                <span className="text-slate-600">/</span>
                <span className="text-sm font-medium text-cyan-300">{tankName}</span>
                {tankVolume && (
                  <span className="hidden rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-400 sm:inline">
                    {tankVolume}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                {withReadings.length > 0 ? (
                  <span className="text-emerald-400">
                    {inRangeCount}/{withReadings.length} measured in target range
                  </span>
                ) : (
                  <span>Ready to log your first water test</span>
                )}
                {summary?.last_measured_at && (
                  <>
                    <span>•</span>
                    <span>Last test {formatRelativeTime(summary.last_measured_at)}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <nav className="flex flex-wrap items-center rounded-xl border border-slate-800 bg-slate-900/80 p-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      activeTab === item.id
                        ? 'bg-slate-800 text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                    {item.badge && (
                      <span className="rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-bold text-amber-300">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={triggerRefresh}
              title="Refresh data"
              className="rounded-xl border border-slate-800 bg-slate-900/80 p-2 text-slate-400 hover:text-white"
            >
              <RefreshCw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => openLogModal(null)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 transition hover:brightness-110 sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              Log Parameters
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <TabErrorBoundary resetKey={activeTab}>
        {error && (
          <div className="mb-5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            {error}
          </div>
        )}

        {loading && !summary ? (
          <div className="py-20 text-center text-slate-400">Loading reef parameters...</div>
        ) : activeTab === 'dashboard' ? (
          <div className="space-y-8">
            {/* Parameter Status Cards */}
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                  Latest Readings ({trackedCards.length} Tracked)
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                >
                  Configure parameters & targets →
                </button>
              </div>

              {trackedCards.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
                  No tracked parameters enabled. Enable parameters in Settings & AI.
                </div>
              ) : (
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
                  {trackedCards.map(({ parameter, latest_reading, delta, status }) => {
                    const meta = STATUS_META[status] || STATUS_META.no_data;
                    return (
                      <div
                        key={parameter.key}
                        className="group relative flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-900/65 p-4 shadow-md transition hover:border-slate-700"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: parameter.color }}
                              />
                              <span className="text-sm font-semibold text-white">
                                {parameter.name}
                              </span>
                            </div>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </div>

                          <div className="mt-3 flex items-baseline gap-2">
                            <span className="text-3xl font-bold tracking-tight text-white">
                              {latest_reading
                                ? formatValue(latest_reading.value, parameter.decimals)
                                : '—'}
                            </span>
                            {parameter.unit && (
                              <span className="text-xs font-medium text-slate-400">
                                {parameter.unit}
                              </span>
                            )}
                            {delta !== null && delta !== 0 && (
                              <span
                                className={`ml-auto inline-flex items-center gap-0.5 text-xs font-medium ${
                                  delta > 0 ? 'text-cyan-400' : 'text-amber-300'
                                }`}
                              >
                                {delta > 0 ? (
                                  <TrendingUp className="h-3.5 w-3.5" />
                                ) : (
                                  <TrendingDown className="h-3.5 w-3.5" />
                                )}
                                {delta > 0 ? '+' : ''}
                                {formatValue(delta, parameter.decimals)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-[11px] text-slate-400">
                          <div>
                            <div>Target: {formatTargetRange(parameter)}</div>
                            <div className="text-slate-500">
                              {latest_reading
                                ? formatShortDateTime(latest_reading.measured_at)
                                : 'No reading yet'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openLogModal(parameter.key)}
                            className="rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-cyan-500/60 hover:text-cyan-300"
                          >
                            + Log
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Quick Maintenance & Active Doser Summary */}
            <section className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <CalendarClock className="h-4 w-4 text-cyan-400" />
                    Upcoming Maintenance
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('maintenance')}
                    className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                  >
                    Manage tasks →
                  </button>
                </div>
                {tasks.length === 0 ? (
                  <div className="text-xs text-slate-500">No active maintenance tasks.</div>
                ) : (
                  <div className="space-y-2">
                    {tasks.slice(0, 3).map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-sm font-medium text-white">
                            {t.title}
                            {t.status === 'overdue' && (
                              <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                                Overdue
                              </span>
                            )}
                            {t.status === 'due_soon' && (
                              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                Due Soon
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {t.days_until_due !== null
                              ? t.days_until_due < 0
                                ? `${Math.abs(t.days_until_due)}d overdue`
                                : t.days_until_due === 0
                                  ? 'Due today'
                                  : `Due in ${t.days_until_due}d`
                              : 'Unscheduled'}
                            {t.last_completed_at &&
                              ` • Last ${formatRelativeTime(t.last_completed_at)}`}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleQuickCompleteTask(t.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-cyan-300 hover:border-cyan-500/60 hover:text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Done
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Droplets className="h-4 w-4 text-violet-400" />
                    Automated Dosing Settings
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('dosing')}
                    className="text-xs font-medium text-violet-400 hover:text-violet-300"
                  >
                    Adjust dosers →
                  </button>
                </div>
                {dosingChannels.length === 0 ? (
                  <div className="flex items-center justify-between rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-3 py-4 text-xs text-slate-400">
                    <span>No doser channels added yet.</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('dosing')}
                      className="font-medium text-violet-400 hover:text-violet-300"
                    >
                      + Add doser channel
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {dosingChannels.map((ch) => (
                      <div
                        key={ch.id}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2"
                      >
                        <div>
                          <div className="text-sm font-medium text-white">{ch.name}</div>
                          <div className="text-[11px] text-slate-400">
                            {ch.supplement || ch.parameter_key || 'Automated'}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold text-violet-300">
                            {ch.daily_amount} {ch.unit}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Recommended Doses */}
            <DosingRecommendationsSection
              compact
              refreshToken={refreshToken}
              onDataChanged={triggerRefresh}
              onOpenSettings={() => setActiveTab('settings')}
              onOpenDosing={() => setActiveTab('dosing')}
            />

            {/* Charts Section */}
            <section>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                    Parameter Trends & Target Ranges
                  </h2>
                  {eventFilter !== 'none' && (
                    <div className="hidden items-center gap-3 text-[11px] text-slate-400 sm:flex">
                      <span className="inline-flex items-center gap-1">
                        <span className="text-sky-400">◆</span> Maintenance
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="text-violet-400">◆</span> Dosing Change
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="text-amber-400">◆</span> Livestock
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="text-emerald-400">◆</span> Tank Shot
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={eventFilter}
                    onChange={(e) => setEventFilter(e.target.value)}
                    title="Filter event markers on charts"
                    className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                  >
                    {EVENT_FILTERS.map((ef) => (
                      <option key={ef.value} value={ef.value}>
                        Markers: {ef.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={chartFilter}
                    onChange={(e) => setChartFilter(e.target.value)}
                    className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="">All Tracked Charts</option>
                    {trackedCards.map(({ parameter }) => (
                      <option key={parameter.key} value={parameter.key}>
                        {parameter.name}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center rounded-xl border border-slate-800 bg-slate-900 p-0.5">
                    {TIMEFRAMES.map((tf) => (
                      <button
                        key={tf.label}
                        type="button"
                        onClick={() => setDays(tf.days)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          days === tf.days
                            ? 'bg-cyan-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {tf.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div
                className={`grid gap-4 ${
                  chartFilter ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'
                }`}
              >
                {filteredSeries.map((item) => (
                  <ParameterChart
                    key={item.parameter.key}
                    item={item}
                    events={visibleEvents}
                    onQuickLog={openLogModal}
                  />
                ))}
              </div>
            </section>
          </div>
        ) : activeTab === 'history' ? (
          <HistoryTab
            parameters={allParameters}
            refreshToken={refreshToken}
            onDataChanged={triggerRefresh}
          />
        ) : activeTab === 'maintenance' ? (
          <MaintenanceTab refreshToken={refreshToken} onDataChanged={triggerRefresh} />
        ) : activeTab === 'dosing' ? (
          <DosingTab
            parameters={allParameters}
            refreshToken={refreshToken}
            onDataChanged={triggerRefresh}
            onOpenSettings={() => setActiveTab('settings')}
          />
        ) : activeTab === 'livestock' ? (
          <LivestockTab refreshToken={refreshToken} onDataChanged={triggerRefresh} />
        ) : activeTab === 'photos' ? (
          <TankPhotosTab
            tankName={tankName}
            refreshToken={refreshToken}
            onDataChanged={triggerRefresh}
          />
        ) : (
          <SettingsTab
            settings={summary?.tank || {}}
            parameters={allParameters}
            onDataChanged={triggerRefresh}
          />
        )}
        </TabErrorBoundary>
      </main>

      <LogModal
        open={logOpen}
        parameters={allParameters}
        focusKey={logFocusKey}
        onClose={() => setLogOpen(false)}
        onSaved={triggerRefresh}
      />
    </div>
  );
}
