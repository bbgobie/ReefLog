import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTargetRange, formatValue } from '../src/utils/format.js';

test('formatValue formats numbers to configured decimals', () => {
  assert.equal(formatValue(8.456, 1), '8.5');
  assert.equal(formatValue(420, 0), '420');
  assert.equal(formatValue(0.04, 2), '0.04');
  assert.equal(formatValue(null, 2), '—');
});

test('formatTargetRange formats min/max bounds cleanly', () => {
  assert.equal(
    formatTargetRange({ target_min: 8.0, target_max: 9.5, decimals: 1, unit: 'dKH' }),
    '8.0 – 9.5 dKH'
  );
  assert.equal(
    formatTargetRange({ target_min: 0.0, target_max: 0.0, decimals: 2, unit: 'ppm' }),
    '0.00 ppm'
  );
  assert.equal(
    formatTargetRange({ target_min: null, target_max: 0.1, decimals: 2, unit: 'ppm' }),
    '≤ 0.10 ppm'
  );
  assert.equal(
    formatTargetRange({ target_min: null, target_max: null, decimals: 1, unit: 'ppm' }),
    'No target'
  );
});
