import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runBuild } from '../src/build.mjs';

const rssXml = readFileSync(new URL('./fixtures/rss.xml', import.meta.url), 'utf8');
const atomXml = readFileSync(new URL('./fixtures/atom.xml', import.meta.url), 'utf8');
const now = new Date('2026-11-18T12:00:00Z');

const sources = [
  { name: 'Fixture News', url: 'https://rss.test/feed', category: 'uplift', type: 'rss' },
  { name: 'Fixture Wonder', url: 'https://atom.test/feed', category: 'wonder', type: 'atom' },
  { name: 'Dead Feed', url: 'https://dead.test/feed', category: 'maker', type: 'rss' },
];

const bodies = { 'https://rss.test/feed': rssXml, 'https://atom.test/feed': atomXml };
const fixtureFetch = async (url) =>
  bodies[url]
    ? { ok: true, status: 200, text: async () => bodies[url] }
    : { ok: false, status: 404, text: async () => '' };

const clydeClient = {
  messages: {
    create: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Prime swell today, dude.' }] }),
  },
};

test('builds a page from fixtures with Clyde and failures', async () => {
  const { html, report } = await runBuild({ sources, fetchImpl: fixtureFetch, client: clydeClient, now });
  assert.match(html, /Prime swell today, dude\./);
  assert.match(html, /Reef bounces back after decade of restoration/);
  assert.match(html, /A library hidden in a tram depot/);
  assert.match(html, /Dead Feed wiped out this round/);
  assert.doesNotMatch(html, /sk-ant/);
  assert.equal(report.find((entry) => entry.name === 'Dead Feed').reason, 'HTTP 404');
});

test('returns null html when every feed fails', async () => {
  const deadFetch = async () => ({ ok: false, status: 503, text: async () => '' });
  const { html, report } = await runBuild({ sources, fetchImpl: deadFetch, client: clydeClient, now });
  assert.equal(html, null);
  assert.ok(report.every((entry) => !entry.ok));
});
