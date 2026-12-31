import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createDatabase, evaluateStatus, slugifyKey } from '../server/db.js';
import { embedXmpMetadata, extractExifMetadata } from '../server/imageMetadata.js';
import { computeSystemVolume } from '../server/dosingMath.js';

function makeMinimalJpegWithExif({ model = 'Canon EOS R5', dateTime = '2026:11:15 14:22:05' } = {}) {
  // Minimal valid little-endian TIFF with IFD0 (Model + ExifIFDPointer) + ExifIFD (DateTimeOriginal)
  const modelBytes = Buffer.from(`${model}\0`, 'ascii');
  const dateBytes = Buffer.from(`${dateTime}\0`, 'ascii');
  const ifd0Offset = 8;
  const ifd0Size = 2 + 2 * 12 + 4; // 30 bytes
  const exifIfdOffset = ifd0Offset + ifd0Size; // 38
  const exifIfdSize = 2 + 1 * 12 + 4; // 18 bytes
  const dataOffset = exifIfdOffset + exifIfdSize; // 56
  const tiff = Buffer.alloc(dataOffset + modelBytes.length + dateBytes.length);

  tiff.write('II', 0, 'ascii');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(ifd0Offset, 4);

  // IFD0: 2 entries
  tiff.writeUInt16LE(2, ifd0Offset);
  // Entry 0: Model (0x0110), ASCII (2)
  tiff.writeUInt16LE(0x0110, ifd0Offset + 2);
  tiff.writeUInt16LE(2, ifd0Offset + 4);
  tiff.writeUInt32LE(modelBytes.length, ifd0Offset + 6);
  tiff.writeUInt32LE(dataOffset, ifd0Offset + 10);
  // Entry 1: ExifIFDPointer (0x8769), LONG (4)
  tiff.writeUInt16LE(0x8769, ifd0Offset + 14);
  tiff.writeUInt16LE(4, ifd0Offset + 16);
  tiff.writeUInt32LE(1, ifd0Offset + 18);
  tiff.writeUInt32LE(exifIfdOffset, ifd0Offset + 22);
  tiff.writeUInt32LE(0, ifd0Offset + 26);

  // ExifIFD: 1 entry (DateTimeOriginal 0x9003)
  tiff.writeUInt16LE(1, exifIfdOffset);
  tiff.writeUInt16LE(0x9003, exifIfdOffset + 2);
  tiff.writeUInt16LE(2, exifIfdOffset + 4);
  tiff.writeUInt32LE(dateBytes.length, exifIfdOffset + 6);
  tiff.writeUInt32LE(dataOffset + modelBytes.length, exifIfdOffset + 10);
  tiff.writeUInt32LE(0, exifIfdOffset + 14);

  modelBytes.copy(tiff, dataOffset);
  dateBytes.copy(tiff, dataOffset + modelBytes.length);

  const exifPayload = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff]);
  const app1Header = Buffer.alloc(4);
  app1Header[0] = 0xff;
  app1Header[1] = 0xe1;
  app1Header.writeUInt16BE(exifPayload.length + 2, 2);

  // Minimal SOI + APP1(Exif) + SOS + EOI
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    app1Header,
    exifPayload,
    Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xff, 0xd9]),
  ]);
}

test('evaluateStatus handles target bounds and edge cases', () => {
  assert.equal(evaluateStatus(8.5, 8.0, 9.5), 'in_range');
  assert.equal(evaluateStatus(8.0, 8.0, 9.5), 'in_range');
  assert.equal(evaluateStatus(9.5, 8.0, 9.5), 'in_range');
  assert.equal(evaluateStatus(7.9, 8.0, 9.5), 'low');
  assert.equal(evaluateStatus(9.6, 8.0, 9.5), 'high');
  assert.equal(evaluateStatus(null, 8.0, 9.5), 'no_data');
  assert.equal(evaluateStatus(5, null, 10), 'in_range');
  assert.equal(evaluateStatus(12, null, 10), 'high');
});

