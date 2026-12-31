import express from 'express';
import { z } from 'zod';
import { slugifyKey } from './db.js';
import { parseMultipartRequest } from './multipart.js';

const parameterCreateSchema = z.object({
  key: z.string().min(1).max(64).optional(),
  name: z.string().min(1).max(80),
  unit: z.string().max(24).optional().default(''),
  target_min: z.number().nullable().optional(),
  target_max: z.number().nullable().optional(),
  decimals: z.number().int().min(0).max(4).optional().default(2),
  step: z.number().positive().optional().default(0.1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#38bdf8'),
  tracked: z.boolean().optional().default(true),
  sort_order: z.number().int().optional(),
});

const parameterUpdateSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  unit: z.string().max(24).optional(),
  target_min: z.number().nullable().optional(),
  target_max: z.number().nullable().optional(),
  decimals: z.number().int().min(0).max(4).optional(),
  step: z.number().positive().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  tracked: z.boolean().optional(),
  sort_order: z.number().int().optional(),
});

const readingCreateSchema = z.object({
  parameter: z.union([z.string(), z.number()]).optional(),
  value: z.union([z.number(), z.string()]).optional(),
  values: z.record(z.union([z.number(), z.string(), z.null()])).optional(),
  readings: z
    .array(
      z.object({
        parameter: z.union([z.string(), z.number()]).optional(),
        key: z.string().optional(),
        parameter_id: z.number().int().optional(),
        value: z.union([z.number(), z.string(), z.null()]),
        measured_at: z.string().optional(),
        note: z.string().nullable().optional(),
      })
    )
    .optional(),
  measured_at: z.string().optional(),
  note: z.string().max(500).nullable().optional(),
  source: z.string().max(32).optional().default('api'),
});

const readingUpdateSchema = z.object({
  value: z.number().optional(),
  measured_at: z.string().optional(),
  note: z.string().max(500).nullable().optional(),
});

const settingsUpdateSchema = z.object({
  tank_name: z.string().min(1).max(100).optional(),
  tank_volume: z.string().max(50).optional(),
  tank_notes: z.string().max(1000).optional(),
  volume_unit: z.enum(['gal', 'L']).optional(),
  volume_mode: z.enum(['total', 'breakdown']).optional(),
  volume_total: z.union([z.number().min(0), z.string().max(32)]).optional(),
  volume_display: z.union([z.number().min(0), z.string().max(32)]).optional(),
  volume_sump: z.union([z.number().min(0), z.string().max(32)]).optional(),
  volume_sump_fill_percent: z.union([z.number().min(0).max(100), z.string().max(16)]).optional(),
  volume_displacement_percent: z.union([z.number().min(0).max(90), z.string().max(16)]).optional(),
});

const backupSettingsSchema = z.object({
  backup_interval_days: z.number().int().min(1).max(365),
  backup_retention_days: z.number().int().min(1).max(3650),
});

const maintenanceTaskCreateSchema = z.object({
  title: z.string().min(1).max(120),
  category: z.string().max(40).optional().default('general'),
  interval_days: z.number().int().positive().nullable().optional(),
  next_due_at: z.string().nullable().optional(),
  show_on_charts: z.boolean().optional().default(true),
  notes: z.string().max(500).nullable().optional(),
  active: z.boolean().optional().default(true),
});

const maintenanceTaskUpdateSchema = maintenanceTaskCreateSchema.partial();

const maintenanceCompleteSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  category: z.string().max(40).optional(),
  completed_at: z.string().optional(),
  details: z.string().max(120).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  show_on_charts: z.boolean().optional(),
  source: z.string().max(32).optional().default('api'),
});

const dosingChannelCreateSchema = z.object({
  name: z.string().min(1).max(100),
  supplement: z.string().max(120).optional().default(''),
  parameter_key: z.string().max(64).nullable().optional(),
  product_id: z.union([z.number().int(), z.string()]).nullable().optional(),
  daily_amount: z.number().min(0),
  unit: z.string().max(24).optional().default('mL/day'),
  schedule_note: z.string().max(200).nullable().optional(),
  changed_at: z.string().optional(),
  note: z.string().max(500).nullable().optional(),
  active: z.boolean().optional().default(true),
  source: z.string().max(32).optional().default('api'),
});

