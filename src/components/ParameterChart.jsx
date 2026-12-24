import { useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { formatShortDateTime, formatTargetRange, formatValue, STATUS_META } from '../utils/format.js';

const EVENT_COLORS = {
  maintenance: { color: '#38bdf8', label: 'Maintenance' },
  dosing: { color: '#c084fc', label: 'Dosing Change' },
  livestock: { color: '#fbbf24', label: 'Livestock' },
  tank_photo: { color: '#34d399', label: 'Full Tank Shot' },
};

export function ParameterChart({ item, events = [], onQuickLog }) {
  const { parameter, stats, readings } = item;
  const svgRef = useRef(null);
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [hoveredEventId, setHoveredEventId] = useState(null);

  const width = 620;
  const height = 228;
  const pad = { top: 24, right: 20, bottom: 34, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const relevantEvents = useMemo(() => {
    return events.filter((ev) => {
      if (ev.type === 'dosing' && ev.parameter_key && ev.parameter_key !== parameter.key) {
        return false;
      }
      return true;
    });
  }, [events, parameter.key]);

  const chartData = useMemo(() => {
    const pts = readings.map((r) => ({
      ...r,
      ts: new Date(r.measured_at).getTime(),
    }));

    const evPts = relevantEvents.map((ev) => ({
      ...ev,
      ts: new Date(ev.occurred_at).getTime(),
    }));

    // Compute Y domain spanning both readings and target range
    const yValues = pts.map((p) => p.value);
    if (parameter.target_min !== null && parameter.target_min !== undefined) {
      yValues.push(parameter.target_min);
    }
    if (parameter.target_max !== null && parameter.target_max !== undefined) {
      yValues.push(parameter.target_max);
    }

    let rawMin = yValues.length > 0 ? Math.min(...yValues) : 0;
    let rawMax = yValues.length > 0 ? Math.max(...yValues) : 10;

    if (rawMin === rawMax) {
      const bump = Math.max(Math.abs(rawMin) * 0.1, parameter.step * 4 || 1);
      rawMin = rawMin === 0 ? 0 : rawMin - bump;
      rawMax = rawMax + bump;
    }

    const span = rawMax - rawMin;
    const yMin = rawMin === 0 && parameter.target_min === 0 ? 0 : rawMin - span * 0.16;
    const yMax = rawMax + span * 0.16;

    // Compute X domain spanning readings (and events if no readings)
    const allTs = [...pts.map((p) => p.ts), ...evPts.map((e) => e.ts)];
    let tMin;
    let tMax;
    if (allTs.length === 0) {
      tMax = Date.now();
      tMin = tMax - 7 * 86400_000;
    } else if (allTs.length === 1) {
      tMin = allTs[0] - 12 * 3600_000;
      tMax = allTs[0] + 12 * 3600_000;
    } else {
      tMin = Math.min(...allTs);
      tMax = Math.max(...allTs);
      if (tMin === tMax) {
        tMin -= 3600_000;
        tMax += 3600_000;
      } else {
        const tPad = (tMax - tMin) * 0.04;
        tMin -= tPad;
        tMax += tPad;
      }
    }

    const mapX = (ts) => pad.left + ((ts - tMin) / (tMax - tMin)) * plotW;
    const mapY = (val) => pad.top + plotH - ((val - yMin) / (yMax - yMin)) * plotH;

    const mapped = pts.map((p) => ({
      ...p,
      x: mapX(p.ts),
      y: mapY(p.value),
    }));

    const mappedEvents = evPts
      .filter((ev) => ev.ts >= tMin && ev.ts <= tMax)
      .map((ev) => ({
        ...ev,
        x: mapX(ev.ts),
      }));

    const linePath = mapped
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');

    const areaPath =
      mapped.length > 1
        ? `${linePath} L ${mapped[mapped.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${mapped[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
        : '';

    const yTicks = Array.from({ length: 4 }, (_, i) => {
      const val = yMin + ((yMax - yMin) * i) / 3;
      return { val, y: mapY(val) };
    });

    const sameDay = tMax - tMin < 36 * 3600_000;
    const xTicks = Array.from({ length: 5 }, (_, i) => {
      const ts = tMin + ((tMax - tMin) * i) / 4;
      const d = new Date(ts);
      const label = sameDay
        ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
        : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      return { ts, x: mapX(ts), label };
    });

    const hasMin = parameter.target_min !== null && parameter.target_min !== undefined;
    const hasMax = parameter.target_max !== null && parameter.target_max !== undefined;
    const targetTopY = hasMax ? mapY(parameter.target_max) : pad.top;
    const targetBottomY = hasMin ? mapY(parameter.target_min) : pad.top + plotH;

    return {
      mapped,
      mappedEvents,
      linePath,
      areaPath,
      yTicks,
      xTicks,
      hasMin,
      hasMax,
      targetTopY,
      targetBottomY,
    };
  }, [readings, relevantEvents, parameter, plotW, plotH, pad.left, pad.top]);

  const handlePointerMove = (e) => {
    if (!svgRef.current) return;
    if (chartData.mapped.length === 0 && chartData.mappedEvents.length === 0) return;

    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const relY = ((e.clientY - rect.top) / rect.height) * height;

    // Prioritize event marker if pointer is near top marker row or closer to an event line when no readings
    let bestEvent = null;
    let bestEvDist = Infinity;
    for (const ev of chartData.mappedEvents) {
      const dist = Math.abs(ev.x - relX);
      if (dist < bestEvDist) {
        bestEvDist = dist;
        bestEvent = ev;
      }
    }

    if (
      bestEvent &&
      ((relY <= pad.top + 16 && bestEvDist <= 14) || chartData.mapped.length === 0)
    ) {
      setHoveredEventId(bestEvent.id);
      setHoveredIdx(null);
      return;
    }

    if (chartData.mapped.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < chartData.mapped.length; i += 1) {
        const dist = Math.abs(chartData.mapped[i].x - relX);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      setHoveredIdx(bestIdx);
      setHoveredEventId(null);
    }
  };

  const hovered = hoveredIdx !== null ? chartData.mapped[hoveredIdx] : null;
  const hoveredEvent = hoveredEventId
    ? chartData.mappedEvents.find((ev) => ev.id === hoveredEventId) || null
    : null;
  const latestStatus = STATUS_META[stats.latest_status] || STATUS_META.no_data;
  const gradId = `area-${parameter.key}`;

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/65 p-4 shadow-lg backdrop-blur-sm transition hover:border-slate-700/90">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: parameter.color }}
            />
            <h3 className="text-base font-semibold text-white">{parameter.name}</h3>
            <span className="text-xs text-slate-400">
              Target: {formatTargetRange(parameter)}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
            {stats.count > 0 ? (
              <>
                <span>
                  Latest:{' '}
                  <strong className="text-slate-100">
                    {formatValue(stats.latest_value, parameter.decimals)} {parameter.unit}
                  </strong>
                </span>
                <span>Min: {formatValue(stats.min, parameter.decimals)}</span>
                <span>Avg: {formatValue(stats.avg, parameter.decimals)}</span>
                <span>Max: {formatValue(stats.max, parameter.decimals)}</span>
                {stats.in_range_percent !== null && (
                  <span className="text-emerald-400">{stats.in_range_percent}% in range</span>
                )}
              </>
            ) : (
              <span>No readings in selected timeframe</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${latestStatus.badgeClass}`}
          >
            {latestStatus.label}
          </span>
          {onQuickLog && (
            <button
              type="button"
              onClick={() => onQuickLog(parameter.key)}
              title={`Log ${parameter.name}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300"
            >
              <Plus className="h-3.5 w-3.5" />
              Log
            </button>
          )}
        </div>
      </div>

      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full select-none overflow-visible"
          onMouseMove={handlePointerMove}
          onMouseLeave={() => {
            setHoveredIdx(null);
            setHoveredEventId(null);
          }}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={parameter.color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={parameter.color} stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid Lines */}
          {chartData.yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={tick.y}
                y2={tick.y}
                stroke="rgba(148, 163, 184, 0.12)"
                strokeWidth="1"
              />
              <text
                x={pad.left - 8}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[11px]"
              >
                {formatValue(tick.val, parameter.decimals)}
              </text>
            </g>
          ))}

          {/* Target Range Shaded Band */}
          {(chartData.hasMin || chartData.hasMax) && (
            <rect
              x={pad.left}
              y={Math.min(chartData.targetTopY, chartData.targetBottomY)}
              width={plotW}
              height={Math.max(2, Math.abs(chartData.targetBottomY - chartData.targetTopY))}
              fill="rgba(16, 185, 129, 0.11)"
            />
          )}

          {/* Target Min & Max Reference Lines */}
          {chartData.hasMax && (
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={chartData.targetTopY}
              y2={chartData.targetTopY}
              stroke="rgba(16, 185, 129, 0.55)"
              strokeDasharray="4 4"
              strokeWidth="1.25"
            />
          )}
          {chartData.hasMin && parameter.target_min !== parameter.target_max && (
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={chartData.targetBottomY}
              y2={chartData.targetBottomY}
              stroke="rgba(16, 185, 129, 0.55)"
              strokeDasharray="4 4"
              strokeWidth="1.25"
            />
          )}

          {/* Timeline Event Markers */}
          {chartData.mappedEvents.map((ev) => {
            const evMeta = EVENT_COLORS[ev.type] || EVENT_COLORS.maintenance;
            const isSelected = hoveredEventId === ev.id;
            return (
              <g key={ev.id}>
                <line
                  x1={ev.x}
                  x2={ev.x}
                  y1={pad.top - 4}
                  y2={pad.top + plotH}
                  stroke={evMeta.color}
                  strokeOpacity={isSelected ? 0.9 : 0.45}
                  strokeDasharray="2 3"
                  strokeWidth={isSelected ? 1.75 : 1.1}
                />
                <polygon
                  points={`${ev.x},${pad.top - 11} ${ev.x + 5},${pad.top - 5} ${ev.x},${pad.top + 1} ${ev.x - 5},${pad.top - 5}`}
                  fill={evMeta.color}
                  stroke="#0f172a"
                  strokeWidth="1"
                  className="cursor-pointer"
                />
              </g>
            );
          })}

          {/* X Axis Date Ticks */}
          {chartData.xTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={tick.x}
                x2={tick.x}
                y1={pad.top + plotH}
                y2={pad.top + plotH + 4}
                stroke="rgba(148, 163, 184, 0.25)"
              />
              <text
                x={tick.x}
                y={height - 10}
                textAnchor="middle"
                className="fill-slate-400 text-[11px]"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* Area & Trend Line */}
          {chartData.areaPath && <path d={chartData.areaPath} fill={`url(#${gradId})`} />}
          {chartData.linePath && (
            <path
              d={chartData.linePath}
              fill="none"
              stroke={parameter.color}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Hover Crosshair */}
          {hovered && (
            <line
              x1={hovered.x}
              x2={hovered.x}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke="rgba(226, 232, 240, 0.35)"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          )}

          {/* Reading Dots */}
          {chartData.mapped.map((pt, idx) => {
            const isHovered = hoveredIdx === idx;
            const dotColor =
              pt.status === 'in_range'
                ? parameter.color
                : (STATUS_META[pt.status]?.dotColor || parameter.color);
            return (
              <circle
                key={pt.id}
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 6 : chartData.mapped.length > 40 ? 2.5 : 4}
                fill={dotColor}
                stroke="#0f172a"
                strokeWidth="1.75"
                className="transition-all duration-75"
              />
            );
          })}
        </svg>

        {hovered && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-[180px] rounded-xl border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs shadow-xl backdrop-blur"
            style={{
              left: hovered.x > width * 0.58 ? '16px' : 'auto',
              right: hovered.x > width * 0.58 ? 'auto' : '16px',
            }}
          >
            <div className="font-medium text-slate-300">
              {formatShortDateTime(hovered.measured_at)}
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-base font-bold text-white">
                {formatValue(hovered.value, parameter.decimals)}
              </span>
              <span className="text-slate-400">{parameter.unit}</span>
              <span
                className={`ml-auto rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${
                  STATUS_META[hovered.status]?.badgeClass || ''
                }`}
              >
                {STATUS_META[hovered.status]?.label || hovered.status}
              </span>
            </div>
            {hovered.note && (
              <div className="mt-1 border-t border-slate-800 pt-1 text-slate-300">
                {hovered.note}
              </div>
            )}
            <div className="mt-0.5 text-[10px] uppercase tracking-wider text-slate-500">
              Source: {hovered.source}
            </div>
          </div>
        )}

        {hoveredEvent && (
          <div
            className="pointer-events-none absolute top-2 z-10 max-w-[240px] rounded-xl border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs shadow-xl backdrop-blur"
            style={{
              left: hoveredEvent.x > width * 0.58 ? '16px' : 'auto',
              right: hoveredEvent.x > width * 0.58 ? 'auto' : '16px',
            }}
          >
            <div className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: EVENT_COLORS[hoveredEvent.type]?.color }}
              />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {EVENT_COLORS[hoveredEvent.type]?.label || hoveredEvent.type}
              </span>
            </div>
            <div className="mt-1 font-semibold text-white">{hoveredEvent.title}</div>
            <div className="text-[11px] text-slate-400">
              {formatShortDateTime(hoveredEvent.occurred_at)}
            </div>
            {hoveredEvent.subtitle && (
              <div className="mt-0.5 text-[11px] text-cyan-300">{hoveredEvent.subtitle}</div>
            )}
            {hoveredEvent.note && (
              <div className="mt-1 border-t border-slate-800 pt-1 text-slate-300">
                {hoveredEvent.note}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
