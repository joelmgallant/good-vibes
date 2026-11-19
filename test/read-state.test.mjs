import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pruneOld, markIn, toggleIn } from '../src/read-state.mjs';

const DAY_MS = 86_400_000;

test('pruneOld drops entries older than maxAge, keeps newer, does not mutate', () => {
  const now = 100 * DAY_MS;
  const marks = { old: now - 15 * DAY_MS, fresh: now - 2 * DAY_MS, edge: now - 14 * DAY_MS };
  const snapshot = { ...marks };
  assert.deepEqual(pruneOld(marks, now, 14 * DAY_MS), { fresh: now - 2 * DAY_MS, edge: now - 14 * DAY_MS });
  assert.deepEqual(marks, snapshot);
});

test('pruneOld tolerates junk storage values', () => {
  assert.deepEqual(pruneOld(null, 1000, 10), {});
  assert.deepEqual(pruneOld({ bad: 'nope', ok: 995 }, 1000, 10), { ok: 995 });
});

test('markIn adds once and keeps the first timestamp', () => {
  const once = markIn({}, 'a', 5);
  assert.deepEqual(once, { a: 5 });
  assert.deepEqual(markIn(once, 'a', 9), { a: 5 });
});

test('toggleIn adds then removes without mutating', () => {
  const start = { b: 1 };
  const added = toggleIn(start, 'a', 7);
  assert.deepEqual(added, { b: 1, a: 7 });
  assert.deepEqual(toggleIn(added, 'a', 8), { b: 1 });
  assert.deepEqual(start, { b: 1 });
});
