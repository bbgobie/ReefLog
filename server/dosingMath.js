export const GAL_TO_LITERS = 3.785411784;

function clamp(val, min, max) {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function roundTo(val, decimals = 2) {
  if (!Number.isFinite(val)) return 0;
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function computeSystemVolume(settings = {}) {
  const unit = settings.volume_unit === 'L' ? 'L' : 'gal';
  const mode = settings.volume_mode === 'breakdown' ? 'breakdown' : 'total';
  const display = Math.max(0, Number(settings.volume_display || 0)) || 0;
  const sump = Math.max(0, Number(settings.volume_sump || 0)) || 0;
  const sumpFillPercent =
    settings.volume_sump_fill_percent === '' || settings.volume_sump_fill_percent === undefined
      ? 100
      : clamp(Number(settings.volume_sump_fill_percent), 0, 100);
  const displacementPercent =
    settings.volume_displacement_percent === '' || settings.volume_displacement_percent === undefined
      ? 0
      : clamp(Number(settings.volume_displacement_percent), 0, 90);

  let gross = 0;
  let net = 0;
  if (mode === 'breakdown') {
    gross = display + sump * (sumpFillPercent / 100);
    net = gross * (1 - displacementPercent / 100);
  } else {
    net = Math.max(0, Number(settings.volume_total || 0)) || 0;
    gross = net;
  }

  const netVolumeGal = unit === 'L' ? net / GAL_TO_LITERS : net;
  const netVolumeLiters = unit === 'L' ? net : net * GAL_TO_LITERS;

  return {
    unit,
    mode,
    display: roundTo(display, 2),
    sump: roundTo(sump, 2),
    sump_fill_percent: roundTo(sumpFillPercent, 1),
    displacement_percent: roundTo(displacementPercent, 1),
    gross_volume: roundTo(gross, 2),
    net_volume: roundTo(net, 2),
    net_volume_gal: roundTo(netVolumeGal, 3),
    net_volume_liters: roundTo(netVolumeLiters, 2),
  };
}

export function computeChannelRecommendation({
  channel,
  product,
  parameter,
  readings = [],
  doseLogs = [],
  maintenanceLogs = [],
  livestockRows = [],
  systemVolume,
  recoverToTarget = false,
  recoveryDays = 7,
}) {
  const safeRecoveryDays = clamp(Math.round(Number(recoveryDays) || 7), 1, 60);
  const sortedReadings = [...readings].sort(
    (a, b) => new Date(a.measured_at).getTime() - new Date(b.measured_at).getTime()
  );

  if (!product || !(Number(product.potency_per_ml_per_gal) > 0)) {
    return {
      channel_id: channel.id,
      status: 'no_product',
      ready: false,
      reason: 'Select a dosing product with label potency to enable recommendations.',
      reading_count: 0,
      day_span: 0,
      required_readings: 3,
      required_days: 3,
      trend_readings: sortedReadings,
      window_readings: [],
      annotations: [],
      recommendation: null,
    };
  }

  if (!parameter) {
    return {
      channel_id: channel.id,
      status: 'no_parameter',
      ready: false,
      reason: 'Link a tracked parameter to this channel.',
      reading_count: 0,
      day_span: 0,
      required_readings: 3,
      required_days: 3,
      trend_readings: sortedReadings,
      window_readings: [],
      annotations: [],
      recommendation: null,
    };
  }

  if (!systemVolume || !(systemVolume.net_volume_gal > 0)) {
    return {
      channel_id: channel.id,
      status: 'missing_volume',
      ready: false,
      reason: 'Set your total system water volume in Settings to calculate dosing math.',
      reading_count: 0,
      day_span: 0,
      required_readings: 3,
      required_days: 3,
      trend_readings: sortedReadings,
      window_readings: [],
      annotations: [],
      recommendation: null,
    };
  }

  const channelDoseLogs = [...doseLogs]
    .filter((d) => d.channel_id === channel.id)
    .sort((a, b) => new Date(b.changed_at).getTime() - new Date(a.changed_at).getTime());
  const latestDoseLog = channelDoseLogs[0] || null;

  const waterChangeLogs = [...maintenanceLogs]
    .filter((m) => m.category === 'water_change' || /water\s*change/i.test(m.title || ''))
    .sort((a, b) => new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime());
  const latestWaterChange = waterChangeLogs[0] || null;

  const lastDoseTs = latestDoseLog
    ? new Date(latestDoseLog.changed_at).getTime()
    : new Date(channel.created_at).getTime();
  const lastWcTs = latestWaterChange
    ? new Date(latestWaterChange.completed_at).getTime()
    : 0;

  const windowStartTs = Math.max(lastDoseTs, lastWcTs);
  const windowStartIso = new Date(windowStartTs).toISOString();
  const windowStartReason =
    lastWcTs > lastDoseTs ? 'water_change' : latestDoseLog ? 'dose_change' : 'channel_created';

  const windowReadings = sortedReadings.filter(
    (r) => new Date(r.measured_at).getTime() >= windowStartTs
  );
  const readingCount = windowReadings.length;
  const daySpan =
    readingCount >= 2
      ? (new Date(windowReadings[readingCount - 1].measured_at).getTime() -
          new Date(windowReadings[0].measured_at).getTime()) /
        86400_000
      : 0;

  // Context window for trend visualization & annotations (30 days or back to windowStart)
  const thirtyDaysAgo = Date.now() - 30 * 86400_000;
  const chartStartTs = Math.min(windowStartTs, thirtyDaysAgo);
  const trendReadings = sortedReadings.filter(
    (r) => new Date(r.measured_at).getTime() >= chartStartTs
  );

  const annotations = [];
  for (const d of channelDoseLogs) {
    if (new Date(d.changed_at).getTime() >= chartStartTs) {
      annotations.push({
        id: `dosing-${d.id}`,
        type: 'dosing',
        occurred_at: d.changed_at,
        title:
          d.previous_amount === null || d.previous_amount === undefined
            ? `Dose set: ${d.new_amount} ${d.unit}`
            : `Dose: ${d.previous_amount} → ${d.new_amount} ${d.unit}`,
        note: d.note,
      });
    }
  }
  for (const wc of waterChangeLogs) {
    if (new Date(wc.completed_at).getTime() >= chartStartTs) {
      annotations.push({
        id: `wc-${wc.id}`,
        type: 'water_change',
        occurred_at: wc.completed_at,
        title: wc.details ? `${wc.title}: ${wc.details}` : wc.title,
        note: wc.notes,
      });
    }
  }
  for (const l of livestockRows) {
    if (new Date(l.acquired_at).getTime() >= chartStartTs) {
      annotations.push({
        id: `livestock-${l.id}`,
        type: 'livestock',
        occurred_at: l.acquired_at,
        title: `Added ${l.quantity > 1 ? `${l.quantity}× ` : ''}${l.name}`,
        note: l.notes,
      });
    }
  }
  annotations.sort(
    (a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime()
  );

  if (readingCount < 3 || daySpan < 3) {
    return {
      channel_id: channel.id,
      status: 'insufficient_data',
      ready: false,
      reason: `Need at least 3 readings over 3+ days since the last ${
        windowStartReason === 'water_change' ? 'water change' : 'dose change'
      } (${readingCount}/3 readings, ${daySpan.toFixed(1)}/3.0 days).`,
      window_start: windowStartIso,
      window_start_reason: windowStartReason,
      reading_count: readingCount,
      day_span: roundTo(daySpan, 2),
      required_readings: 3,
      required_days: 3,
      trend_readings: trendReadings,
      window_readings: windowReadings,
      annotations,
      recommendation: null,
    };
  }

  // Ordinary Least Squares linear regression over windowReadings
  const t0 = new Date(windowReadings[0].measured_at).getTime();
  const xs = windowReadings.map((r) => (new Date(r.measured_at).getTime() - t0) / 86400_000);
  const ys = windowReadings.map((r) => Number(r.value));
  const n = xs.length;
  const xMean = xs.reduce((acc, v) => acc + v, 0) / n;
  const yMean = ys.reduce((acc, v) => acc + v, 0) / n;

  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - xMean;
    sxx += dx * dx;
    sxy += dx * (ys[i] - yMean);
  }

  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = yMean - slope * xMean;

  let sse = 0;
  for (let i = 0; i < n; i += 1) {
    const pred = intercept + slope * xs[i];
    sse += (ys[i] - pred) ** 2;
  }
  const sigmaResidual = n > 2 ? Math.sqrt(sse / (n - 2)) : 0;
  const step =
    Number(parameter.step) > 0
      ? Number(parameter.step)
      : 10 ** -(Number(parameter.decimals) || 2);
  // Quantization floor from test-kit step resolution (e.g. Hanna 0.1 dKH)
  const sigmaEffective = Math.max(sigmaResidual, step * 0.5);
  const slopeMargin = sxx > 0 ? (1.96 * sigmaEffective) / Math.sqrt(sxx) : 0;
  const driftMin = slope - slopeMargin;
  const driftMax = slope + slopeMargin;

  const netGal = systemVolume.net_volume_gal;
  const potency = Number(product.potency_per_ml_per_gal);
  const currentDose = Number(channel.daily_amount || 0);

  const holdSteadyRaw = currentDose - (slope * netGal) / potency;
  const holdSteadyLowRaw = currentDose - (driftMax * netGal) / potency;
  const holdSteadyHighRaw = currentDose - (driftMin * netGal) / potency;

  const hasMin = parameter.target_min !== null && parameter.target_min !== undefined;
  const hasMax = parameter.target_max !== null && parameter.target_max !== undefined;
  const targetMid =
    hasMin && hasMax
      ? (Number(parameter.target_min) + Number(parameter.target_max)) / 2
      : hasMin
        ? Number(parameter.target_min)
        : hasMax
          ? Number(parameter.target_max)
          : null;

  const latestReading = windowReadings[windowReadings.length - 1];
  const deficit = targetMid !== null ? targetMid - Number(latestReading.value) : 0;
  const recoveryDeltaMl = targetMid !== null ? (deficit * netGal) / (potency * safeRecoveryDays) : 0;

  const recoveryRaw = holdSteadyRaw + recoveryDeltaMl;
  const recoveryLowRaw = holdSteadyLowRaw + recoveryDeltaMl;
  const recoveryHighRaw = holdSteadyHighRaw + recoveryDeltaMl;

  const labelMaxMl =
    product.max_daily_ml_per_gal !== null && product.max_daily_ml_per_gal !== undefined
      ? Number(product.max_daily_ml_per_gal) * netGal
      : null;
  const isAboveTarget = hasMax && Number(latestReading.value) > Number(parameter.target_max);

  const clampSafe = (rawVal) => {
    let val = Math.max(0, rawVal);
    let cappedAboveTarget = false;
    let cappedLabelMax = false;
    if (isAboveTarget && val > currentDose) {
      val = currentDose;
      cappedAboveTarget = true;
    }
    if (labelMaxMl !== null && val > labelMaxMl) {
      val = labelMaxMl;
      cappedLabelMax = true;
    }
    return {
      ml: roundTo(val, 1),
      cappedAboveTarget,
      cappedLabelMax,
    };
  };

  const holdSafe = clampSafe(holdSteadyRaw);
  const holdLowSafe = clampSafe(holdSteadyLowRaw);
  const holdHighSafe = clampSafe(holdSteadyHighRaw);

  const recSafe = clampSafe(recoveryRaw);
  const recLowSafe = clampSafe(recoveryLowRaw);
  const recHighSafe = clampSafe(recoveryHighRaw);

  const chosen = recoverToTarget ? recSafe : holdSafe;
  const chosenLow = recoverToTarget ? recLowSafe : holdLowSafe;
  const chosenHigh = recoverToTarget ? recHighSafe : holdHighSafe;

  return {
    channel_id: channel.id,
    status: 'ready',
    ready: true,
    reason: null,
    window_start: windowStartIso,
    window_start_reason: windowStartReason,
    reading_count: readingCount,
    day_span: roundTo(daySpan, 2),
    required_readings: 3,
    required_days: 3,
    trend_readings: trendReadings,
    window_readings: windowReadings,
    annotations,
    recommendation: {
      parameter_key: parameter.key,
      parameter_name: parameter.name,
      parameter_unit: parameter.unit,
      parameter_step: step,
      latest_value: latestReading.value,
      target_min: parameter.target_min,
      target_max: parameter.target_max,
      target_mid: targetMid !== null ? roundTo(targetMid, parameter.decimals) : null,
      is_above_target: isAboveTarget,
      drift_per_day: roundTo(slope, Math.max(parameter.decimals + 1, 2)),
      drift_margin: roundTo(slopeMargin, Math.max(parameter.decimals + 1, 2)),
      drift_range: [
        roundTo(driftMin, Math.max(parameter.decimals + 1, 2)),
        roundTo(driftMax, Math.max(parameter.decimals + 1, 2)),
      ],
      trend_line: {
        start_at: windowReadings[0].measured_at,
        end_at: latestReading.measured_at,
        start_value: roundTo(intercept, 3),
        end_value: roundTo(intercept + slope * xs[xs.length - 1], 3),
      },
      current_dose: currentDose,
      hold_steady_dose: holdSafe.ml,
      hold_steady_range: [
        Math.min(holdLowSafe.ml, holdHighSafe.ml),
        Math.max(holdLowSafe.ml, holdHighSafe.ml),
      ],
      recovery_days: safeRecoveryDays,
      recovery_dose: recSafe.ml,
      recovery_range: [
        Math.min(recLowSafe.ml, recHighSafe.ml),
        Math.max(recLowSafe.ml, recHighSafe.ml),
      ],
      recover_to_target: Boolean(recoverToTarget),
      recommended_dose: chosen.ml,
      recommended_range: [
        Math.min(chosenLow.ml, chosenHigh.ml),
        Math.max(chosenLow.ml, chosenHigh.ml),
      ],
      delta_ml: roundTo(chosen.ml - currentDose, 1),
      label_max_ml: labelMaxMl !== null ? roundTo(labelMaxMl, 1) : null,
      capped_above_target: chosen.cappedAboveTarget,
      capped_label_max: chosen.cappedLabelMax,
      potency_verified: Boolean(product.potency_verified),
    },
  };
}
