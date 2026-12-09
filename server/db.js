import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DEFAULT_PARAMETERS = [
  {
    key: 'alkalinity',
    name: 'Alkalinity',
    unit: 'dKH',
    target_min: 8.0,
    target_max: 9.5,
    decimals: 1,
    step: 0.1,
    color: '#3b82f6',
    tracked: 1,
    sort_order: 1,
    is_builtin: 1,
  },
  {
    key: 'calcium',
    name: 'Calcium',
    unit: 'ppm',
    target_min: 400,
    target_max: 450,
    decimals: 0,
    step: 5,
    color: '#ec4899',
    tracked: 1,
    sort_order: 2,
    is_builtin: 1,
  },
  {
    key: 'phosphate',
    name: 'Phosphate',
    unit: 'ppm',
    target_min: 0.03,
    target_max: 0.1,
    decimals: 2,
    step: 0.01,
    color: '#14b8a6',
    tracked: 1,
    sort_order: 3,
    is_builtin: 1,
  },
  {
    key: 'nitrate',
    name: 'Nitrate',
    unit: 'ppm',
    target_min: 2.0,
    target_max: 15.0,
    decimals: 1,
    step: 0.5,
    color: '#eab308',
    tracked: 1,
    sort_order: 4,
    is_builtin: 1,
  },
  {
    key: 'magnesium',
    name: 'Magnesium',
    unit: 'ppm',
    target_min: 1250,
    target_max: 1350,
    decimals: 0,
    step: 10,
    color: '#10b981',
    tracked: 1,
    sort_order: 5,
    is_builtin: 1,
  },
  {
    key: 'salinity',
    name: 'Salinity',
    unit: 'SG',
    target_min: 1.024,
    target_max: 1.026,
    decimals: 3,
    step: 0.001,
    color: '#06b6d4',
    tracked: 0,
    sort_order: 6,
    is_builtin: 1,
  },
  {
    key: 'temperature',
    name: 'Temperature',
    unit: '°F',
    target_min: 77.0,
    target_max: 79.0,
    decimals: 1,
    step: 0.1,
    color: '#f97316',
    tracked: 0,
    sort_order: 7,
    is_builtin: 1,
  },
  {
    key: 'ph',
    name: 'pH',
    unit: 'pH',
    target_min: 8.0,
    target_max: 8.3,
    decimals: 2,
    step: 0.05,
    color: '#a855f7',
    tracked: 0,
    sort_order: 8,
    is_builtin: 1,
  },
  {
    key: 'ammonia',
    name: 'Ammonia',
    unit: 'ppm',
    target_min: 0.0,
    target_max: 0.0,
    decimals: 2,
    step: 0.05,
    color: '#ef4444',
    tracked: 0,
    sort_order: 9,
    is_builtin: 1,
  },
  {
    key: 'nitrite',
    name: 'Nitrite',
    unit: 'ppm',
    target_min: 0.0,
    target_max: 0.0,
    decimals: 2,
    step: 0.05,
    color: '#f43f5e',
    tracked: 0,
    sort_order: 10,
    is_builtin: 1,
  },
  {
    key: 'potassium',
    name: 'Potassium',
    unit: 'ppm',
    target_min: 380,
    target_max: 420,
    decimals: 0,
    step: 5,
    color: '#8b5cf6',
    tracked: 0,
    sort_order: 11,
    is_builtin: 1,
  },
  {
    key: 'orp',
    name: 'ORP',
    unit: 'mV',
    target_min: 300,
    target_max: 400,
    decimals: 0,
    step: 5,
    color: '#6366f1',
    tracked: 0,
    sort_order: 12,
    is_builtin: 1,
  },
];

export function evaluateStatus(value, targetMin, targetMax) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'no_data';
  }
  if (targetMin !== null && targetMin !== undefined && value < targetMin) {
    return 'low';
  }
  if (targetMax !== null && targetMax !== undefined && value > targetMax) {
    return 'high';
  }
  return 'in_range';
}