const dosingChannelUpdateSchema = dosingChannelCreateSchema.partial();

const dosingProductCreateSchema = z.object({
  key: z.string().trim().min(1).max(64).optional(),
  brand: z.string().max(80).optional().default(''),
  name: z.string().trim().min(1).max(120),
  parameter_key: z.string().trim().min(1).max(64),
  potency_per_ml_per_gal: z.number().positive(),
  max_daily_ml_per_gal: z.number().min(0).nullable().optional(),
  source_note: z.string().max(500).nullable().optional(),
  potency_verified: z.boolean().optional().default(true),
});

const dosingProductUpdateSchema = dosingProductCreateSchema.partial();

const livestockCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  species: z.string().max(120).nullable().optional(),
  category: z.enum(['coral', 'fish', 'invert', 'anemone', 'macroalgae', 'other']).optional().default('coral'),
  quantity: z.number().int().min(1).optional().default(1),
  acquired_at: z.string().optional(),
  source_vendor: z.string().max(120).nullable().optional(),
  placement: z.string().max(120).nullable().optional(),
  status: z.enum(['active', 'quarantine', 'passed', 'rehomed']).optional().default('active'),
  notes: z.string().max(1000).nullable().optional(),
});

const livestockUpdateSchema = livestockCreateSchema.partial();

const livestockNoteCreateSchema = z.object({
  noted_at: z.string().optional(),
  note: z.string().trim().min(1).max(2000),
  source: z.string().max(32).optional().default('api'),
});

const livestockNoteUpdateSchema = z.object({
  noted_at: z.string().optional(),
  note: z.string().trim().min(1).max(2000).optional(),
});