test('slugifyKey normalizes custom parameter names', () => {
  assert.equal(slugifyKey('  Strontium (Sr) '), 'strontium_sr');
  assert.equal(slugifyKey('Alkalinity'), 'alkalinity');
});

test('dosing channel update logs only when daily_amount changes', () => {
  const store = createDatabase(':memory:');
  try {
    const ch = store.createDosingChannel({
      name: 'Magnesium Doser',
      supplement: 'Randy Mg',
      parameter_key: 'magnesium',
      daily_amount: 10,
    });
    assert.equal(store.listDosingLogs({ channel_id: ch.id }).length, 1);

    // Updating only schedule_note without changing daily_amount does NOT add a change log
    const noAmountChange = store.updateDosingChannel(ch.id, {
      schedule_note: '12 doses/day',
    });
    assert.equal(noAmountChange.logged_change, null);
    assert.equal(store.listDosingLogs({ channel_id: ch.id }).length, 1);

    // Changing daily_amount DOES record a previous -> new change log
    const withAmountChange = store.updateDosingChannel(ch.id, {
      daily_amount: 14,
      note: 'Mg dropped to 1230',
    });
    assert.equal(withAmountChange.logged_change.previous_amount, 10);
    assert.equal(withAmountChange.logged_change.new_amount, 14);
    assert.equal(store.listDosingLogs({ channel_id: ch.id }).length, 2);
  } finally {
    store.close();
  }
});

test('logReadings skips empty values and rejects invalid timestamps or unknown parameters', () => {
  const store = createDatabase(':memory:');
  try {
    const inserted = store.logReadings({
      values: { alkalinity: 8.5, calcium: '', nitrate: null, magnesium: undefined },
    });
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].parameter_key, 'alkalinity');

    assert.throws(
      () => store.logReadings({ values: { unknown_param: 1 } }),
      /Unknown parameter/
    );
    assert.throws(
      () => store.logReadings({ values: { alkalinity: 8.5 }, measured_at: 'not-a-date' }),
      /Invalid measured_at/
    );
    assert.throws(
      () => store.logReadings({ values: {} }),
      /At least one parameter value/
    );
  } finally {
    store.close();
  }
});

test('completeMaintenanceTask advances next_due_at by interval_days', () => {
  const store = createDatabase(':memory:');
  try {
    const task = store.createMaintenanceTask({
      title: 'Clean Wavemakers',
      category: 'equipment',
      interval_days: 30,
    });
    const completedAt = '2026-12-01T12:00:00.000Z';
    const result = store.completeMaintenanceTask(task.id, { completed_at: completedAt });
    assert.equal(result.task.last_completed_at, completedAt);
    assert.equal(result.task.next_due_at, '2026-12-31T12:00:00.000Z');
  } finally {
    store.close();
  }
});