export function slugifyKey(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function createDatabase(dbPath) {
  const resolvedPath = dbPath || process.env.REEFLOG_DB_PATH || path.join(process.cwd(), 'data', 'reeflog.db');
  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS parameters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT '',
      target_min REAL,
      target_max REAL,
      decimals INTEGER NOT NULL DEFAULT 2,
      step REAL NOT NULL DEFAULT 0.1,
      color TEXT NOT NULL DEFAULT '#38bdf8',
      tracked INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_builtin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parameter_id INTEGER NOT NULL REFERENCES parameters(id) ON DELETE CASCADE,
      value REAL NOT NULL,
      measured_at TEXT NOT NULL,
      note TEXT,
      source TEXT NOT NULL DEFAULT 'web',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_readings_param_time
      ON readings (parameter_id, measured_at DESC);

    CREATE INDEX IF NOT EXISTS idx_readings_time
      ON readings (measured_at DESC);

    CREATE TABLE IF NOT EXISTS maintenance_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      interval_days INTEGER,
      last_completed_at TEXT,
      next_due_at TEXT,
      show_on_charts INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS maintenance_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER REFERENCES maintenance_tasks(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      completed_at TEXT NOT NULL,
      details TEXT,
      notes TEXT,
      show_on_charts INTEGER NOT NULL DEFAULT 1,
      source TEXT NOT NULL DEFAULT 'web',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_maint_logs_time
      ON maintenance_logs (completed_at DESC);

    CREATE TABLE IF NOT EXISTS dosing_channels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      supplement TEXT NOT NULL DEFAULT '',
      parameter_key TEXT,
      daily_amount REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'mL/day',
      schedule_note TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dosing_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER REFERENCES dosing_channels(id) ON DELETE SET NULL,
      channel_name TEXT NOT NULL,
      parameter_key TEXT,
      previous_amount REAL,
      new_amount REAL NOT NULL,
      unit TEXT NOT NULL DEFAULT 'mL/day',
      changed_at TEXT NOT NULL,
      note TEXT,
      source TEXT NOT NULL DEFAULT 'web',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_dosing_logs_time
      ON dosing_logs (changed_at DESC);

    CREATE TABLE IF NOT EXISTS livestock (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      species TEXT,
      category TEXT NOT NULL DEFAULT 'coral',
      quantity INTEGER NOT NULL DEFAULT 1,
      acquired_at TEXT NOT NULL,
      source_vendor TEXT,
      placement TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_livestock_acquired
      ON livestock (acquired_at DESC);
  `);

  const now = new Date().toISOString();

  // Seed default settings if missing
  const defaultSettings = {
    tank_name: 'My Reef Tank',
    tank_volume: '',
    tank_notes: '',
  };
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }

  // Seed default parameters only when parameters table is empty
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM parameters').get();
  if (countRow.cnt === 0) {
    const insertParam = db.prepare(`
      INSERT INTO parameters (
        key, name, unit, target_min, target_max, decimals, step,
        color, tracked, sort_order, is_builtin, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of DEFAULT_PARAMETERS) {
      insertParam.run(
        p.key,
        p.name,
        p.unit,
        p.target_min,
        p.target_max,
        p.decimals,
        p.step,
        p.color,
        p.tracked,
        p.sort_order,
        p.is_builtin,
        now,
        now
      );
    }
  }

  // Seed default maintenance reminders once on fresh DB
  const seededMaint = db
    .prepare("SELECT value FROM settings WHERE key = 'seeded_maintenance_v1'")
    .get();
  if (!seededMaint) {
    const addDaysIso = (d) => {
      const dt = new Date();
      dt.setUTCDate(dt.getUTCDate() + d);
      return dt.toISOString();
    };
    const defaultTasks = [
      { title: 'Water Change', category: 'water_change', interval_days: 7, next_due_at: addDaysIso(7), notes: '10–15% saltwater change' },
      { title: 'Clean Skimmer Cup', category: 'equipment', interval_days: 7, next_due_at: addDaysIso(7), notes: 'Empty and rinse collection cup & neck' },
      { title: 'Replace Carbon / Media', category: 'filtration', interval_days: 30, next_due_at: addDaysIso(30), notes: 'Swap activated carbon or GFO' },
    ];
    const insertTask = db.prepare(`
      INSERT INTO maintenance_tasks (
        title, category, interval_days, last_completed_at, next_due_at,
        show_on_charts, notes, active, created_at, updated_at
      ) VALUES (?, ?, ?, NULL, ?, 1, ?, 1, ?, ?)
    `);
    for (const t of defaultTasks) {
      insertTask.run(t.title, t.category, t.interval_days, t.next_due_at, t.notes, now, now);
    }
    insertSetting.run('seeded_maintenance_v1', '1');
  }

  function normalizeParameterRow(row) {
    if (!row) return null;
    return {
      ...row,
      tracked: Boolean(row.tracked),
      is_builtin: Boolean(row.is_builtin),
    };
  }

  function getSettings() {
    const rows = db.prepare('SELECT key, value FROM settings').all();
    const out = {};
    for (const row of rows) {
      out[row.key] = row.value;
    }
    return out;
  }

  function updateSettings(updates) {
    const upsert = db.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);
    db.exec('BEGIN');
    try {
      for (const [k, v] of Object.entries(updates)) {
        if (v !== undefined && v !== null) {
          upsert.run(k, String(v));
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return getSettings();
  }

  function listParameters({ trackedOnly = false } = {}) {
    const sql = trackedOnly
      ? 'SELECT * FROM parameters WHERE tracked = 1 ORDER BY sort_order ASC, id ASC'
      : 'SELECT * FROM parameters ORDER BY sort_order ASC, id ASC';
    return db.prepare(sql).all().map(normalizeParameterRow);
  }

  function getParameter(idOrKey) {
    if (idOrKey === null || idOrKey === undefined) return null;
    let row;
    if (typeof idOrKey === 'number' || /^\d+$/.test(String(idOrKey))) {
      row = db.prepare('SELECT * FROM parameters WHERE id = ?').get(Number(idOrKey));
    }
    if (!row) {
      const key = slugifyKey(idOrKey);
      row = db.prepare('SELECT * FROM parameters WHERE LOWER(key) = ? OR LOWER(name) = ?').get(
        key,
        String(idOrKey).trim().toLowerCase()
      );
    }
    return normalizeParameterRow(row);
  }

  function createParameter(data) {
    const nowIso = new Date().toISOString();
    const key = slugifyKey(data.key || data.name);
    if (!key) {
      throw new Error('Parameter key or name is required');
    }
    const existing = db.prepare('SELECT id FROM parameters WHERE key = ?').get(key);
    if (existing) {
      throw new Error(`Parameter with key "${key}" already exists`);
    }
    const maxOrderRow = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM parameters').get();
    const sortOrder = data.sort_order ?? maxOrderRow.max_order + 1;
    const stmt = db.prepare(`
      INSERT INTO parameters (
        key, name, unit, target_min, target_max, decimals, step,
        color, tracked, sort_order, is_builtin, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `);
    const result = stmt.run(
      key,
      String(data.name).trim(),
      String(data.unit ?? '').trim(),
      data.target_min ?? null,
      data.target_max ?? null,
      data.decimals ?? 2,
      data.step ?? 0.1,
      data.color || '#38bdf8',
      data.tracked === false ? 0 : 1,
      sortOrder,
      nowIso,
      nowIso
    );
    return getParameter(Number(result.lastInsertRowid));
  }

  function updateParameter(idOrKey, patch) {
    const existing = getParameter(idOrKey);
    if (!existing) return null;

    const nowIso = new Date().toISOString();
    const next = {
      name: patch.name !== undefined ? String(patch.name).trim() : existing.name,
      unit: patch.unit !== undefined ? String(patch.unit).trim() : existing.unit,
      target_min: patch.target_min !== undefined ? patch.target_min : existing.target_min,
      target_max: patch.target_max !== undefined ? patch.target_max : existing.target_max,
      decimals: patch.decimals !== undefined ? Number(patch.decimals) : existing.decimals,
      step: patch.step !== undefined ? Number(patch.step) : existing.step,
      color: patch.color !== undefined ? String(patch.color) : existing.color,
      tracked: patch.tracked !== undefined ? (patch.tracked ? 1 : 0) : (existing.tracked ? 1 : 0),
      sort_order: patch.sort_order !== undefined ? Number(patch.sort_order) : existing.sort_order,
    };

    db.prepare(`
      UPDATE parameters
      SET name = ?, unit = ?, target_min = ?, target_max = ?,
          decimals = ?, step = ?, color = ?, tracked = ?,
          sort_order = ?, updated_at = ?
      WHERE id = ?
    `).run(
      next.name,
      next.unit,
      next.target_min,
      next.target_max,
      next.decimals,
      next.step,
      next.color,
      next.tracked,
      next.sort_order,
      nowIso,
      existing.id
    );

    return getParameter(existing.id);
  }

  function deleteParameter(idOrKey) {
    const existing = getParameter(idOrKey);
    if (!existing) return false;
    db.prepare('DELETE FROM parameters WHERE id = ?').run(existing.id);
    return true;
  }

  function normalizeMeasuredAt(input) {
    if (!input) return new Date().toISOString();
    const d = new Date(input);
    if (Number.isNaN(d.getTime())) {
      throw new Error(`Invalid measured_at date: ${input}`);
    }
    return d.toISOString();
  }

  function logReadings({ readings, values, measured_at, note = null, source = 'web' }) {
    const entries = [];
    const defaultTs = normalizeMeasuredAt(measured_at);
    const defaultNote = note ? String(note).trim() : null;

    if (Array.isArray(readings)) {
      for (const item of readings) {
        if (!item) continue;
        if (item.value === null || item.value === undefined || item.value === '') continue;
        entries.push({
          parameter: item.parameter ?? item.key ?? item.parameter_id,
          value: Number(item.value),
          measured_at: item.measured_at ? normalizeMeasuredAt(item.measured_at) : defaultTs,
          note: item.note !== undefined ? (item.note ? String(item.note).trim() : null) : defaultNote,
        });
      }
    }

    if (values && typeof values === 'object' && !Array.isArray(values)) {
      for (const [paramKey, rawVal] of Object.entries(values)) {
        if (rawVal === null || rawVal === undefined || rawVal === '') continue;
        entries.push({
          parameter: paramKey,
          value: Number(rawVal),
          measured_at: defaultTs,
          note: defaultNote,
        });
      }
    }

    if (entries.length === 0) {
      throw new Error('At least one parameter value must be provided');
    }

    for (const entry of entries) {
      if (Number.isNaN(entry.value) || !Number.isFinite(entry.value)) {
        throw new Error(`Invalid numeric value for parameter "${entry.parameter}"`);
      }
    }

    const nowIso = new Date().toISOString();
    const insertStmt = db.prepare(`
      INSERT INTO readings (parameter_id, value, measured_at, note, source, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const inserted = [];
    db.exec('BEGIN');
    try {
      for (const entry of entries) {
        const param = getParameter(entry.parameter);
        if (!param) {
          throw new Error(`Unknown parameter: "${entry.parameter}"`);
        }
        const res = insertStmt.run(
          param.id,
          entry.value,
          entry.measured_at,
          entry.note,
          source,
          nowIso
        );
        inserted.push({
          id: Number(res.lastInsertRowid),
          parameter_id: param.id,
          parameter_key: param.key,
          parameter_name: param.name,
          unit: param.unit,
          value: entry.value,
          measured_at: entry.measured_at,
          note: entry.note,
          source,
          status: evaluateStatus(entry.value, param.target_min, param.target_max),
          created_at: nowIso,
        });
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return inserted;
  }

  function listReadings({ parameter, start, end, limit = 200, offset = 0, order = 'desc' } = {}) {
    const conditions = [];
    const params = [];

    if (parameter !== undefined && parameter !== null && parameter !== '') {
      const p = getParameter(parameter);
      if (!p) {
        return [];
      }
      conditions.push('r.parameter_id = ?');
      params.push(p.id);
    }

    if (start) {
      conditions.push('r.measured_at >= ?');
      params.push(normalizeMeasuredAt(start));
    }

    if (end) {
      conditions.push('r.measured_at <= ?');
      params.push(normalizeMeasuredAt(end));
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sortDir = String(order).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 5000);
    const safeOffset = Math.max(Number(offset) || 0, 0);

    const rows = db.prepare(`
      SELECT
        r.id,
        r.parameter_id,
        p.key AS parameter_key,
        p.name AS parameter_name,
        p.unit,
        p.target_min,
        p.target_max,
        p.decimals,
        p.color,
        r.value,
        r.measured_at,
        r.note,
        r.source,
        r.created_at
      FROM readings r
      JOIN parameters p ON p.id = r.parameter_id
      ${whereClause}
      ORDER BY r.measured_at ${sortDir}, r.id ${sortDir}
      LIMIT ? OFFSET ?
    `).all(...params, safeLimit, safeOffset);

    return rows.map((row) => ({
      ...row,
      status: evaluateStatus(row.value, row.target_min, row.target_max),
    }));
  }

  function getReading(id) {
    const row = db.prepare(`
      SELECT
        r.id,
        r.parameter_id,
        p.key AS parameter_key,
        p.name AS parameter_name,
        p.unit,
        p.target_min,
        p.target_max,
        r.value,
        r.measured_at,
        r.note,
        r.source,
        r.created_at
      FROM readings r
      JOIN parameters p ON p.id = r.parameter_id
      WHERE r.id = ?
    `).get(Number(id));
    if (!row) return null;
    return {
      ...row,
      status: evaluateStatus(row.value, row.target_min, row.target_max),
    };
  }

  function updateReading(id, patch) {
    const existing = getReading(id);
    if (!existing) return null;

    const nextValue = patch.value !== undefined ? Number(patch.value) : existing.value;
    if (Number.isNaN(nextValue) || !Number.isFinite(nextValue)) {
      throw new Error('Invalid numeric value');
    }
    const nextMeasuredAt = patch.measured_at !== undefined
      ? normalizeMeasuredAt(patch.measured_at)
      : existing.measured_at;
    const nextNote = patch.note !== undefined
      ? (patch.note ? String(patch.note).trim() : null)
      : existing.note;

    db.prepare(`
      UPDATE readings
      SET value = ?, measured_at = ?, note = ?
      WHERE id = ?
    `).run(nextValue, nextMeasuredAt, nextNote, Number(id));

    return getReading(id);
  }

  function deleteReading(id) {
    const res = db.prepare('DELETE FROM readings WHERE id = ?').run(Number(id));
    return res.changes > 0;
  }

  function getSummary({ includeUntracked = false } = {}) {
    const settings = getSettings();
    const paramsList = listParameters({ trackedOnly: !includeUntracked });
    const latestStmt = db.prepare(`
      SELECT id, value, measured_at, note, source
      FROM readings
      WHERE parameter_id = ?
      ORDER BY measured_at DESC, id DESC
      LIMIT 2
    `);

    const countStmt = db.prepare(`
      SELECT COUNT(*) AS count FROM readings WHERE parameter_id = ?
    `);

    const items = paramsList.map((p) => {
      const recent = latestStmt.all(p.id);
      const latest = recent[0] || null;
      const previous = recent[1] || null;
      const count = countStmt.get(p.id).count;
      const delta = latest && previous
        ? Number((latest.value - previous.value).toFixed(Math.max(p.decimals, 2)))
        : null;

      return {
        parameter: p,
        latest_reading: latest,
        previous_reading: previous,
        delta,
        reading_count: count,
        status: latest ? evaluateStatus(latest.value, p.target_min, p.target_max) : 'no_data',
      };
    });

    const totalReadingsRow = db.prepare('SELECT COUNT(*) AS cnt, MAX(measured_at) AS last_measured_at FROM readings').get();

    return {
      tank: settings,
      total_readings: totalReadingsRow.cnt,
      last_measured_at: totalReadingsRow.last_measured_at,
      parameters: items,
    };
  }

  function getHistory({ parameter, days, start, end, limit = 500 } = {}) {
    let computedStart = start;
    if (!computedStart && days) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - Number(days));
      computedStart = d.toISOString();
    }

    const targetParams = parameter
      ? [getParameter(parameter)].filter(Boolean)
      : listParameters({ trackedOnly: true });

    const series = targetParams.map((p) => {
      const readings = listReadings({
        parameter: p.id,
        start: computedStart,
        end,
        limit,
        order: 'asc',
      });

      let min = null;
      let max = null;
      let sum = 0;
      let inRangeCount = 0;

      for (const r of readings) {
        if (min === null || r.value < min) min = r.value;
        if (max === null || r.value > max) max = r.value;
        sum += r.value;
        if (r.status === 'in_range') inRangeCount += 1;
      }

      const count = readings.length;
      const latest = count > 0 ? readings[count - 1] : null;
      const avg = count > 0 ? Number((sum / count).toFixed(Math.max(p.decimals, 2))) : null;

      return {
        parameter: p,
        stats: {
          count,
          latest_value: latest ? latest.value : null,
          latest_measured_at: latest ? latest.measured_at : null,
          latest_status: latest ? latest.status : 'no_data',
          min,
          max,
          avg,
          in_range_percent: count > 0 ? Math.round((inRangeCount / count) * 100) : null,
        },
        readings: readings.map((r) => ({
          id: r.id,
          value: r.value,
          measured_at: r.measured_at,
          note: r.note,
          source: r.source,
          status: r.status,
        })),
      };
    });

    const events = getEvents({ start: computedStart, end, parameter });

    return {
      range: {
        start: computedStart || null,
        end: end || null,
        days: days ? Number(days) : null,
      },
      series,
      events,
    };
  }

  // --- Maintenance Tasks & Logs ---

  function enrichMaintenanceTask(row) {
    if (!row) return null;
    const nowMs = Date.now();
    let status = 'unscheduled';
    let daysUntilDue = null;
    if (row.next_due_at) {
      const dueMs = new Date(row.next_due_at).getTime();
      daysUntilDue = Math.ceil((dueMs - nowMs) / 86400_000);
      if (dueMs < nowMs) {
        status = 'overdue';
      } else if (daysUntilDue <= 2) {
        status = 'due_soon';
      } else {
        status = 'ok';
      }
    }
    return {
      ...row,
      show_on_charts: Boolean(row.show_on_charts),
      active: Boolean(row.active),
      status,
      days_until_due: daysUntilDue,
    };
  }

  function listMaintenanceTasks({ activeOnly = false } = {}) {
    const sql = activeOnly
      ? "SELECT * FROM maintenance_tasks WHERE active = 1 ORDER BY COALESCE(next_due_at, '9999') ASC, id ASC"
      : "SELECT * FROM maintenance_tasks ORDER BY active DESC, COALESCE(next_due_at, '9999') ASC, id ASC";
    return db.prepare(sql).all().map(enrichMaintenanceTask);
  }

  function getMaintenanceTask(id) {
    const row = db.prepare('SELECT * FROM maintenance_tasks WHERE id = ?').get(Number(id));
    return enrichMaintenanceTask(row);
  }

  function createMaintenanceTask(data) {
    const nowIso = new Date().toISOString();
    const intervalDays = data.interval_days ? Number(data.interval_days) : null;
    let nextDue = data.next_due_at ? normalizeMeasuredAt(data.next_due_at) : null;
    if (!nextDue && intervalDays && intervalDays > 0) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() + intervalDays);
      nextDue = d.toISOString();
    }
    const res = db.prepare(`
      INSERT INTO maintenance_tasks (
        title, category, interval_days, last_completed_at, next_due_at,
        show_on_charts, notes, active, created_at, updated_at
      ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)
    `).run(
      String(data.title).trim(),
      data.category || 'general',
      intervalDays,
      nextDue,
      data.show_on_charts === false ? 0 : 1,
      data.notes ? String(data.notes).trim() : null,
      data.active === false ? 0 : 1,
      nowIso,
      nowIso
    );
    return getMaintenanceTask(Number(res.lastInsertRowid));
  }

  function updateMaintenanceTask(id, patch) {
    const existing = getMaintenanceTask(id);
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    const nextInterval =
      patch.interval_days !== undefined
        ? (patch.interval_days ? Number(patch.interval_days) : null)
        : existing.interval_days;
    const nextDue =
      patch.next_due_at !== undefined
        ? (patch.next_due_at ? normalizeMeasuredAt(patch.next_due_at) : null)
        : existing.next_due_at;

    db.prepare(`
      UPDATE maintenance_tasks
      SET title = ?, category = ?, interval_days = ?, next_due_at = ?,
          show_on_charts = ?, notes = ?, active = ?, updated_at = ?
      WHERE id = ?
    `).run(
      patch.title !== undefined ? String(patch.title).trim() : existing.title,
      patch.category !== undefined ? patch.category : existing.category,
      nextInterval,
      nextDue,
      patch.show_on_charts !== undefined
        ? (patch.show_on_charts ? 1 : 0)
        : (existing.show_on_charts ? 1 : 0),
      patch.notes !== undefined ? (patch.notes ? String(patch.notes).trim() : null) : existing.notes,
      patch.active !== undefined ? (patch.active ? 1 : 0) : (existing.active ? 1 : 0),
      nowIso,
      existing.id
    );
    return getMaintenanceTask(existing.id);
  }

  function deleteMaintenanceTask(id) {
    const res = db.prepare('DELETE FROM maintenance_tasks WHERE id = ?').run(Number(id));
    return res.changes > 0;
  }

  function completeMaintenanceTask(taskId, data = {}) {
    const nowIso = new Date().toISOString();
    const completedAt = normalizeMeasuredAt(data.completed_at);
    const task = taskId ? getMaintenanceTask(taskId) : null;
    if (taskId && !task) {
      throw new Error(`Maintenance task ${taskId} not found`);
    }

    const title = data.title ? String(data.title).trim() : task?.title;
    if (!title) {
      throw new Error('Maintenance log title is required');
    }
    const category = data.category || task?.category || 'general';
    const showOnCharts =
      data.show_on_charts !== undefined
        ? (data.show_on_charts ? 1 : 0)
        : (task ? (task.show_on_charts ? 1 : 0) : 1);

    db.exec('BEGIN');
    try {
      const logRes = db.prepare(`
        INSERT INTO maintenance_logs (
          task_id, title, category, completed_at, details, notes, show_on_charts, source, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        task ? task.id : null,
        title,
        category,
        completedAt,
        data.details ? String(data.details).trim() : null,
        data.notes ? String(data.notes).trim() : null,
        showOnCharts,
        data.source || 'web',
        nowIso
      );

      if (task) {
        let nextDueAt = task.next_due_at;
        if (task.interval_days && task.interval_days > 0) {
          const nextDate = new Date(completedAt);
          nextDate.setUTCDate(nextDate.getUTCDate() + task.interval_days);
          nextDueAt = nextDate.toISOString();
        } else {
          nextDueAt = null;
        }
        db.prepare(`
          UPDATE maintenance_tasks
          SET last_completed_at = ?, next_due_at = ?, updated_at = ?
          WHERE id = ?
        `).run(completedAt, nextDueAt, nowIso, task.id);
      }

      db.exec('COMMIT');
      const log = db.prepare('SELECT * FROM maintenance_logs WHERE id = ?').get(Number(logRes.lastInsertRowid));
      return {
        log: { ...log, show_on_charts: Boolean(log.show_on_charts) },
        task: task ? getMaintenanceTask(task.id) : null,
      };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function listMaintenanceLogs({ limit = 200, start, end } = {}) {
    const conds = [];
    const params = [];
    if (start) {
      conds.push('completed_at >= ?');
      params.push(normalizeMeasuredAt(start));
    }
    if (end) {
      conds.push('completed_at <= ?');
      params.push(normalizeMeasuredAt(end));
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 2000);
    return db
      .prepare(`SELECT * FROM maintenance_logs ${where} ORDER BY completed_at DESC, id DESC LIMIT ?`)
      .all(...params, safeLimit)
      .map((r) => ({ ...r, show_on_charts: Boolean(r.show_on_charts) }));
  }

  function deleteMaintenanceLog(id) {
    const res = db.prepare('DELETE FROM maintenance_logs WHERE id = ?').run(Number(id));
    return res.changes > 0;
  }

  // --- Automated Dosing Channels & Change History ---

  function normalizeDosingChannel(row) {
    if (!row) return null;
    return {
      ...row,
      active: Boolean(row.active),
    };
  }

  function listDosingChannels({ activeOnly = false } = {}) {
    const sql = activeOnly
      ? 'SELECT * FROM dosing_channels WHERE active = 1 ORDER BY id ASC'
      : 'SELECT * FROM dosing_channels ORDER BY active DESC, id ASC';
    return db.prepare(sql).all().map(normalizeDosingChannel);
  }

  function getDosingChannel(id) {
    const row = db.prepare('SELECT * FROM dosing_channels WHERE id = ?').get(Number(id));
    return normalizeDosingChannel(row);
  }

  function createDosingChannel(data, { source = 'web' } = {}) {
    const nowIso = new Date().toISOString();
    const changedAt = data.changed_at ? normalizeMeasuredAt(data.changed_at) : nowIso;
    const dailyAmount = Number(data.daily_amount ?? 0);
    if (Number.isNaN(dailyAmount) || dailyAmount < 0) {
      throw new Error('daily_amount must be a non-negative number');
    }
    const paramKey = data.parameter_key ? slugifyKey(data.parameter_key) : null;

    db.exec('BEGIN');
    try {
      const res = db.prepare(`
        INSERT INTO dosing_channels (
          name, supplement, parameter_key, daily_amount, unit, schedule_note, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        String(data.name).trim(),
        String(data.supplement ?? '').trim(),
        paramKey,
        dailyAmount,
        String(data.unit || 'mL/day').trim(),
        data.schedule_note ? String(data.schedule_note).trim() : null,
        data.active === false ? 0 : 1,
        nowIso,
        nowIso
      );
      const channelId = Number(res.lastInsertRowid);

      db.prepare(`
        INSERT INTO dosing_logs (
          channel_id, channel_name, parameter_key, previous_amount, new_amount, unit, changed_at, note, source, created_at
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)
      `).run(
        channelId,
        String(data.name).trim(),
        paramKey,
        dailyAmount,
        String(data.unit || 'mL/day').trim(),
        changedAt,
        data.note ? String(data.note).trim() : 'Initial doser setting',
        source,
        nowIso
      );

      db.exec('COMMIT');
      return getDosingChannel(channelId);
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function updateDosingChannel(id, patch, { source = 'web' } = {}) {
    const existing = getDosingChannel(id);
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    const nextName = patch.name !== undefined ? String(patch.name).trim() : existing.name;
    const nextSupplement =
      patch.supplement !== undefined ? String(patch.supplement).trim() : existing.supplement;
    const nextParamKey =
      patch.parameter_key !== undefined
        ? (patch.parameter_key ? slugifyKey(patch.parameter_key) : null)
        : existing.parameter_key;
    const nextUnit = patch.unit !== undefined ? String(patch.unit).trim() : existing.unit;
    const nextAmount =
      patch.daily_amount !== undefined ? Number(patch.daily_amount) : existing.daily_amount;
    if (Number.isNaN(nextAmount) || nextAmount < 0) {
      throw new Error('daily_amount must be a non-negative number');
    }
    const nextScheduleNote =
      patch.schedule_note !== undefined
        ? (patch.schedule_note ? String(patch.schedule_note).trim() : null)
        : existing.schedule_note;
    const nextActive =
      patch.active !== undefined ? (patch.active ? 1 : 0) : (existing.active ? 1 : 0);

    const amountChanged = nextAmount !== existing.daily_amount;
    const changedAt = patch.changed_at ? normalizeMeasuredAt(patch.changed_at) : nowIso;

    db.exec('BEGIN');
    try {
      db.prepare(`
        UPDATE dosing_channels
        SET name = ?, supplement = ?, parameter_key = ?, daily_amount = ?,
            unit = ?, schedule_note = ?, active = ?, updated_at = ?
        WHERE id = ?
      `).run(
        nextName,
        nextSupplement,
        nextParamKey,
        nextAmount,
        nextUnit,
        nextScheduleNote,
        nextActive,
        nowIso,
        existing.id
      );

      let loggedChange = null;
      if (amountChanged) {
        const logRes = db.prepare(`
          INSERT INTO dosing_logs (
            channel_id, channel_name, parameter_key, previous_amount, new_amount, unit, changed_at, note, source, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          existing.id,
          nextName,
          nextParamKey,
          existing.daily_amount,
          nextAmount,
          nextUnit,
          changedAt,
          patch.note ? String(patch.note).trim() : null,
          source,
          nowIso
        );
        loggedChange = db
          .prepare('SELECT * FROM dosing_logs WHERE id = ?')
          .get(Number(logRes.lastInsertRowid));
      }

      db.exec('COMMIT');
      return {
        channel: getDosingChannel(existing.id),
        logged_change: loggedChange,
      };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function deleteDosingChannel(id) {
    const res = db.prepare('DELETE FROM dosing_channels WHERE id = ?').run(Number(id));
    return res.changes > 0;
  }

  function listDosingLogs({ channel_id, parameter, limit = 200, start, end } = {}) {
    const conds = [];
    const params = [];
    if (channel_id) {
      conds.push('channel_id = ?');
      params.push(Number(channel_id));
    }
    if (parameter) {
      conds.push('LOWER(parameter_key) = ?');
      params.push(slugifyKey(parameter));
    }
    if (start) {
      conds.push('changed_at >= ?');
      params.push(normalizeMeasuredAt(start));
    }
    if (end) {
      conds.push('changed_at <= ?');
      params.push(normalizeMeasuredAt(end));
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 2000);
    return db
      .prepare(`SELECT * FROM dosing_logs ${where} ORDER BY changed_at DESC, id DESC LIMIT ?`)
      .all(...params, safeLimit);
  }

  function deleteDosingLog(id) {
    const res = db.prepare('DELETE FROM dosing_logs WHERE id = ?').run(Number(id));
    return res.changes > 0;
  }

  // --- Livestock Inventory ---

  function listLivestock({ category, status } = {}) {
    const conds = [];
    const params = [];
    if (category) {
      conds.push('LOWER(category) = ?');
      params.push(String(category).trim().toLowerCase());
    }
    if (status) {
      conds.push('LOWER(status) = ?');
      params.push(String(status).trim().toLowerCase());
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    return db
      .prepare(`SELECT * FROM livestock ${where} ORDER BY acquired_at DESC, id DESC`)
      .all(...params);
  }

  function getLivestock(id) {
    return db.prepare('SELECT * FROM livestock WHERE id = ?').get(Number(id)) || null;
  }

  function createLivestock(data) {
    const nowIso = new Date().toISOString();
    const acquiredAt = normalizeMeasuredAt(data.acquired_at);
    const res = db.prepare(`
      INSERT INTO livestock (
        name, species, category, quantity, acquired_at, source_vendor, placement, status, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(data.name).trim(),
      data.species ? String(data.species).trim() : null,
      String(data.category || 'coral').trim().toLowerCase(),
      Math.max(1, Number(data.quantity || 1)),
      acquiredAt,
      data.source_vendor ? String(data.source_vendor).trim() : null,
      data.placement ? String(data.placement).trim() : null,
      String(data.status || 'active').trim().toLowerCase(),
      data.notes ? String(data.notes).trim() : null,
      nowIso,
      nowIso
    );
    return getLivestock(Number(res.lastInsertRowid));
  }

  function updateLivestock(id, patch) {
    const existing = getLivestock(id);
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE livestock
      SET name = ?, species = ?, category = ?, quantity = ?, acquired_at = ?,
          source_vendor = ?, placement = ?, status = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `).run(
      patch.name !== undefined ? String(patch.name).trim() : existing.name,
      patch.species !== undefined ? (patch.species ? String(patch.species).trim() : null) : existing.species,
      patch.category !== undefined ? String(patch.category).trim().toLowerCase() : existing.category,
      patch.quantity !== undefined ? Math.max(1, Number(patch.quantity || 1)) : existing.quantity,
      patch.acquired_at !== undefined ? normalizeMeasuredAt(patch.acquired_at) : existing.acquired_at,
      patch.source_vendor !== undefined
        ? (patch.source_vendor ? String(patch.source_vendor).trim() : null)
        : existing.source_vendor,
      patch.placement !== undefined
        ? (patch.placement ? String(patch.placement).trim() : null)
        : existing.placement,
      patch.status !== undefined ? String(patch.status).trim().toLowerCase() : existing.status,
      patch.notes !== undefined ? (patch.notes ? String(patch.notes).trim() : null) : existing.notes,
      nowIso,
      existing.id
    );
    return getLivestock(existing.id);
  }

  function deleteLivestock(id) {
    const res = db.prepare('DELETE FROM livestock WHERE id = ?').run(Number(id));
    return res.changes > 0;
  }

  // --- Unified Chart Timeline Events ---

  function getEvents({ start, end, parameter } = {}) {
    const events = [];
    const paramKey = parameter ? slugifyKey(parameter) : null;

    // 1. Maintenance completions
    const maintRows = listMaintenanceLogs({ start, end, limit: 500 });
    for (const m of maintRows) {
      if (!m.show_on_charts) continue;
      events.push({
        id: `maint-${m.id}`,
        type: 'maintenance',
        occurred_at: m.completed_at,
        title: m.title,
        subtitle: m.details || m.category,
        note: m.notes,
        parameter_key: null,
      });
    }

    // 2. Dosing setting changes
    const dosingRows = listDosingLogs({ start, end, limit: 500 });
    for (const d of dosingRows) {
      if (paramKey && d.parameter_key && d.parameter_key !== paramKey) {
        continue;
      }
      const label =
        d.previous_amount === null || d.previous_amount === undefined
          ? `${d.channel_name}: set to ${d.new_amount} ${d.unit}`
          : `${d.channel_name}: ${d.previous_amount} → ${d.new_amount} ${d.unit}`;
      events.push({
        id: `dosing-${d.id}`,
        type: 'dosing',
        occurred_at: d.changed_at,
        title: label,
        subtitle: 'Doser change',
        note: d.note,
        parameter_key: d.parameter_key || null,
      });
    }

    // 3. Livestock additions
    const liveConds = [];
    const liveParams = [];
    if (start) {
      liveConds.push('acquired_at >= ?');
      liveParams.push(normalizeMeasuredAt(start));
    }
    if (end) {
      liveConds.push('acquired_at <= ?');
      liveParams.push(normalizeMeasuredAt(end));
    }
    const liveWhere = liveConds.length ? `WHERE ${liveConds.join(' AND ')}` : '';
    const liveRows = db
      .prepare(`SELECT * FROM livestock ${liveWhere} ORDER BY acquired_at ASC LIMIT 300`)
      .all(...liveParams);
    for (const l of liveRows) {
      events.push({
        id: `livestock-${l.id}`,
        type: 'livestock',
        occurred_at: l.acquired_at,
        title: `Added ${l.quantity > 1 ? `${l.quantity}× ` : ''}${l.name}`,
        subtitle: l.category,
        note: l.notes,
        parameter_key: null,
      });
    }

    events.sort((a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime());
    return events;
  }

  return {
    db,
    dbPath: resolvedPath,
    close: () => db.close(),
    getSettings,
    updateSettings,
    listParameters,
    getParameter,
    createParameter,
    updateParameter,
    deleteParameter,
    logReadings,
    listReadings,
    getReading,
    updateReading,
    deleteReading,
    getSummary,
    getHistory,
    listMaintenanceTasks,
    getMaintenanceTask,
    createMaintenanceTask,
    updateMaintenanceTask,
    deleteMaintenanceTask,
    completeMaintenanceTask,
    listMaintenanceLogs,
    deleteMaintenanceLog,
    listDosingChannels,
    getDosingChannel,
    createDosingChannel,
    updateDosingChannel,
    deleteDosingChannel,
    listDosingLogs,
    deleteDosingLog,
    listLivestock,
    getLivestock,
    createLivestock,
    updateLivestock,
    deleteLivestock,
    getEvents,
  };
}
