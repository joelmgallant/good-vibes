import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pruneSeen } from '../src/seen.mjs';

const DAY_MS = 86_400_000;

test('drops entries older than maxAge, keeps newer, does not mutate', () => {
  const now = 100 * DAY_MS;
  const seen = { old: now - 15 * DAY_MS, fresh: now - 2 * DAY_MS, edge: now - 14 * DAY_MS };
  const snapshot = { ...seen };
  assert.deepEqual(pruneSeen(seen, now, 14 * DAY_MS), { fresh: now - 2 * DAY_MS, edge: now - 14 * DAY_MS });
  assert.deepEqual(seen, snapshot);
});

test('tolerates junk storage values', () => {
  assert.deepEqual(pruneSeen(null, 1000, 10), {});
  assert.deepEqual(pruneSeen({ bad: 'nope', ok: 995 }, 1000, 10), { ok: 995 });
});