test('photo storage saves original/large/thumb variants, falls back cleanly, and cleans up on delete', () => {
  const store = createDatabase(':memory:');
  try {
    const coral = store.createLivestock({ name: 'Torch Coral', category: 'coral' });
    const origBuf = Buffer.from('fake-original-image-bytes');
    const largeBuf = Buffer.from('fake-large-webp');
    const thumbBuf = Buffer.from('fake-thumb-webp');

    const p1 = store.createPhoto({
      scope: 'livestock',
      livestock_id: coral.id,
      taken_at: '2026-12-01T12:00:00.000Z',
      title: 'Day 1',
      original: { filename: 'torch.jpg', mimeType: 'image/jpeg', buffer: origBuf },
      large: { filename: 'large.webp', mimeType: 'image/webp', buffer: largeBuf },
      thumb: { filename: 'thumb.webp', mimeType: 'image/webp', buffer: thumbBuf },
      width: 4032,
      height: 3024,
    });

    assert.equal(p1.has_large, true);
    assert.equal(p1.has_thumb, true);
    assert.equal(p1.original_size, origBuf.length);

    const thumbInfo = store.getPhotoVariantFile(p1.id, 'thumb');
    const largeInfo = store.getPhotoVariantFile(p1.id, 'large');
    const origInfo = store.getPhotoVariantFile(p1.id, 'original');
    assert.equal(fs.readFileSync(thumbInfo.filePath).toString(), 'fake-thumb-webp');
    assert.equal(fs.readFileSync(largeInfo.filePath).toString(), 'fake-large-webp');
    assert.equal(fs.readFileSync(origInfo.filePath).toString(), 'fake-original-image-bytes');

    const listed = store.listLivestock();
    assert.equal(listed[0].photo_count, 1);
    assert.equal(listed[0].latest_photo.id, p1.id);

    // Deleting livestock removes attached photo files from disk too
    assert.equal(store.deleteLivestock(coral.id), true);
    assert.equal(fs.existsSync(origInfo.filePath), false);
    assert.equal(fs.existsSync(thumbInfo.filePath), false);

    // Full tank shot without pre-rendered variants falls back to original and emits chart event
    const fts = store.createPhoto({
      scope: 'tank',
      taken_at: '2026-12-05T15:00:00.000Z',
      title: 'Month 3 FTS',
      original: { filename: 'fts.png', mimeType: 'image/png', buffer: origBuf },
    });
    assert.equal(fts.has_large, false);
    assert.equal(fts.has_thumb, false);
    const ftsThumb = store.getPhotoVariantFile(fts.id, 'thumb');
    assert.equal(fs.readFileSync(ftsThumb.filePath).toString(), 'fake-original-image-bytes');

    const events = store.getEvents();
    assert.ok(events.some((ev) => ev.type === 'tank_photo' && ev.title === 'Month 3 FTS'));

    assert.throws(
      () =>
        store.createPhoto({
          scope: 'tank',
          original: { filename: 'doc.pdf', mimeType: 'application/pdf', buffer: origBuf },
        }),
      /Only image uploads/
    );

    assert.equal(store.deletePhoto(fts.id), true);
    assert.equal(fs.existsSync(ftsThumb.filePath), false);
  } finally {
    store.close();
  }
});

test('photos are organized into livestock/tank folders, preserve EXIF, and embed livestock XMP metadata', () => {
  const store = createDatabase(':memory:');
  try {
    const jpegWithExif = makeMinimalJpegWithExif({
      model: 'Nikon Z7',
      dateTime: '2026:11:15 14:22:05',
    });
    const parsedExif = extractExifMetadata(jpegWithExif);
    assert.equal(parsedExif.model, 'Nikon Z7');
    assert.ok(parsedExif.taken_at_exif.startsWith('2026-11-15'));

    const coral = store.createLivestock({
      name: 'Green Hammer Coral',
      species: 'Euphyllia parancora',
      category: 'coral',
      placement: 'Mid rockwork',
    });

    // Omit taken_at so it falls back to EXIF DateTimeOriginal
    const photo = store.createPhoto({
      scope: 'livestock',
      livestock_id: coral.id,
      title: 'Day 1 frag',
      notes: 'Great polyp extension',
      original: { filename: 'hammer.jpg', mimeType: 'image/jpeg', buffer: jpegWithExif },
    });

    assert.equal(photo.livestock_name, 'Green Hammer Coral');
    assert.equal(photo.livestock_species, 'Euphyllia parancora');
    assert.equal(photo.exif.model, 'Nikon Z7');
    assert.ok(photo.taken_at.startsWith('2026-11-15'));

    // Verify organized folder structure on disk
    const origInfo = store.getPhotoVariantFile(photo.id, 'original');
    const relOrig = path.relative(store.photoDirectory, origInfo.filePath);
    assert.match(relOrig, /^originals[\\/]livestock[\\/]\d+-green_hammer_coral[\\/]/);

    // Verify original EXIF is preserved AND XMP metadata with livestock details is embedded
    const storedBytes = fs.readFileSync(origInfo.filePath);
    const exifAfterEmbed = extractExifMetadata(storedBytes);
    assert.equal(exifAfterEmbed.model, 'Nikon Z7');
    const storedText = storedBytes.toString('utf8');
    assert.match(storedText, /Green Hammer Coral/);
    assert.match(storedText, /Euphyllia parancora/);
    assert.match(storedText, /Mid rockwork/);

    // Updating livestock name syncs XMP metadata inside stored file
    store.updateLivestock(coral.id, { name: 'Neon Green Hammer' });
    const updatedBytes = fs.readFileSync(origInfo.filePath).toString('utf8');
    assert.match(updatedBytes, /Neon Green Hammer/);

    // Full Tank Shot folder organization by YYYY-MM
    const fts = store.createPhoto({
      scope: 'tank',
      taken_at: '2026-12-20T18:00:00.000Z',
      title: 'Holiday FTS',
      original: { filename: 'fts.jpg', mimeType: 'image/jpeg', buffer: jpegWithExif },
    });
    const ftsOrig = store.getPhotoVariantFile(fts.id, 'original');
    const relFts = path.relative(store.photoDirectory, ftsOrig.filePath);
    assert.match(relFts, /^originals[\\/]tank[\\/]2026-12[\\/]/);

    // PNG XMP embedding works cleanly
    const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fakePng = Buffer.concat([
      pngSig,
      Buffer.from([0, 0, 0, 13]),
      Buffer.from('IHDR'),
      ihdr,
      Buffer.from([0, 0, 0, 0]),
      Buffer.from([0, 0, 0, 0]),
      Buffer.from('IEND'),
      Buffer.from([0, 0, 0, 0]),
    ]);
    const pngWithXmp = embedXmpMetadata(fakePng, 'image/png', {
      scope: 'livestock',
      livestock_name: 'Bubble Tip Anemone',
    });
    assert.match(pngWithXmp.toString('utf8'), /XML:com\.adobe\.xmp/);
    assert.match(pngWithXmp.toString('utf8'), /Bubble Tip Anemone/);
  } finally {
    store.close();
  }
});

