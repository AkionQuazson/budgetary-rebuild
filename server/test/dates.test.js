import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, firstIndexOnOrAfter, isDate, isMonth, occurrence } from '../src/dates.js';

test('isDate rejects impossible dates and accepts leap days', () => {
  assert.equal(isDate('2026-02-28'), true);
  assert.equal(isDate('2026-02-29'), false);
  assert.equal(isDate('2028-02-29'), true);
  assert.equal(isDate('2026-13-01'), false);
  assert.equal(isDate('2026-1-01'), false);
  assert.equal(isMonth('2026-12'), true);
  assert.equal(isMonth('2026-00'), false);
});

test('addMonths crosses year boundaries both ways', () => {
  assert.equal(addMonths('2026-11', 2), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(addMonths('2026-03', -15), '2024-12');
});

test('monthly paydays keep the day of month and clamp short months', () => {
  const days = [0, 1, 2, 3, 12].map((i) => occurrence('2026-01-31', 'monthly', i));
  assert.deepEqual(days, ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2027-01-31']);
});

test('weekly and biweekly paydays step by 7 and 14 days across DST', () => {
  assert.equal(occurrence('2026-03-06', 'weekly', 1), '2026-03-13');
  assert.equal(occurrence('2026-03-06', 'biweekly', 2), '2026-04-03');
  assert.equal(occurrence('2026-10-30', 'weekly', 1), '2026-11-06');
});

test('firstIndexOnOrAfter finds the next payday', () => {
  assert.equal(firstIndexOnOrAfter('2026-01-01', 'weekly', '2026-01-08'), 1);
  assert.equal(firstIndexOnOrAfter('2026-01-01', 'weekly', '2026-01-08', { strict: true }), 2);
});
