export function formatValue(value, decimals = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return Number(value).toFixed(decimals);
}

export function formatTargetRange(param) {
  if (!param) return 'No target';
  const { target_min, target_max, decimals, unit } = param;
  const suffix = unit ? ` ${unit}` : '';
  if (target_min !== null && target_min !== undefined && target_max !== null && target_max !== undefined) {
    if (target_min === target_max) {
      return `${formatValue(target_min, decimals)}${suffix}`;
    }
    return `${formatValue(target_min, decimals)} – ${formatValue(target_max, decimals)}${suffix}`;
  }
  if (target_min !== null && target_min !== undefined) {
    return `≥ ${formatValue(target_min, decimals)}${suffix}`;
  }
  if (target_max !== null && target_max !== undefined) {
    return `≤ ${formatValue(target_max, decimals)}${suffix}`;
  }
  return 'No target';
}

export function formatShortDateTime(iso) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatFullDateTime(iso) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatRelativeTime(iso) {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const absMin = Math.round(Math.abs(diffMs) / 60000);
  if (absMin < 1) return 'just now';
  if (absMin < 60) return `${absMin}m ago`;
  const absHr = Math.round(absMin / 60);
  if (absHr < 48) return `${absHr}h ago`;
  const absDays = Math.round(absHr / 24);
  return `${absDays}d ago`;
}

export function toLocalDateTimeInput(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const STATUS_META = {
  in_range: {
    label: 'In Range',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    dotColor: '#10b981',
  },
  low: {
    label: 'Low',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    dotColor: '#f59e0b',
  },
  high: {
    label: 'High',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    dotColor: '#f43f5e',
  },
  no_data: {
    label: 'No Data',
    badgeClass: 'bg-slate-700/40 text-slate-400 border-slate-600/40',
    dotColor: '#64748b',
  },
};
