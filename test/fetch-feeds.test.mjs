import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchAll, HN_ITEM_URL } from '../src/fetch-feeds.mjs';

const rssXml = readFileSync(new URL('./fixtures/rss.xml', import.meta.url), 'utf8');
const now = new Date('2026-11-18T12:00:00Z');

const okResponse = (body) => ({
  ok: true,
  status: 200,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  json: async () => body,
});

function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const route = routes[url];
    if (route instanceof Error) throw route;
    if (typeof route === 'number') return { ok: false, status: route, text: async () => '', json: async () => ({}) };
    if (route === undefined) throw new Error(`unexpected url ${url}`);
    return okResponse(route);
  };
  return { fetchImpl, calls };
}

test('rss source succeeds, failures are reported, others still return', async () => {
  const sources = [
    { name: 'Good', url: 'https://good.test/feed', category: 'uplift', type: 'rss' },
    { name: 'Down', url: 'https://down.test/feed', category: 'wonder', type: 'rss' },
    { name: 'Boom', url: 'https://boom.test/feed', category: 'maker', type: 'rss' },
  ];
  const { fetchImpl } = fakeFetch({
    'https://good.test/feed': rssXml,
    'https://down.test/feed': 500,
    'https://boom.test/feed': new Error('socket hang up'),
  });
  const { items, report } = await fetchAll(sources, { fetchImpl, now });
  assert.equal(items.length, 2);
  assert.deepEqual(report, [
    { name: 'Good', ok: true, count: 2 },
    { name: 'Down', ok: false, reason: 'HTTP 500' },
    { name: 'Boom', ok: false, reason: 'socket hang up' },
  ]);
});

test('a feed body that parses to nothing is reported as a failure', async () => {
  const sources = [{ name: 'Blocked', url: 'https://blocked.test/feed', category: 'uplift', type: 'rss' }];
  const { fetchImpl } = fakeFetch({ 'https://blocked.test/feed': '<html>please enable cookies</html>' });
  const { report } = await fetchAll(sources, { fetchImpl, now });
  assert.deepEqual(report, [{ name: 'Blocked', ok: false, reason: 'no items in feed' }]);
});

test('hn-top keeps stories with >= 100 points', async () => {
  const sources = [{ name: 'Hacker News', url: 'https://hn.test/top.json', category: 'hn', type: 'hn-top' }];
  const { fetchImpl } = fakeFetch({
    'https://hn.test/top.json': [1, 2, 3],
    [HN_ITEM_URL(1)]: { id: 1, type: 'story', title: 'Big one', url: 'https://a.test', score: 300, descendants: 10, time: 1795000000 },
    [HN_ITEM_URL(2)]: { id: 2, type: 'story', title: 'Small one', url: 'https://b.test', score: 50, time: 1795000000 },
    [HN_ITEM_URL(3)]: { id: 3, type: 'job', title: 'Hiring', url: 'https://c.test', score: 500, time: 1795000000 },
  });
  const { items, report } = await fetchAll(sources, { fetchImpl, now });
  assert.deepEqual(items.map((item) => item.title), ['Big one']);
  assert.deepEqual(report, [{ name: 'Hacker News', ok: true, count: 1 }]);
});

test('every request sends the user agent and an abort signal', async () => {
  const sources = [{ name: 'Good', url: 'https://good.test/feed', category: 'uplift', type: 'rss' }];
  const { fetchImpl, calls } = fakeFetch({ 'https://good.test/feed': rssXml });
  await fetchAll(sources, { fetchImpl, now });
  assert.equal(calls[0].options.headers['User-Agent'], 'good-vibes-reader/0.1');
  assert.ok(calls[0].options.signal instanceof AbortSignal);
});
