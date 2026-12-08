import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mixItems, MAX_ITEMS } from '../src/mix.mjs';

const now = new Date('2026-11-18T12:00:00Z');
const hoursAgo = (hours) => new Date(now.getTime() - hours * 3600_000).toISOString();

let counter = 0;
function item(overrides = {}) {
  counter += 1;
  return {
    id: `https://example.com/${counter}`,
    title: `Story ${counter}`,
    url: `https://example.com/${counter}`,
    source: 'Source A',
    category: 'uplift',
    publishedAt: hoursAgo(1),
    hn: null,
    ...overrides,
  };
}

test('48h window, but wonder gets 7 days', () => {
  const oldUplift = item({ category: 'uplift', publishedAt: hoursAgo(72) });
  const oldWonder = item({ category: 'wonder', publishedAt: hoursAgo(72) });
  const ancientWonder = item({ category: 'wonder', publishedAt: hoursAgo(24 * 8) });
  const ids = mixItems([oldUplift, oldWonder, ancientWonder], now).map((mixed) => mixed.id);
  assert.deepEqual(ids, [oldWonder.id]);
});

test('dedupe keeps the copy with HN data', () => {
  const plain = item({ id: 'https://same.com/x', source: 'Show HN', category: 'maker' });
  const withHn = item({ id: 'https://same.com/x', source: 'Hacker News', category: 'hn', hn: { points: 200, comments: 5, threadUrl: 't' } });
  const mixed = mixItems([plain, withHn], now);
  assert.equal(mixed.length, 1);
  assert.equal(mixed[0].hn.points, 200);
});

test('caps 5 per source, newest first', () => {
  const flood = Array.from({ length: 8 }, (_, index) => item({ source: 'Hackaday', category: 'maker', publishedAt: hoursAgo(index + 1) }));
  const mixed = mixItems(flood, now);
  assert.equal(mixed.length, 5);
  assert.deepEqual(mixed.map((mixedItem) => mixedItem.id), flood.slice(0, 5).map((floodItem) => floodItem.id));
});

test('interleaves in category order', () => {
  const wholesome = item({ category: 'wholesome', source: 'W' });
  const hn = item({ category: 'hn', source: 'H' });
  const maker = item({ category: 'maker', source: 'M' });
  assert.deepEqual(mixItems([wholesome, hn, maker], now).map((mixed) => mixed.category), ['hn', 'maker', 'wholesome']);
});

test('round-robin skips exhausted categories', () => {
  const hnNew = item({ category: 'hn', source: 'H', publishedAt: hoursAgo(1) });
  const hnOld = item({ category: 'hn', source: 'H', publishedAt: hoursAgo(2) });
  const uplift = item({ category: 'uplift', source: 'U' });
  assert.deepEqual(mixItems([hnOld, uplift, hnNew], now).map((mixed) => mixed.id), [hnNew.id, uplift.id, hnOld.id]);
});

test('truncates to MAX_ITEMS', () => {
  const many = Array.from({ length: 100 }, (_, index) => item({ source: `S${index % 25}`, category: ['hn', 'uplift', 'maker', 'wonder', 'wholesome'][index % 5] }));
  assert.equal(MAX_ITEMS, 40);
  assert.equal(mixItems(many, now).length, 40);
});

test('a custom config sets window, cap, order and length', () => {
  const config = { categories: ['wins', 'cute'], windowHours: { default: 48, wins: 336 }, perSourceCap: 2, maxItems: 3 };
  const cute = Array.from({ length: 3 }, (_, index) => item({ category: 'cute', source: 'C', publishedAt: hoursAgo(index + 1) }));
  const oldWin = item({ category: 'wins', source: 'W', publishedAt: hoursAgo(24 * 10) });
  const ancientWin = item({ category: 'wins', source: 'W', publishedAt: hoursAgo(24 * 15) });
  const ids = mixItems([...cute, oldWin, ancientWin], now, config).map((mixed) => mixed.id);
  assert.deepEqual(ids, [oldWin.id, cute[0].id, cute[1].id]);
});