test('livestock notes over time can be added, updated, listed, and deleted', () => {
  const store = createDatabase(':memory:');
  try {
    const fish = store.createLivestock({ name: 'Midas Blenny', category: 'fish' });
    const n1 = store.addLivestockNote(fish.id, {
      noted_at: '2026-12-01T10:00:00.000Z',
      note: 'Started eating frozen mysis',
    });
    const n2 = store.addLivestockNote(fish.id, {
      noted_at: '2026-12-10T10:00:00.000Z',
      note: 'Moved from quarantine to display',
    });

    const listed = store.listLivestockNotes(fish.id, { order: 'asc' });
    assert.equal(listed.length, 2);
    assert.equal(listed[0].id, n1.id);

    const inv = store.listLivestock();
    assert.equal(inv[0].note_count, 2);
    assert.equal(inv[0].latest_note.id, n2.id);

    const updated = store.updateLivestockNote(n1.id, { note: 'Eating mysis & pellets' });
    assert.equal(updated.note, 'Eating mysis & pellets');

    assert.equal(store.deleteLivestockNote(n2.id), true);
    assert.equal(store.listLivestockNotes(fish.id).length, 1);

    // Reject whitespace-only livestock names
    assert.throws(() => store.createLivestock({ name: '   ' }), /Livestock name is required/);
    assert.throws(() => store.updateLivestock(fish.id, { name: '  \t ' }), /Livestock name is required/);
  } finally {
    store.close();
  }
});

test('system volume calculation handles gal, L, and display/sump/displacement breakdown', () => {
  const directL = computeSystemVolume({ volume_unit: 'L', volume_mode: 'total', volume_total: '189.270589' });
  assert.equal(directL.net_volume_gal, 50);

  const breakdown = computeSystemVolume({
    volume_unit: 'gal',
    volume_mode: 'breakdown',
    volume_display: '48',
    volume_sump: '20',
    volume_sump_fill_percent: '60',
    volume_displacement_percent: '15',
  });
  // gross = 48 + 20 * 0.6 = 60; net = 60 * 0.85 = 51
  assert.equal(breakdown.gross_volume, 60);
  assert.equal(breakdown.net_volume, 51);
  assert.equal(breakdown.net_volume_gal, 51);
});