const photoUpdateSchema = z.object({
  taken_at: z.string().optional(),
  title: z.string().max(160).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

export function buildOpenApiSpec(baseUrl = '') {
  return {
    openapi: '3.1.0',
    info: {
      title: 'ReefLog API',
      version: '1.0.0',
      description:
        'REST API for ReefLog reef tank parameter monitoring, partial parameter logging, target range configuration, and historical analysis.',
    },
    servers: baseUrl ? [{ url: baseUrl }] : [{ url: '/' }],
    paths: {
      '/api/health': {
        get: { summary: 'Health check', responses: { 200: { description: 'Healthy' } } },
      },
      '/api/summary': {
        get: {
          summary: 'Get current tank summary with latest parameter readings and target status',
          parameters: [
            { name: 'include_untracked', in: 'query', schema: { type: 'boolean' } },
          ],
          responses: { 200: { description: 'Tank summary JSON' } },
        },
      },
      '/api/parameters': {
        get: {
          summary: 'List configured reef parameters and target ranges',
          parameters: [{ name: 'tracked', in: 'query', schema: { type: 'boolean' } }],
          responses: { 200: { description: 'Array of parameter configs' } },
        },
        post: {
          summary: 'Create a custom reef parameter',
          responses: { 201: { description: 'Created parameter' } },
        },
      },
      '/api/parameters/{idOrKey}': {
        patch: {
          summary: 'Update target ranges, units, or tracked toggle for a parameter',
          parameters: [
            { name: 'idOrKey', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: { 200: { description: 'Updated parameter' } },
        },
      },
      '/api/readings': {
        get: {
          summary: 'Query parameter readings',
          parameters: [
            { name: 'parameter', in: 'query', schema: { type: 'string' } },
            { name: 'start', in: 'query', schema: { type: 'string', format: 'date-time' } },
            { name: 'end', in: 'query', schema: { type: 'string', format: 'date-time' } },
            { name: 'limit', in: 'query', schema: { type: 'integer' } },
          ],
          responses: { 200: { description: 'Readings list' } },
        },
        post: {
          summary: 'Log one or multiple parameter readings (partial parameters supported)',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                example: {
                  measured_at: '2026-12-07T20:00:00Z',
                  note: 'Evening Hanna test',
                  values: { alkalinity: 8.6, nitrate: 6.5 },
                },
              },
            },
          },
          responses: { 201: { description: 'Inserted readings' } },
        },
      },
      '/api/history': {
        get: {
          summary: 'Get time-series readings, chart event markers, and min/max/avg/in-range stats',
          parameters: [
            { name: 'parameter', in: 'query', schema: { type: 'string' } },
            { name: 'days', in: 'query', schema: { type: 'integer' } },
            { name: 'start', in: 'query', schema: { type: 'string', format: 'date-time' } },
            { name: 'end', in: 'query', schema: { type: 'string', format: 'date-time' } },
          ],
          responses: { 200: { description: 'Historical series, events, and stats' } },
        },
      },
      '/api/maintenance/tasks': {
        get: { summary: 'List maintenance tasks and due statuses', responses: { 200: { description: 'Tasks' } } },
        post: { summary: 'Create a maintenance reminder task', responses: { 201: { description: 'Created task' } } },
      },
      '/api/maintenance/tasks/{id}/complete': {
        post: { summary: 'Complete a maintenance task and advance its next due date', responses: { 201: { description: 'Completed log + updated task' } } },
      },
      '/api/dosing/channels': {
        get: { summary: 'List automated doser channels and current settings', responses: { 200: { description: 'Channels' } } },
        post: { summary: 'Add an automated doser channel', responses: { 201: { description: 'Created channel' } } },
      },
      '/api/dosing/channels/{id}': {
        patch: { summary: 'Update doser channel setting (automatically logs change when daily_amount changes)', responses: { 200: { description: 'Updated channel' } } },
      },
      '/api/dosing/products': {
        get: { summary: 'List dosing product catalog with potencies and label maximums', responses: { 200: { description: 'Products' } } },
        post: { summary: 'Add a custom dosing product', responses: { 201: { description: 'Created product' } } },
      },
      '/api/dosing/recommendations': {
        get: { summary: 'Compute drift-based and target-recovery dosing recommendations for active channels', responses: { 200: { description: 'Recommendations' } } },
      },
      '/api/livestock': {
        get: { summary: 'List tank livestock inventory', responses: { 200: { description: 'Livestock list' } } },
        post: { summary: 'Add new fish, coral, or invertebrate', responses: { 201: { description: 'Created livestock' } } },
      },
      '/api/livestock/{id}': {
        patch: { summary: 'Update livestock name, species, placement, status, or notes', responses: { 200: { description: 'Updated livestock' } } },
        delete: { summary: 'Delete livestock and attached photos/notes', responses: { 200: { description: 'Deleted' } } },
      },
      '/api/livestock/{id}/notes': {
        get: { summary: 'List dated progression notes for a livestock entry', responses: { 200: { description: 'Livestock notes' } } },
        post: { summary: 'Add a dated progression note for a livestock entry', responses: { 201: { description: 'Created note' } } },
      },
      '/api/livestock/{id}/photos': {
        get: { summary: 'List progression photos for a livestock entry', responses: { 200: { description: 'Livestock photos' } } },
        post: { summary: 'Upload a dated livestock photo (stores original, large, and thumbnail)', responses: { 201: { description: 'Uploaded photo' } } },
      },
      '/api/tank-photos': {
        get: { summary: 'List full tank shot (FTS) progression photos', responses: { 200: { description: 'Full tank photos' } } },
        post: { summary: 'Upload a dated full tank shot (stores original, large, and thumbnail)', responses: { 201: { description: 'Uploaded photo' } } },
      },
      '/api/photos/{id}': {
        get: { summary: 'Get photo metadata', responses: { 200: { description: 'Photo metadata' } } },
        patch: { summary: 'Update photo date, title, or notes', responses: { 200: { description: 'Updated photo' } } },
        delete: { summary: 'Delete a photo and its stored files', responses: { 200: { description: 'Deleted' } } },
      },
      '/api/photos/{id}/{variant}': {
        get: {
          summary: 'Serve photo image variant (thumb, large, or original)',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'variant', in: 'path', required: true, schema: { type: 'string', enum: ['thumb', 'large', 'original'] } },
          ],
          responses: { 200: { description: 'Image bytes' } },
        },
      },
      '/api/events': {
        get: { summary: 'List chronological timeline events for chart markers', responses: { 200: { description: 'Events' } } },
      },
      '/api/backups': {
        get: { summary: 'List SQLite backups and backup schedule settings', responses: { 200: { description: 'Backup status' } } },
        post: { summary: 'Create a SQLite backup immediately', responses: { 201: { description: 'Created backup' } } },
      },
      '/api/backups/settings': {
        patch: { summary: 'Update backup frequency and retention days', responses: { 200: { description: 'Updated settings' } } },
      },
      '/api/backups/{filename}/download': {
        get: { summary: 'Download a SQLite backup file', responses: { 200: { description: 'SQLite database file' } } },
      },
      '/api/backups/{filename}/restore': {
        post: { summary: 'Restore data from a SQLite backup', responses: { 200: { description: 'Backup restored' } } },
      },
    },
  };
}

