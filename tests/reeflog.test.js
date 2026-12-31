import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createServer } from '../server/index.js';
import { DatabaseSync } from 'node:sqlite';

async function startTestServer(options = {}) {
  const { app, store } = createServer({ dbPath: ':memory:', ...options });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    store,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          store.close();
          resolve();
        });
      }),
  };
}

test('REST API supports partial logging, target configuration, history, and export', async () => {
  const srv = await startTestServer();
  try {
    // 1. Health & built frontend
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);

    const htmlRes = await fetch(`${srv.baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /ReefLog/);

    // 2. Partial reading log (only alkalinity and nitrate)
    const logRes = await fetch(`${srv.baseUrl}/api/readings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        measured_at: '2026-12-01T18:00:00.000Z',
        note: 'Hanna test',
        values: {
          alkalinity: 8.4,
          nitrate: 20.5, // above default max 15.0 -> high
          calcium: null, // omitted
        },
      }),
    });
    assert.equal(logRes.status, 201);
    const logged = await logRes.json();
    assert.equal(logged.count, 2);
    assert.equal(logged.readings[0].status, 'in_range');
    assert.equal(logged.readings[1].status, 'high');

    // 3. Summary shows default tracked parameters and latest values
    const sumRes = await fetch(`${srv.baseUrl}/api/summary`);
    assert.equal(sumRes.status, 200);
    const sum = await sumRes.json();
    assert.deepEqual(
      sum.parameters.map((p) => p.parameter.key),
      ['alkalinity', 'calcium', 'phosphate', 'nitrate', 'magnesium']
    );
    const alkItem = sum.parameters.find((p) => p.parameter.key === 'alkalinity');
    const calItem = sum.parameters.find((p) => p.parameter.key === 'calcium');
    assert.equal(alkItem.latest_reading.value, 8.4);
    assert.equal(alkItem.status, 'in_range');
    assert.equal(calItem.latest_reading, null);
    assert.equal(calItem.status, 'no_data');

    // 4. Update parameter target range and tracked toggle
    const patchRes = await fetch(`${srv.baseUrl}/api/parameters/nitrate`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_min: 5.0, target_max: 25.0 }),
    });
    assert.equal(patchRes.status, 200);

    // Create custom parameter
    const customRes = await fetch(`${srv.baseUrl}/api/parameters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Strontium',
        unit: 'ppm',
        target_min: 8,
        target_max: 12,
        decimals: 1,
      }),
    });
    assert.equal(customRes.status, 201);
    const customParam = await customRes.json();
    assert.equal(customParam.parameter.key, 'strontium');

    // 5. History reflects updated target range and dates
    const histRes = await fetch(`${srv.baseUrl}/api/history?parameter=nitrate`);
    assert.equal(histRes.status, 200);
    const hist = await histRes.json();
    assert.equal(hist.series.length, 1);
    assert.equal(hist.series[0].stats.latest_status, 'in_range');
    assert.equal(hist.series[0].readings[0].measured_at, '2026-12-01T18:00:00.000Z');

    // 6. Update & delete reading
    const readingId = logged.readings[0].id;
    const updRes = await fetch(`${srv.baseUrl}/api/readings/${readingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 8.7, note: 'Corrected reading' }),
    });
    assert.equal(updRes.status, 200);
    const updData = await updRes.json();
    assert.equal(updData.reading.value, 8.7);
    assert.equal(updData.reading.note, 'Corrected reading');

    const delRes = await fetch(`${srv.baseUrl}/api/readings/${readingId}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);

    // 7. CSV export
    const csvRes = await fetch(`${srv.baseUrl}/api/export?format=csv`);
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.match(csvText, /nitrate,Nitrate,20\.5,ppm/);
  } finally {
    await srv.close();
  }
});

test('API key protection blocks unauthenticated requests when REEFLOG_API_KEY is set', async () => {
  const srv = await startTestServer({ apiKey: 'secret-reef-key' });
  try {
    // Health stays open for Docker HEALTHCHECK
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);

    const unauthRes = await fetch(`${srv.baseUrl}/api/summary`);
    assert.equal(unauthRes.status, 401);

    const unauthPhotosRes = await fetch(`${srv.baseUrl}/api/tank-photos`);
    assert.equal(unauthPhotosRes.status, 401);

    const authRes = await fetch(`${srv.baseUrl}/api/summary`, {
      headers: { 'X-API-Key': 'secret-reef-key' },
    });
    assert.equal(authRes.status, 200);

    const authPhotosRes = await fetch(`${srv.baseUrl}/api/tank-photos`, {
      headers: { 'X-API-Key': 'secret-reef-key' },
    });
    assert.equal(authPhotosRes.status, 200);
  } finally {
    await srv.close();
  }
});

test('SQLite backups can be configured, downloaded, retained, and restored', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'reeflog-backup-test-'));
  const backupDirectory = path.join(directory, 'backups');
  const srv = await startTestServer({
    dbPath: path.join(directory, 'reeflog.db'),
    backupDirectory,
  });
  try {
    const initialRes = await fetch(`${srv.baseUrl}/api/backups`);
    const initial = await initialRes.json();
    assert.equal(initial.settings.backup_interval_days, 1);
    assert.equal(initial.settings.backup_retention_days, 14);
    assert.equal(initial.backups.length, 1);

    const expiredPath = path.join(backupDirectory, initial.backups[0].filename);
    const expiredAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    fs.utimesSync(expiredPath, expiredAt, expiredAt);

    const settingsRes = await fetch(`${srv.baseUrl}/api/backups/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ backup_interval_days: 2, backup_retention_days: 1 }),
    });
    assert.equal(settingsRes.status, 200);
    const invalidSettingsRes = await fetch(`${srv.baseUrl}/api/backups/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ backup_interval_days: 0, backup_retention_days: 1 }),
    });
    assert.equal(invalidSettingsRes.status, 400);

    const readingRes = await fetch(`${srv.baseUrl}/api/readings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: { alkalinity: 8.6 } }),
    });
    const { readings } = await readingRes.json();

    const createdRes = await fetch(`${srv.baseUrl}/api/backups`, { method: 'POST' });
    assert.equal(createdRes.status, 201);
    const { backup } = await createdRes.json();
    const backupsRes = await fetch(`${srv.baseUrl}/api/backups`);
    const backupStatus = await backupsRes.json();
    assert.equal(backupStatus.settings.backup_interval_days, 2);
    assert.equal(backupStatus.settings.backup_retention_days, 1);
    assert.equal(backupStatus.backups.length, 1);
    assert.equal(backupStatus.backups[0].filename, backup.filename);

    const downloadRes = await fetch(
      `${srv.baseUrl}/api/backups/${encodeURIComponent(backup.filename)}/download`
    );
    assert.equal(downloadRes.status, 200);
    const downloaded = Buffer.from(await downloadRes.arrayBuffer());
    assert.equal(downloaded.subarray(0, 15).toString(), 'SQLite format 3');

    await fetch(`${srv.baseUrl}/api/readings/${readings[0].id}`, { method: 'DELETE' });
    const restoreRes = await fetch(
      `${srv.baseUrl}/api/backups/${encodeURIComponent(backup.filename)}/restore`,
      { method: 'POST' }
    );
    assert.equal(restoreRes.status, 200);
    const restoredRes = await fetch(`${srv.baseUrl}/api/readings?parameter=alkalinity`);
    const restored = await restoredRes.json();
    assert.equal(restored.readings.length, 1);
    assert.equal(restored.readings[0].value, 8.6);

    // Older backup missing livestock_notes and photos (and missing newer columns) still restores cleanly
    const legacyBackupName = 'reeflog-20261201T000000000Z.sqlite';
    const legacyBackupPath = path.join(backupDirectory, legacyBackupName);
    srv.store.db.exec(`VACUUM INTO '${legacyBackupPath.replaceAll("'", "''")}'`);
    const legacyDb = new DatabaseSync(legacyBackupPath);
    legacyDb.exec('DROP TABLE IF EXISTS photos; DROP TABLE IF EXISTS livestock_notes; DROP TABLE IF EXISTS dosing_products;');
    legacyDb.close();

    const legacyRestoreRes = await fetch(
      `${srv.baseUrl}/api/backups/${encodeURIComponent(legacyBackupName)}/restore`,
      { method: 'POST' }
    );
    assert.equal(legacyRestoreRes.status, 200);
    const afterLegacyRes = await fetch(`${srv.baseUrl}/api/readings?parameter=alkalinity`);
    const afterLegacy = await afterLegacyRes.json();
    assert.equal(afterLegacy.readings.length, 1);
    assert.equal(afterLegacy.readings[0].value, 8.6);
  } finally {
    await srv.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('MCP Streamable HTTP server exposes tools and resources to AI clients', async () => {
  const srv = await startTestServer();
  const client = new Client({ name: 'reeflog-test-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${srv.baseUrl}/mcp`));

  try {
    await client.connect(transport);

    const toolsList = await client.listTools();
    const toolNames = toolsList.tools.map((t) => t.name);
    assert.ok(toolNames.includes('get_tank_summary'));
    assert.ok(toolNames.includes('log_parameters'));
    assert.ok(toolNames.includes('get_parameter_history'));
    assert.ok(toolNames.includes('configure_parameter'));

    // Log partial parameters via MCP
    const logResult = await client.callTool({
      name: 'log_parameters',
      arguments: {
        values: { alkalinity: 8.8, phosphate: 0.04 },
        measured_at: '2026-12-05T15:30:00.000Z',
        note: 'Logged by AI assistant',
      },
    });
    const parsedLog = JSON.parse(logResult.content[0].text);
    assert.equal(parsedLog.logged_count, 2);
    assert.equal(parsedLog.readings[0].source, 'mcp');

    // Configure target range via MCP
    const cfgResult = await client.callTool({
      name: 'configure_parameter',
      arguments: {
        parameter: 'ammonia',
        tracked: true,
      },
    });
    const parsedCfg = JSON.parse(cfgResult.content[0].text);
    assert.equal(parsedCfg.updated.tracked, true);

    // Pull history via MCP
    const histResult = await client.callTool({
      name: 'get_parameter_history',
      arguments: { parameter: 'alkalinity' },
    });
    const parsedHist = JSON.parse(histResult.content[0].text);
    assert.equal(parsedHist.series[0].stats.latest_value, 8.8);
    assert.equal(parsedHist.series[0].stats.in_range_percent, 100);

    // Read MCP resource
    const resList = await client.listResources();
    assert.ok(resList.resources.some((r) => r.uri === 'reeflog://summary'));
    const summaryRes = await client.readResource({ uri: 'reeflog://summary' });
    const summaryJson = JSON.parse(summaryRes.contents[0].text);
    assert.equal(summaryJson.total_readings, 2);

    // Maintenance, Dosing, and Livestock via MCP
    const maintList = await client.callTool({ name: 'list_maintenance_tasks', arguments: {} });
    const parsedMaint = JSON.parse(maintList.content[0].text);
    assert.ok(parsedMaint.tasks.length >= 3);

    const compRes = await client.callTool({
      name: 'complete_maintenance_task',
      arguments: {
        task_id: parsedMaint.tasks[0].id,
        details: '15% change',
      },
    });
    const parsedComp = JSON.parse(compRes.content[0].text);
    assert.equal(parsedComp.log.details, '15% change');

    const doserCreate = await client.callTool({
      name: 'set_dosing_channel',
      arguments: {
        name: 'Alk Doser',
        supplement: 'BRS Soda Ash',
        parameter_key: 'alkalinity',
        daily_amount: 20,
        unit: 'mL/day',
      },
    });
    const createdCh = JSON.parse(doserCreate.content[0].text).channel;
    assert.equal(createdCh.daily_amount, 20);

    const doserUpdate = await client.callTool({
      name: 'set_dosing_channel',
      arguments: {
        channel_id: createdCh.id,
        daily_amount: 24,
        note: 'Bumped dose after SPS growth',
      },
    });
    const updatedCh = JSON.parse(doserUpdate.content[0].text);
    assert.equal(updatedCh.logged_change.previous_amount, 20);
    assert.equal(updatedCh.logged_change.new_amount, 24);

    const liveRes = await client.callTool({
      name: 'add_livestock',
      arguments: {
        name: 'Gold Torch Coral',
        category: 'coral',
        placement: 'Mid flow',
      },
    });
    const liveItem = JSON.parse(liveRes.content[0].text).item;
    assert.equal(liveItem.name, 'Gold Torch Coral');

    // Photo tools via MCP
    const mcpPhoto = srv.store.createPhoto({
      scope: 'tank',
      taken_at: '2026-12-06T12:00:00.000Z',
      title: 'Initial FTS',
      original: { filename: 'tank.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('img-bytes') },
    });
    const listPhotosRes = await client.callTool({
      name: 'list_photos',
      arguments: { scope: 'tank' },
    });
    const listedPhotos = JSON.parse(listPhotosRes.content[0].text).photos;
    assert.equal(listedPhotos.length, 1);
    assert.equal(listedPhotos[0].id, mcpPhoto.id);

    const updPhotoRes = await client.callTool({
      name: 'update_photo',
      arguments: { photo_id: mcpPhoto.id, title: 'Updated FTS', notes: 'Clear water' },
    });
    const updPhoto = JSON.parse(updPhotoRes.content[0].text).photo;
    assert.equal(updPhoto.title, 'Updated FTS');
    assert.equal(updPhoto.notes, 'Clear water');

    const delPhotoRes = await client.callTool({
      name: 'delete_photo',
      arguments: { photo_id: mcpPhoto.id },
    });
    assert.equal(JSON.parse(delPhotoRes.content[0].text).deleted, true);

    // Livestock edit & notes over time via MCP
    const updLiveRes = await client.callTool({
      name: 'update_livestock',
      arguments: { livestock_id: liveItem.id, placement: 'Upper reef shelf', notes: 'High flow' },
    });
    assert.equal(JSON.parse(updLiveRes.content[0].text).item.placement, 'Upper reef shelf');

    const addNoteRes = await client.callTool({
      name: 'add_livestock_note',
      arguments: { livestock_id: liveItem.id, note: 'New head splitting' },
    });
    const mcpNote = JSON.parse(addNoteRes.content[0].text).note;
    assert.equal(mcpNote.source, 'mcp');

    const listNotesRes = await client.callTool({
      name: 'list_livestock_notes',
      arguments: { livestock_id: liveItem.id },
    });
    assert.equal(JSON.parse(listNotesRes.content[0].text).notes.length, 1);

    const delNoteRes = await client.callTool({
      name: 'delete_livestock_note',
      arguments: { note_id: mcpNote.id },
    });
    assert.equal(JSON.parse(delNoteRes.content[0].text).deleted, true);

    const badMcpLive = await client.callTool({
      name: 'add_livestock',
      arguments: { name: '   ' },
    });
    assert.equal(badMcpLive.isError, true);

    // Volume, product catalog, and dosing recommendations via MCP
    const volRes = await client.callTool({
      name: 'set_tank_volume',
      arguments: {
        volume_unit: 'gal',
        volume_mode: 'breakdown',
        volume_display: 48,
        volume_sump: 10,
        volume_sump_fill_percent: 50,
        volume_displacement_percent: 10,
      },
    });
    const parsedVol = JSON.parse(volRes.content[0].text);
    assert.equal(parsedVol.system_volume.net_volume_gal, 47.7);

    const prodsRes = await client.callTool({
      name: 'list_dosing_products',
      arguments: { parameter: 'alkalinity' },
    });
    const prods = JSON.parse(prodsRes.content[0].text).products;
    assert.ok(prods.some((p) => p.key === 'esv_b_ionic_alk'));

    const recsRes = await client.callTool({
      name: 'get_dosing_recommendations',
      arguments: { recover_to_target: true, recovery_days: 7 },
    });
    const recsJson = JSON.parse(recsRes.content[0].text);
    assert.equal(recsJson.system_volume.net_volume_gal, 47.7);
  } finally {
    await transport.close().catch(() => {});
    await client.close().catch(() => {});
    await srv.close();
  }
});

test('Maintenance, automated dosing, livestock, and chart event markers work via REST API', async () => {
  const srv = await startTestServer();
  try {
    // Create doser channel & change its setting
    const chRes = await fetch(`${srv.baseUrl}/api/dosing/channels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Calcium Doser',
        supplement: 'BRS Calcium Chloride',
        parameter_key: 'calcium',
        daily_amount: 18,
        changed_at: '2026-12-02T10:00:00.000Z',
      }),
    });
    assert.equal(chRes.status, 201);
    const { channel } = await chRes.json();

    const updChRes = await fetch(`${srv.baseUrl}/api/dosing/channels/${channel.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        daily_amount: 22,
        changed_at: '2026-12-05T10:00:00.000Z',
        note: 'Calcium dipped to 395',
      }),
    });
    assert.equal(updChRes.status, 200);

    // Create & complete a maintenance task
    const taskRes = await fetch(`${srv.baseUrl}/api/maintenance/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Swap GFO', category: 'filtration', interval_days: 21 }),
    });
    assert.equal(taskRes.status, 201);
    const { task } = await taskRes.json();

    const compRes = await fetch(`${srv.baseUrl}/api/maintenance/tasks/${task.id}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed_at: '2026-12-04T12:00:00.000Z', details: '1/2 cup' }),
    });
    assert.equal(compRes.status, 201);

    // Add livestock
    const liveRes = await fetch(`${srv.baseUrl}/api/livestock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Midas Blenny',
        category: 'fish',
        acquired_at: '2026-12-03T16:00:00.000Z',
        status: 'quarantine',
      }),
    });
    assert.equal(liveRes.status, 201);

    // History returns unified chronological chart events scoped properly
    const histRes = await fetch(`${srv.baseUrl}/api/history?parameter=calcium`);
    assert.equal(histRes.status, 200);
    const hist = await histRes.json();
    assert.equal(hist.events.length, 4); // 2 calcium dosing logs + 1 maintenance + 1 livestock
    assert.deepEqual(
      hist.events.map((e) => e.type),
      ['dosing', 'livestock', 'maintenance', 'dosing']
    );

    // Alkalinity history excludes calcium-specific dosing events
    const alkHistRes = await fetch(`${srv.baseUrl}/api/history?parameter=alkalinity`);
    const alkHist = await alkHistRes.json();
    assert.equal(alkHist.events.length, 2); // maintenance + livestock only
  } finally {
    await srv.close();
  }
});

test('Livestock and Full Tank Shot photo progression upload, variants, edit, and delete work via REST API', async () => {
  const srv = await startTestServer();
  try {
    const liveRes = await fetch(`${srv.baseUrl}/api/livestock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Walt Disney Acro', category: 'coral' }),
    });
    const { item: coral } = await liveRes.json();

    // Upload 2 dated progression photos for the coral
    const fd1 = new FormData();
    fd1.append('original', new Blob([Buffer.from('orig-day1')], { type: 'image/jpeg' }), 'day1.jpg');
    fd1.append('large', new Blob([Buffer.from('large-day1')], { type: 'image/webp' }), 'large.webp');
    fd1.append('thumb', new Blob([Buffer.from('thumb-day1')], { type: 'image/webp' }), 'thumb.webp');
    fd1.append('taken_at', '2026-10-01T12:00:00.000Z');
    fd1.append('title', 'Frag added');
    fd1.append('width', '4000');
    fd1.append('height', '3000');

    const up1 = await fetch(`${srv.baseUrl}/api/livestock/${coral.id}/photos`, {
      method: 'POST',
      body: fd1,
    });
    assert.equal(up1.status, 201);
    const { photo: p1 } = await up1.json();
    assert.equal(p1.has_large, true);
    assert.equal(p1.has_thumb, true);
    assert.equal(p1.width, 4000);
    assert.equal(p1.height, 3000);

    // Verify all 3 variants serve exact bytes
    const thumbRes = await fetch(`${srv.baseUrl}${p1.thumb_url}`);
    assert.equal(thumbRes.status, 200);
    assert.equal(await thumbRes.text(), 'thumb-day1');

    const largeRes = await fetch(`${srv.baseUrl}${p1.large_url}`);
    assert.equal(largeRes.status, 200);
    assert.equal(await largeRes.text(), 'large-day1');

    const origRes = await fetch(`${srv.baseUrl}${p1.original_url}?download=1`);
    assert.equal(origRes.status, 200);
    assert.match(origRes.headers.get('content-disposition') || '', /attachment; filename="day1\.jpg"/);
    assert.equal(await origRes.text(), 'orig-day1');

    // Second progression photo
    const fd2 = new FormData();
    fd2.append('original', new Blob([Buffer.from('orig-day60')], { type: 'image/png' }), 'day60.png');
    fd2.append('taken_at', '2026-12-01T12:00:00.000Z');
    fd2.append('title', 'Encrusting');
    const up2 = await fetch(`${srv.baseUrl}/api/livestock/${coral.id}/photos`, {
      method: 'POST',
      body: fd2,
    });
    assert.equal(up2.status, 201);

    // Livestock list reflects photo count & latest thumbnail
    const invRes = await fetch(`${srv.baseUrl}/api/livestock`);
    const inv = await invRes.json();
    assert.equal(inv.livestock[0].photo_count, 2);
    assert.equal(inv.livestock[0].latest_photo.title, 'Encrusting');

    // Full Tank Shot upload & progression
    const ftsFd = new FormData();
    ftsFd.append('original', new Blob([Buffer.from('fts-original')], { type: 'image/jpeg' }), 'fts.jpg');
    ftsFd.append('thumb', new Blob([Buffer.from('fts-thumb')], { type: 'image/webp' }), 'thumb.webp');
    ftsFd.append('taken_at', '2026-12-10T18:00:00.000Z');
    ftsFd.append('title', 'December FTS');
    const ftsUp = await fetch(`${srv.baseUrl}/api/tank-photos`, { method: 'POST', body: ftsFd });
    assert.equal(ftsUp.status, 201);
    const { photo: fts } = await ftsUp.json();

    const ftsListRes = await fetch(`${srv.baseUrl}/api/tank-photos`);
    const ftsList = await ftsListRes.json();
    assert.equal(ftsList.photos.length, 1);

    // Patch date/notes
    const patchRes = await fetch(`${srv.baseUrl}/api/photos/${fts.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: 'All corals open' }),
    });
    assert.equal(patchRes.status, 200);
    const { photo: patched } = await patchRes.json();
    assert.equal(patched.notes, 'All corals open');

    // Export JSON includes photos
    const expRes = await fetch(`${srv.baseUrl}/api/export?format=json`);
    const expJson = await expRes.json();
    assert.equal(expJson.photos.length, 3);

    // Delete tank photo
    const delRes = await fetch(`${srv.baseUrl}/api/photos/${fts.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    const missingRes = await fetch(`${srv.baseUrl}/api/photos/${fts.id}/original`);
    assert.equal(missingRes.status, 404);

    // Livestock editing & dated notes over time via REST API
    const editLiveRes = await fetch(`${srv.baseUrl}/api/livestock/${coral.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Walt Disney Tenius',
        species: 'Acropora tenuis',
        notes: 'High PAR SPS',
      }),
    });
    assert.equal(editLiveRes.status, 200);
    const { item: editedCoral } = await editLiveRes.json();
    assert.equal(editedCoral.name, 'Walt Disney Tenius');

    const notePost = await fetch(`${srv.baseUrl}/api/livestock/${coral.id}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        noted_at: '2026-12-20T12:00:00.000Z',
        note: 'Seeing bright yellow tips',
      }),
    });
    assert.equal(notePost.status, 201);
    const { note: createdNote } = await notePost.json();

    const notesGet = await fetch(`${srv.baseUrl}/api/livestock/${coral.id}/notes`);
    assert.equal(notesGet.status, 200);
    const notesData = await notesGet.json();
    assert.equal(notesData.notes.length, 1);
    assert.equal(notesData.livestock.note_count, 1);

    const notePatch = await fetch(`${srv.baseUrl}/api/livestock/notes/${createdNote.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'Bright yellow and pink tips' }),
    });
    assert.equal(notePatch.status, 200);

    const noteDel = await fetch(`${srv.baseUrl}/api/livestock/notes/${createdNote.id}`, {
      method: 'DELETE',
    });
    assert.equal(noteDel.status, 200);

    // Whitespace-only livestock name rejected on create and update
    const badCreate = await fetch(`${srv.baseUrl}/api/livestock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '   ' }),
    });
    assert.equal(badCreate.status, 400);

    const badUpdate = await fetch(`${srv.baseUrl}/api/livestock/${coral.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: ' \t\n ' }),
    });
    assert.equal(badUpdate.status, 400);

    // System volume, dosing products catalog, and recommendations via REST API
    const volPatch = await fetch(`${srv.baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volume_unit: 'gal',
        volume_mode: 'total',
        volume_total: 48,
      }),
    });
    assert.equal(volPatch.status, 200);
    const volData = await volPatch.json();
    assert.equal(volData.system_volume.net_volume_gal, 48);

    const prodListRes = await fetch(`${srv.baseUrl}/api/dosing/products`);
    assert.equal(prodListRes.status, 200);
    const prodList = await prodListRes.json();
    const alkProd = prodList.products.find((p) => p.key === 'esv_b_ionic_alk');
    assert.ok(alkProd);

    const customProdRes = await fetch(`${srv.baseUrl}/api/dosing/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: 'BRS',
        name: 'Soda Ash',
        parameter_key: 'alkalinity',
        potency_per_ml_per_gal: 1.4,
        max_daily_ml_per_gal: 1.5,
      }),
    });
    assert.equal(customProdRes.status, 201);

    const alkChRes = await fetch(`${srv.baseUrl}/api/dosing/channels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'B-Ionic Alk',
        product_id: alkProd.id,
        daily_amount: 12,
        changed_at: '2026-12-01T00:00:00.000Z',
      }),
    });
    assert.equal(alkChRes.status, 201);

    for (const [dt, val] of [
      ['2026-12-02T10:00:00.000Z', 8.5],
      ['2026-12-04T10:00:00.000Z', 8.3],
      ['2026-12-06T10:00:00.000Z', 8.1],
    ]) {
      await fetch(`${srv.baseUrl}/api/readings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ measured_at: dt, values: { alkalinity: val } }),
      });
    }

    const recRes = await fetch(
      `${srv.baseUrl}/api/dosing/recommendations?recover_to_target=true&recovery_days=7`
    );
    assert.equal(recRes.status, 200);
    const recData = await recRes.json();
    assert.equal(recData.recommendations.length, 1);
    assert.equal(recData.recommendations[0].ready, true);
    assert.ok(recData.recommendations[0].recommendation.recommended_dose > 12);
  } finally {
    await srv.close();
  }
});