test('dosing recommendations enforce confidence gate, hold-steady, 7d recovery, and safety caps', () => {
  const store = createDatabase(':memory:');
  try {
    store.updateSettings({
      volume_unit: 'gal',
      volume_mode: 'total',
      volume_total: '48',
    });

    const products = store.listDosingProducts();
    const alkProd = products.find((p) => p.key === 'esv_b_ionic_alk');
    const caProd = products.find((p) => p.key === 'esv_b_ionic_ca');
    const no3Prod = products.find((p) => p.key === 'esv_b_ionic_nitrate');
    assert.equal(alkProd.potency_per_ml_per_gal, 2.07);
    assert.equal(alkProd.max_daily_ml_per_gal, 1.0);
    assert.equal(caProd.potency_per_ml_per_gal, 16);
    assert.equal(caProd.potency_verified, false);
    assert.equal(no3Prod.potency_per_ml_per_gal, 0.05);

    const alkCh = store.createDosingChannel({
      name: 'Alk Doser',
      product_id: alkProd.id,
      daily_amount: 10,
      changed_at: '2026-12-01T00:00:00.000Z',
    });
    const caCh = store.createDosingChannel({
      name: 'Ca Doser',
      product_id: caProd.id,
      daily_amount: 10,
      changed_at: '2026-12-01T00:00:00.000Z',
    });

    // Only 2 readings -> insufficient_data, recommendation must be null
    store.logReadings({ values: { alkalinity: 8.5, calcium: 480 }, measured_at: '2026-12-02T12:00:00.000Z' });
    store.logReadings({ values: { alkalinity: 8.3, calcium: 475 }, measured_at: '2026-12-04T12:00:00.000Z' });
    let recs = store.getDosingRecommendations({ recoverToTarget: true, recoveryDays: 7 });
    const alkPending = recs.recommendations.find((r) => r.channel.id === alkCh.id);
    assert.equal(alkPending.ready, false);
    assert.equal(alkPending.status, 'insufficient_data');
    assert.equal(alkPending.recommendation, null);

    // 3rd reading spanning >= 3 days -> ready
    store.logReadings({ values: { alkalinity: 8.1, calcium: 470 }, measured_at: '2026-12-05T12:00:00.000Z' });
    recs = store.getDosingRecommendations({ recoverToTarget: false, recoveryDays: 7 });
    const alkSteady = recs.recommendations.find((r) => r.channel.id === alkCh.id);
    const caRec = recs.recommendations.find((r) => r.channel.id === caCh.id);
    assert.equal(alkSteady.ready, true);
    // Drift is roughly -0.133 dKH/day -> hold steady > 10 mL/day
    assert.ok(alkSteady.recommendation.drift_per_day < -0.1);
    assert.ok(alkSteady.recommendation.hold_steady_dose > 10);
    assert.ok(
      alkSteady.recommendation.hold_steady_range[0] < alkSteady.recommendation.hold_steady_range[1]
    );

    // With recover_to_target over 7 days (latest 8.1 vs midpoint 8.75) -> slightly higher than hold_steady
    const recsRec = store.getDosingRecommendations({ recoverToTarget: true, recoveryDays: 7 });
    const alkWithRec = recsRec.recommendations.find((r) => r.channel.id === alkCh.id);
    assert.ok(alkWithRec.recommendation.recovery_dose > alkSteady.recommendation.hold_steady_dose);

    // Calcium is above target max (470 > 450 ppm) -> increase blocked!
    assert.equal(caRec.recommendation.is_above_target, true);
    assert.equal(caRec.recommendation.capped_above_target, true);
    assert.equal(caRec.recommendation.recommended_dose, 10);

    // Water change resets the baseline window -> confidence returns to insufficient_data
    store.completeMaintenanceTask(null, {
      title: 'Water Change',
      category: 'water_change',
      completed_at: '2026-12-06T00:00:00.000Z',
    });
    const afterWc = store.getDosingRecommendations();
    const alkAfterWc = afterWc.recommendations.find((r) => r.channel.id === alkCh.id);
    assert.equal(alkAfterWc.ready, false);
    assert.equal(alkAfterWc.window_start_reason, 'water_change');
  } finally {
    store.close();
  }
});