export function createApiRouter(store, backups) {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      status: 'healthy',
      service: 'reeflog',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/openapi.json', (req, res) => {
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.json(buildOpenApiSpec(baseUrl));
  });

  router.get('/settings', (_req, res) => {
    res.json({ settings: store.getSettings(), system_volume: store.getSystemVolume() });
  });

  router.patch('/settings', (req, res) => {
    const parsed = settingsUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid settings payload', details: parsed.error.flatten() });
    }
    const settings = store.updateSettings(parsed.data);
    res.json({ settings, system_volume: store.getSystemVolume() });
  });

  router.get('/backups', (_req, res) => {
    res.json(backups.getStatus());
  });

  router.patch('/backups/settings', (req, res) => {
    const parsed = backupSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid backup settings', details: parsed.error.flatten() });
    }
    store.updateSettings(parsed.data);
    res.json(backups.getStatus());
  });

  router.post('/backups', (_req, res) => {
    try {
      res.status(201).json({ backup: backups.createBackup() });
    } catch (err) {
      console.error('Manual ReefLog backup failed:', err);
      res.status(500).json({ error: 'Failed to create backup' });
    }
  });

  router.get('/backups/:filename/download', (req, res) => {
    const backupPath = backups.getBackupPath(req.params.filename);
    if (!backupPath) return res.status(404).json({ error: 'Backup not found' });
    res.download(backupPath, req.params.filename);
  });

  router.post('/backups/:filename/restore', (req, res) => {
    try {
      if (!backups.restoreBackup(req.params.filename)) {
        return res.status(404).json({ error: 'Backup not found' });
      }
      res.json({ ok: true, restored: req.params.filename });
    } catch (err) {
      console.error('ReefLog backup restore failed:', err);
      res.status(400).json({ error: err.message || 'Failed to restore backup' });
    }
  });

  router.get('/summary', (req, res) => {
    const includeUntracked = req.query.include_untracked === 'true';
    res.json(store.getSummary({ includeUntracked }));
  });

  router.get('/parameters', (req, res) => {
    const trackedOnly = req.query.tracked === 'true';
    res.json({ parameters: store.listParameters({ trackedOnly }) });
  });

  router.post('/parameters', (req, res) => {
    const parsed = parameterCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid parameter payload', details: parsed.error.flatten() });
    }
    const data = parsed.data;
    if (
      data.target_min !== null &&
      data.target_min !== undefined &&
      data.target_max !== null &&
      data.target_max !== undefined &&
      data.target_min > data.target_max
    ) {
      return res.status(400).json({ error: 'target_min cannot exceed target_max' });
    }
    try {
      const created = store.createParameter({
        ...data,
        key: data.key || slugifyKey(data.name),
      });
      res.status(201).json({ parameter: created });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.patch('/parameters/:idOrKey', (req, res) => {
    const parsed = parameterUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid parameter update', details: parsed.error.flatten() });
    }
    const existing = store.getParameter(req.params.idOrKey);
    if (!existing) {
      return res.status(404).json({ error: 'Parameter not found' });
    }
    const nextMin =
      parsed.data.target_min !== undefined ? parsed.data.target_min : existing.target_min;
    const nextMax =
      parsed.data.target_max !== undefined ? parsed.data.target_max : existing.target_max;
    if (nextMin !== null && nextMax !== null && nextMin > nextMax) {
      return res.status(400).json({ error: 'target_min cannot exceed target_max' });
    }
    const updated = store.updateParameter(existing.id, parsed.data);
    res.json({ parameter: updated });
  });

  router.delete('/parameters/:idOrKey', (req, res) => {
    const deleted = store.deleteParameter(req.params.idOrKey);
    if (!deleted) {
      return res.status(404).json({ error: 'Parameter not found' });
    }
    res.json({ ok: true });
  });

  router.get('/readings', (req, res) => {
    try {
      const readings = store.listReadings({
        parameter: req.query.parameter,
        start: req.query.start,
        end: req.query.end,
        limit: req.query.limit ? Number(req.query.limit) : 200,
        offset: req.query.offset ? Number(req.query.offset) : 0,
        order: req.query.order || 'desc',
      });
      res.json({ readings });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/readings', (req, res) => {
    const parsed = readingCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid reading payload', details: parsed.error.flatten() });
    }
    const body = parsed.data;
    const readings = Array.isArray(body.readings) ? [...body.readings] : [];
    if (body.parameter !== undefined && body.value !== undefined) {
      readings.push({ parameter: body.parameter, value: body.value });
    }

    try {
      const inserted = store.logReadings({
        readings,
        values: body.values,
        measured_at: body.measured_at,
        note: body.note,
        source: body.source || 'api',
      });
      res.status(201).json({ readings: inserted, count: inserted.length });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.patch('/readings/:id', (req, res) => {
    const parsed = readingUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid reading update', details: parsed.error.flatten() });
    }
    try {
      const updated = store.updateReading(req.params.id, parsed.data);
      if (!updated) {
        return res.status(404).json({ error: 'Reading not found' });
      }
      res.json({ reading: updated });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/readings/:id', (req, res) => {
    const deleted = store.deleteReading(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Reading not found' });
    }
    res.json({ ok: true });
  });

  router.get('/history', (req, res) => {
    try {
      const history = store.getHistory({
        parameter: req.query.parameter,
        days: req.query.days ? Number(req.query.days) : undefined,
        start: req.query.start,
        end: req.query.end,
        limit: req.query.limit ? Number(req.query.limit) : 500,
      });
      res.json(history);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.get('/export', (req, res) => {
    const format = String(req.query.format || 'json').toLowerCase();
    const settings = store.getSettings();
    const parameters = store.listParameters({ trackedOnly: false });
    const readings = store.listReadings({ limit: 5000, order: 'desc' });

    if (format === 'csv') {
      const escapeCsv = (val) => {
        const s = val === null || val === undefined ? '' : String(val);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const header = ['id', 'measured_at', 'parameter_key', 'parameter_name', 'value', 'unit', 'status', 'note', 'source'];
      const lines = [header.join(',')];
      for (const r of readings) {
        lines.push(
          [
            r.id,
            r.measured_at,
            r.parameter_key,
            r.parameter_name,
            r.value,
            r.unit,
            r.status,
            r.note || '',
            r.source,
          ]
            .map(escapeCsv)
            .join(',')
        );
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="reeflog-readings.csv"');
      return res.send(lines.join('\n'));
    }

    res.setHeader('Content-Disposition', 'attachment; filename="reeflog-backup.json"');
    res.json({
      exported_at: new Date().toISOString(),
      settings,
      parameters,
      readings,
      maintenance_tasks: store.listMaintenanceTasks(),
      maintenance_logs: store.listMaintenanceLogs({ limit: 2000 }),
      dosing_products: store.listDosingProducts(),
      dosing_channels: store.listDosingChannels(),
      dosing_logs: store.listDosingLogs({ limit: 2000 }),
      livestock: store.listLivestock(),
      livestock_notes: store.listLivestockNotes(null, { limit: 5000 }),
      photos: store.listPhotos({ limit: 5000 }),
    });
  });

  // --- Events ---
  router.get('/events', (req, res) => {
    try {
      const events = store.getEvents({
        start: req.query.start,
        end: req.query.end,
        parameter: req.query.parameter,
      });
      res.json({ events });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // --- Maintenance ---
  router.get('/maintenance/tasks', (req, res) => {
    const activeOnly = req.query.active === 'true';
    res.json({ tasks: store.listMaintenanceTasks({ activeOnly }) });
  });

  router.post('/maintenance/tasks', (req, res) => {
    const parsed = maintenanceTaskCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid maintenance task payload', details: parsed.error.flatten() });
    }
    try {
      const task = store.createMaintenanceTask(parsed.data);
      res.status(201).json({ task });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.patch('/maintenance/tasks/:id', (req, res) => {
    const parsed = maintenanceTaskUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid maintenance task update', details: parsed.error.flatten() });
    }
    try {
      const task = store.updateMaintenanceTask(req.params.id, parsed.data);
      if (!task) return res.status(404).json({ error: 'Maintenance task not found' });
      res.json({ task });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/maintenance/tasks/:id', (req, res) => {
    const ok = store.deleteMaintenanceTask(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Maintenance task not found' });
    res.json({ ok: true });
  });

  router.post('/maintenance/tasks/:id/complete', (req, res) => {
    const parsed = maintenanceCompleteSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid completion payload', details: parsed.error.flatten() });
    }
    try {
      const result = store.completeMaintenanceTask(req.params.id, parsed.data);
      res.status(201).json(result);
    } catch (err) {
      res.status(err.message.includes('not found') ? 404 : 400).json({ error: err.message });
    }
  });

  router.get('/maintenance/logs', (req, res) => {
    try {
      const logs = store.listMaintenanceLogs({
        limit: req.query.limit ? Number(req.query.limit) : 200,
        start: req.query.start,
        end: req.query.end,
      });
      res.json({ logs });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/maintenance/logs', (req, res) => {
    const parsed = maintenanceCompleteSchema.safeParse(req.body);
    if (!parsed.success || !parsed.data.title) {
      return res.status(400).json({ error: 'Title is required for ad-hoc maintenance log' });
    }
    try {
      const result = store.completeMaintenanceTask(null, parsed.data);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/maintenance/logs/:id', (req, res) => {
    const ok = store.deleteMaintenanceLog(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Maintenance log not found' });
    res.json({ ok: true });
  });

  // --- Automated Dosing Channels & Change History ---
  router.get('/dosing/channels', (req, res) => {
    const activeOnly = req.query.active === 'true';
    res.json({ channels: store.listDosingChannels({ activeOnly }) });
  });

  router.post('/dosing/channels', (req, res) => {
    const parsed = dosingChannelCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid dosing channel payload', details: parsed.error.flatten() });
    }
    try {
      const channel = store.createDosingChannel(parsed.data, {
        source: parsed.data.source || 'api',
      });
      res.status(201).json({ channel });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.patch('/dosing/channels/:id', (req, res) => {
    const parsed = dosingChannelUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid dosing channel update', details: parsed.error.flatten() });
    }
    try {
      const result = store.updateDosingChannel(req.params.id, parsed.data, {
        source: parsed.data.source || 'api',
      });
      if (!result) return res.status(404).json({ error: 'Dosing channel not found' });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/dosing/channels/:id', (req, res) => {
    const ok = store.deleteDosingChannel(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Dosing channel not found' });
    res.json({ ok: true });
  });

  router.get('/dosing/logs', (req, res) => {
    try {
      const logs = store.listDosingLogs({
        channel_id: req.query.channel_id,
        parameter: req.query.parameter,
        limit: req.query.limit ? Number(req.query.limit) : 200,
        start: req.query.start,
        end: req.query.end,
      });
      res.json({ logs });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/dosing/logs/:id', (req, res) => {
    const ok = store.deleteDosingLog(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Dosing log not found' });
    res.json({ ok: true });
  });

  // --- Dosing Product Catalog & Recommendations ---
  router.get('/dosing/products', (req, res) => {
    res.json({ products: store.listDosingProducts({ parameter: req.query.parameter }) });
  });

  router.post('/dosing/products', (req, res) => {
    const parsed = dosingProductCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid dosing product payload', details: parsed.error.flatten() });
    }
    try {
      const product = store.createDosingProduct(parsed.data);
      res.status(201).json({ product });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.patch('/dosing/products/:idOrKey', (req, res) => {
    const parsed = dosingProductUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid dosing product update', details: parsed.error.flatten() });
    }
    try {
      const product = store.updateDosingProduct(req.params.idOrKey, parsed.data);
      if (!product) return res.status(404).json({ error: 'Dosing product not found' });
      res.json({ product });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/dosing/products/:idOrKey', (req, res) => {
    const ok = store.deleteDosingProduct(req.params.idOrKey);
    if (!ok) return res.status(404).json({ error: 'Dosing product not found' });
    res.json({ ok: true });
  });

  router.get('/dosing/recommendations', (req, res) => {
    const recoverToTarget = req.query.recover_to_target === 'true';
    const recoveryDays = req.query.recovery_days ? Number(req.query.recovery_days) : 7;
    res.json(store.getDosingRecommendations({ recoverToTarget, recoveryDays }));
  });

  // --- Livestock ---
  router.get('/livestock', (req, res) => {
    res.json({
      livestock: store.listLivestock({
        category: req.query.category,
        status: req.query.status,
      }),
    });
  });

  router.post('/livestock', (req, res) => {
    const parsed = livestockCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid livestock payload', details: parsed.error.flatten() });
    }
    try {
      const item = store.createLivestock(parsed.data);
      res.status(201).json({ item });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.patch('/livestock/:id', (req, res) => {
    const parsed = livestockUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid livestock update', details: parsed.error.flatten() });
    }
    try {
      const item = store.updateLivestock(req.params.id, parsed.data);
      if (!item) return res.status(404).json({ error: 'Livestock item not found' });
      res.json({ item });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/livestock/:id', (req, res) => {
    const ok = store.deleteLivestock(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Livestock item not found' });
    res.json({ ok: true });
  });

  // --- Livestock Notes Over Time ---
  router.get('/livestock/:id/notes', (req, res) => {
    const item = store.getLivestock(req.params.id);
    if (!item) return res.status(404).json({ error: 'Livestock item not found' });
    const notes = store.listLivestockNotes(item.id, {
      order: req.query.order || 'desc',
      limit: req.query.limit ? Number(req.query.limit) : 500,
    });
    res.json({ livestock: item, notes });
  });

  router.post('/livestock/:id/notes', (req, res) => {
    const item = store.getLivestock(req.params.id);
    if (!item) return res.status(404).json({ error: 'Livestock item not found' });
    const parsed = livestockNoteCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid livestock note payload', details: parsed.error.flatten() });
    }
    try {
      const note = store.addLivestockNote(item.id, parsed.data);
      res.status(201).json({ note });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.patch('/livestock/notes/:noteId', (req, res) => {
    const parsed = livestockNoteUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid livestock note update', details: parsed.error.flatten() });
    }
    try {
      const note = store.updateLivestockNote(req.params.noteId, parsed.data);
      if (!note) return res.status(404).json({ error: 'Livestock note not found' });
      res.json({ note });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/livestock/notes/:noteId', (req, res) => {
    const ok = store.deleteLivestockNote(req.params.noteId);
    if (!ok) return res.status(404).json({ error: 'Livestock note not found' });
    res.json({ ok: true });
  });

  // --- Livestock & Full Tank Photos ---
  function pickUploadedFile(fileEntry) {
    return Array.isArray(fileEntry) ? fileEntry[0] : fileEntry;
  }

  async function handlePhotoUpload(req, res, { scope, livestockId = null }) {
    try {
      const { fields, files } = await parseMultipartRequest(req);
      const original = pickUploadedFile(files.original || files.file || files.photo);
      const large = pickUploadedFile(files.large);
      const thumb = pickUploadedFile(files.thumb);
      const photo = store.createPhoto({
        scope,
        livestock_id: livestockId,
        taken_at: fields.taken_at || undefined,
        title: fields.title !== undefined ? fields.title : null,
        notes: fields.notes !== undefined ? fields.notes : null,
        original,
        large,
        thumb,
        width: fields.width ? Number(fields.width) : null,
        height: fields.height ? Number(fields.height) : null,
        source: fields.source || 'web',
      });
      res.status(201).json({ photo });
    } catch (err) {
      const status = err.status || (err.message?.includes('not found') ? 404 : 400);
      res.status(status).json({ error: err.message || 'Failed to upload photo' });
    }
  }

  router.get('/livestock/:id/photos', (req, res) => {
    const item = store.getLivestock(req.params.id);
    if (!item) return res.status(404).json({ error: 'Livestock item not found' });
    const photos = store.listPhotos({
      scope: 'livestock',
      livestock_id: item.id,
      order: req.query.order || 'desc',
      limit: req.query.limit ? Number(req.query.limit) : 200,
    });
    res.json({ livestock: item, photos });
  });

  router.post('/livestock/:id/photos', async (req, res) => {
    const item = store.getLivestock(req.params.id);
    if (!item) return res.status(404).json({ error: 'Livestock item not found' });
    await handlePhotoUpload(req, res, { scope: 'livestock', livestockId: item.id });
  });

  router.get('/tank-photos', (req, res) => {
    try {
      const photos = store.listPhotos({
        scope: 'tank',
        start: req.query.start,
        end: req.query.end,
        order: req.query.order || 'desc',
        limit: req.query.limit ? Number(req.query.limit) : 200,
      });
      res.json({ photos });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/tank-photos', async (req, res) => {
    await handlePhotoUpload(req, res, { scope: 'tank' });
  });

  router.get('/photos', (req, res) => {
    try {
      const photos = store.listPhotos({
        scope: req.query.scope,
        livestock_id: req.query.livestock_id,
        start: req.query.start,
        end: req.query.end,
        order: req.query.order || 'desc',
        limit: req.query.limit ? Number(req.query.limit) : 200,
      });
      res.json({ photos });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.get('/photos/:id', (req, res) => {
    const photo = store.getPhoto(req.params.id);
    if (!photo) return res.status(404).json({ error: 'Photo not found' });
    res.json({ photo });
  });

  router.patch('/photos/:id', (req, res) => {
    const parsed = photoUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid photo update', details: parsed.error.flatten() });
    }
    try {
      const photo = store.updatePhoto(req.params.id, parsed.data);
      if (!photo) return res.status(404).json({ error: 'Photo not found' });
      res.json({ photo });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/photos/:id', (req, res) => {
    const ok = store.deletePhoto(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Photo not found' });
    res.json({ ok: true });
  });

  router.get('/photos/:id/:variant', (req, res) => {
    const variant = req.params.variant;
    if (!['thumb', 'large', 'original'].includes(variant)) {
      return res.status(404).json({ error: 'Unknown photo variant' });
    }
    const fileInfo = store.getPhotoVariantFile(req.params.id, variant);
    if (!fileInfo) return res.status(404).json({ error: 'Photo not found' });
    res.setHeader('Content-Type', fileInfo.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    if (variant === 'original') {
      const disposition = req.query.download === '1' ? 'attachment' : 'inline';
      const safeName = String(fileInfo.filename || 'photo').replace(/["\r\n]/g, '_');
      res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
    }
    res.sendFile(fileInfo.filePath);
  });

  return router;
}
