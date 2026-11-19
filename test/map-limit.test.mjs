import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapLimit, readCapped } from '../src/map-limit.mjs';

test('mapLimit keeps order and never exceeds the limit', async () => {
  let inFlight = 0;
  let peak = 0;
  const results = await mapLimit([5, 1, 4, 2, 3, 0], 2, async (delay) => {
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, delay));
    inFlight -= 1;
    return delay * 10;
  });
  assert.deepEqual(results, [50, 10, 40, 20, 30, 0]);
  assert.equal(peak, 2);
});

test('mapLimit handles an empty list', async () => {
  assert.deepEqual(await mapLimit([], 4, async () => 1), []);
});

test('readCapped stops at maxBytes', async () => {
  const body = new Response('x'.repeat(10_000)).body;
  assert.equal((await readCapped(body, 100)).length, 100);
});
