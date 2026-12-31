import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Droplets,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { api } from '../api.js';
import { formatShortDateTime, formatValue } from '../utils/format.js';

const ANNOTATION_META = {
  dosing: { color: '#c084fc', label: 'Dose Change' },
  water_change: { color: '#38bdf8', label: 'Water Change' },
  livestock: { color: '#fbbf24', label: 'Livestock' },
};

function DosingTrendSvg({ item }) {
  const { parameter, trend_readings = [], annotations = [], window_start, recommendation } = item;
  const [hoveredAnn, setHoveredAnn] = useState(null);

  const width = 420;
  const height = 128;
  const pad = { top: 18, right: 12, bottom: 22, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const chart = useMemo(() => {
    const pts = trend_readings.map((r) => ({
      ...r,
      ts: new Date(r.measured_at).getTime(),
    }));
    const anns = annotations.map((a) => ({
      ...a,
      ts: new Date(a.occurred_at).getTime(),
    }));

    const yVals = pts.map((p) => p.value);
    if (parameter?.target_min !== null && parameter?.target_min !== undefined) {
      yVals.push(Number(parameter.target_min));
    }
    if (parameter?.target_max !== null && parameter?.target_max !== undefined) {
      yVals.push(Number(parameter.target_max));
    }

    let rawMin = yVals.length ? Math.min(...yVals) : 0;
    let rawMax = yVals.length ? Math.max(...yVals) : 10;
    if (rawMin === rawMax) {
      const bump = Math.max(Math.abs(rawMin) * 0.08, Number(parameter?.step) * 3 || 1);
      rawMin -= bump;
      rawMax += bump;
    }
    const span = rawMax - rawMin;
    const yMin = rawMin - span * 0.14;
    const yMax = rawMax + span * 0.14;

    const allTs = [...pts.map((p) => p.ts), ...anns.map((a) => a.ts)];
    let tMin = allTs.length ? Math.min(...allTs) : Date.now() - 7 * 86400_000;
    let tMax = allTs.length ? Math.max(...allTs) : Date.now();
    if (tMin === tMax) {
      tMin -= 12 * 3600_000;
      tMax += 12 * 3600_000;
    } else {
      const tPad = (tMax - tMin) * 0.05;
      tMin -= tPad;
      tMax += tPad;
    }

    const mapX = (ts) => pad.left + ((ts - tMin) / (tMax - tMin)) * plotW;
    const mapY = (val) => pad.top + plotH - ((val - yMin) / (yMax - yMin)) * plotH;

    const windowStartTs = window_start ? new Date(window_start).getTime() : 0;
    const mappedPts = pts.map((p) => ({
      ...p,
      x: mapX(p.ts),
      y: mapY(p.value),
      inWindow: p.ts >= windowStartTs,
    }));

    const mappedAnns = anns
      .filter((a) => a.ts >= tMin && a.ts <= tMax)
      .map((a) => ({
        ...a,
        x: mapX(a.ts),
      }));

    const linePath = mappedPts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');

    let trendCoords = null;
    if (recommendation?.trend_line) {
      const tl = recommendation.trend_line;
      trendCoords = {
        x1: mapX(new Date(tl.start_at).getTime()),
        y1: mapY(tl.start_value),
        x2: mapX(new Date(tl.end_at).getTime()),
        y2: mapY(tl.end_value),
      };
    }

    const hasMin = parameter?.target_min !== null && parameter?.target_min !== undefined;
    const hasMax = parameter?.target_max !== null && parameter?.target_max !== undefined;
    const targetTopY = hasMax ? mapY(Number(parameter.target_max)) : pad.top;
    const targetBottomY = hasMin ? mapY(Number(parameter.target_min)) : pad.top + plotH;

    return {
      mappedPts,
      mappedAnns,
      linePath,
      trendCoords,
      hasMin,
      hasMax,
      targetTopY,
      targetBottomY,
      yMin,
      yMax,
      tMin,
      tMax,
    };
  }, [trend_readings, annotations, parameter, window_start, recommendation, plotW, plotH]);

  if (trend_readings.length === 0 && annotations.length === 0) {
    return null;
  }

  const decimals = parameter?.decimals ?? 1;

  return (
    <div className="relative mt-3 rounded-xl border border-slate-800/80 bg-slate-950/70 p-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-32 w-full overflow-visible">
        {(chart.hasMin || chart.hasMax) && (
          <rect
            x={pad.left}
            y={Math.min(chart.targetTopY, chart.targetBottomY)}
            width={plotW}
            height={Math.max(2, Math.abs(chart.targetBottomY - chart.targetTopY))}
            fill="rgba(16, 185, 129, 0.12)"
          />
        )}
        <text x={pad.left - 5} y={pad.top + 6} textAnchor="end" className="fill-slate-500 text-[9px]">
          {formatValue(chart.yMax, decimals)}
        </text>
        <text
          x={pad.left - 5}
          y={pad.top + plotH}
          textAnchor="end"
          className="fill-slate-500 text-[9px]"
        >
          {formatValue(chart.yMin, decimals)}
        </text>
        <text x={pad.left} y={height - 5} textAnchor="start" className="fill-slate-500 text-[9px]">
          {new Date(chart.tMin).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
        </text>
        <text
          x={width - pad.right}
          y={height - 5}
          textAnchor="end"
          className="fill-slate-500 text-[9px]"
        >
          {new Date(chart.tMax).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
        </text>

        {/* Event Annotations */}
        {chart.mappedAnns.map((ann) => {
          const meta = ANNOTATION_META[ann.type] || ANNOTATION_META.water_change;
          return (
            <g
              key={ann.id}
              onMouseEnter={() => setHoveredAnn(ann)}
              onMouseLeave={() => setHoveredAnn(null)}
              className="cursor-pointer"
            >
              <line
                x1={ann.x}
                x2={ann.x}
                y1={pad.top - 2}
                y2={pad.top + plotH}
                stroke={meta.color}
                strokeOpacity={0.55}
                strokeDasharray="2 2"
                strokeWidth="1"
              />
              <polygon
                points={`${ann.x},${pad.top - 8} ${ann.x + 4},${pad.top - 4} ${ann.x},${pad.top} ${ann.x - 4},${pad.top - 4}`}
                fill={meta.color}
              />
            </g>
          );
        })}

        {/* Reading Polyline */}
        {chart.linePath && (
          <path
            d={chart.linePath}
            fill="none"
            stroke={parameter?.color || '#38bdf8'}
            strokeOpacity="0.45"
            strokeWidth="1.5"
          />
        )}

        {/* Fitted OLS Trend Line */}
        {chart.trendCoords && (
          <line
            x1={chart.trendCoords.x1}
            y1={chart.trendCoords.y1}
            x2={chart.trendCoords.x2}
            y2={chart.trendCoords.y2}
            stroke="#22d3ee"
            strokeWidth="2"
            strokeDasharray="5 3"
          />
        )}

        {/* Points */}
        {chart.mappedPts.map((pt) => (
          <circle
            key={pt.id}
            cx={pt.x}
            cy={pt.y}
            r={pt.inWindow ? 3.5 : 2.2}
            fill={pt.inWindow ? parameter?.color || '#38bdf8' : '#64748b'}
            stroke="#020617"
            strokeWidth="1"
          />
        ))}
      </svg>

      {hoveredAnn && (
        <div className="pointer-events-none absolute right-2 top-2 z-10 max-w-[220px] rounded-lg border border-slate-700 bg-slate-950/95 px-2.5 py-1.5 text-[11px] shadow-lg">
          <div className="font-semibold text-white">{hoveredAnn.title}</div>
          <div className="text-[10px] text-slate-400">
            {formatShortDateTime(hoveredAnn.occurred_at)}
          </div>
          {hoveredAnn.note && <div className="mt-0.5 text-slate-300">{hoveredAnn.note}</div>}
        </div>
      )}

      {annotations.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center gap-3 px-1 text-[10px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="text-sky-400">◆</span> Water change
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="text-violet-400">◆</span> Dose change
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="text-amber-400">◆</span> Livestock
          </span>
        </div>
      )}
    </div>
  );
}

export function DosingRecommendationsSection({
  refreshToken,
  onDataChanged,
  onOpenSettings,
  onOpenDosing,
  compact = false,
}) {
  const [recoverToTarget, setRecoverToTarget] = useState(true);
  const [recoveryDays, setRecoveryDays] = useState(7);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [applyingId, setApplyingId] = useState(null);
  const [error, setError] = useState('');
  const [appliedMsg, setAppliedMsg] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api.getDosingRecommendations({ recoverToTarget, recoveryDays });
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to compute dosing recommendations');
    } finally {
      setLoading(false);
    }
  }, [recoverToTarget, recoveryDays]);

  useEffect(() => {
    load();
  }, [load, refreshToken]);

  const handleApply = async (item) => {
    const rec = item.recommendation;
    if (!rec) return;
    setApplyingId(item.channel.id);
    setError('');
    setAppliedMsg('');
    try {
      const modeLabel = rec.recover_to_target
        ? `hold steady + ${rec.recovery_days}d target recovery`
        : 'hold steady';
      await api.updateDosingChannel(item.channel.id, {
        daily_amount: rec.recommended_dose,
        note: `Applied recommendation (${modeLabel}; drift ${rec.drift_per_day >= 0 ? '+' : ''}${rec.drift_per_day} ${rec.parameter_unit}/day)`,
      });
      setAppliedMsg(
        `Updated ${item.channel.name} to ${rec.recommended_dose} ${item.channel.unit}.`
      );
      await load();
      onDataChanged?.();
    } catch (err) {
      setError(err.message || 'Failed to apply recommendation');
    } finally {
      setApplyingId(null);
    }
  };

  const recommendations = data?.recommendations || [];
  const systemVol = data?.system_volume;

  if (loading && !data) {
    return null;
  }

  if (recommendations.length === 0) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/65 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Sparkles className="h-4 w-4 text-cyan-400" />
            Recommended Doses
          </h2>
          <p className="text-xs text-slate-400">
            Fits parameter drift since your last dose or water change using{' '}
            {systemVol?.net_volume_gal > 0 ? (
              <strong className="text-cyan-300">
                {systemVol.net_volume_gal.toFixed(1)} gal ({systemVol.net_volume_liters.toFixed(0)} L)
              </strong>
            ) : (
              <button
                type="button"
                onClick={onOpenSettings}
                className="font-semibold text-amber-300 underline hover:text-amber-200"
              >
                unset system volume
              </button>
            )}{' '}
            net water volume.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={recoverToTarget}
              onChange={(e) => setRecoverToTarget(e.target.checked)}
              className="rounded border-slate-600 bg-slate-900 text-cyan-500"
            />
            <span>Recover over</span>
            <input
              type="number"
              min={1}
              max={60}
              value={recoveryDays}
              onChange={(e) => setRecoveryDays(Math.max(1, Math.min(60, Number(e.target.value) || 7)))}
              onClick={(e) => e.stopPropagation()}
              className="w-12 rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-center text-xs text-white"
            />
            <span>days</span>
          </label>

          {compact && onOpenDosing && (
            <button
              type="button"
              onClick={onOpenDosing}
              className="text-xs font-medium text-violet-400 hover:text-violet-300"
            >
              Manage catalog & channels →
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}
      {appliedMsg && (
        <div className="mb-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {appliedMsg}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {recommendations.map((item) => {
          const { channel, product, parameter, recommendation: rec } = item;
          const matchesCurrent = rec && Math.abs(rec.recommended_dose - channel.daily_amount) < 0.05;
          return (
            <div
              key={channel.id}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/65 p-4"
            >
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Droplets className="h-4 w-4 text-violet-400" />
                      <h3 className="font-semibold text-white">{channel.name}</h3>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      {product ? (
                        <span>
                          {product.brand ? `${product.brand} ` : ''}
                          {product.name} ({product.potency_per_ml_per_gal}{' '}
                          {parameter?.unit || ''}/mL/gal)
                        </span>
                      ) : (
                        channel.supplement || 'No catalog product selected'
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-400">Current</div>
                    <div className="text-sm font-bold text-slate-200">
                      {channel.daily_amount} {channel.unit}
                    </div>
                  </div>
                </div>

                {product && !product.potency_verified && (
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Potency (~{product.potency_per_ml_per_gal} {parameter?.unit}/mL/gal) should be verified against your bottle label.
                  </div>
                )}

                <DosingTrendSvg item={item} />

                {!item.ready ? (
                  <div className="mt-3 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2.5 text-xs text-slate-400">
                    {item.reason}
                  </div>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">
                          Drift / Day
                        </div>
                        <div
                          className={`mt-0.5 font-semibold ${
                            rec.drift_per_day < 0 ? 'text-amber-300' : 'text-cyan-300'
                          }`}
                        >
                          {rec.drift_per_day >= 0 ? '+' : ''}
                          {rec.drift_per_day} ± {rec.drift_margin} {rec.parameter_unit}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">
                          Hold Steady
                        </div>
                        <div className="mt-0.5 font-semibold text-white">
                          {rec.hold_steady_dose} {channel.unit}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {rec.hold_steady_range[0]}–{rec.hold_steady_range[1]} range
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-cyan-400">
                          {rec.recover_to_target ? `Target (${rec.recovery_days}d)` : 'Recommended'}
                        </div>
                        <div className="mt-0.5 text-base font-bold text-cyan-300">
                          {rec.recommended_dose} {channel.unit}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {rec.recommended_range[0]}–{rec.recommended_range[1]} mL/d
                        </div>
                      </div>
                    </div>

                    {(rec.capped_above_target || rec.capped_label_max) && (
                      <div className="flex flex-wrap gap-2">
                        {rec.capped_above_target && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-200">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            {rec.parameter_name} is above target ({rec.latest_value} &gt; {rec.target_max} {rec.parameter_unit}) — dose increase blocked
                          </span>
                        )}
                        {rec.capped_label_max && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-200">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Capped at label max ({rec.label_max_ml} {channel.unit})
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {item.ready && rec && (
                <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-3">
                  <span className="text-[11px] text-slate-400">
                    {item.reading_count} tests over {item.day_span}d • step {rec.parameter_step}{' '}
                    {rec.parameter_unit}
                  </span>
                  {matchesCurrent ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Dose on target
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={applyingId === channel.id}
                      onClick={() => handleApply(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                    >
                      {channel.daily_amount}
                      <ArrowRight className="h-3.5 w-3.5" />
                      {rec.recommended_dose} {channel.unit} •{' '}
                      {applyingId === channel.id ? 'Applying...' : 'Apply Recommendation'}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
