import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, evaluateStatus, slugifyKey } from '../server/db.js';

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
