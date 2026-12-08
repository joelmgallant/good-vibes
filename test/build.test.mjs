import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runBuild, outputDir } from '../src/build.mjs';

const rssXml = readFileSync(new URL('./fixtures/rss.xml', import.meta.url), 'utf8');
const atomXml = readFileSync(new URL('./fixtures/atom.xml', import.meta.url), 'utf8');
const imagesXml = readFileSync(new URL('./fixtures/rss-images.xml', import.meta.url), 'utf8');
const now = new Date('2026-11-18T12:00:00Z');

const sources = [
  { name: 'Fixture News', url: 'https://rss.test/feed', category: 'uplift', type: 'rss' },
  { name: 'Fixture Wonder', url: 'https://atom.test/feed', category: 'wonder', type: 'atom' },
  { name: 'Dead Feed', url: 'https://dead.test/feed', category: 'maker', type: 'rss' },
  { name: 'Image Feed', url: 'https://images.test/feed', category: 'maker', type: 'rss' },
];

const profileFor = (overrides = {}) => ({
  name: 'test',
  title: 'GOOD VIBES',
  intro: 'clyde',
  categories: ['hn', 'uplift', 'maker', 'wonder', 'wholesome'],
  windowHours: { default: 48, wonder: 168 },
  perSourceCap: 5,
  maxItems: 40,
  blocklist: [],
  sources,
  ...overrides,
});

const bodies = { 'https://rss.test/feed': rssXml, 'https://atom.test/feed': atomXml, 'https://images.test/feed': imagesXml };
const fixtureFetch = async (url) =>
  bodies[url]
    ? { ok: true, status: 200, text: async () => bodies[url] }
    : { ok: false, status: 404, text: async () => '' };

const clydeClient = {
  messages: {
    create: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Prime swell today, dude.' }] }),
  },
};

const imageDeps = () => ({
  imgDir: mkdtempSync(join(tmpdir(), 'gv-build-')),
  download: async (url) => Buffer.from(url),
  resize: async (input, output) => writeFileSync(output, readFileSync(input)),
});

test('builds a page from fixtures with Clyde and failures', async () => {
  const { html, report } = await runBuild({ profile: profileFor(), fetchImpl: fixtureFetch, client: clydeClient, now, imageDeps: imageDeps() });
  assert.match(html, /Prime swell today, dude\./);
  assert.match(html, /Reef bounces back after decade of restoration/);
  assert.match(html, /A library hidden in a tram depot/);
  assert.match(html, /Dead Feed wiped out this round/);
  assert.doesNotMatch(html, /sk-ant/);
  assert.equal(report.find((entry) => entry.name === 'Dead Feed').reason, 'HTTP 404');
});

test('returns null html when every feed fails', async () => {
  const deadFetch = async () => ({ ok: false, status: 503, text: async () => '' });
  const { html, report } = await runBuild({ profile: profileFor(), fetchImpl: deadFetch, client: clydeClient, now, imageDeps: imageDeps() });
  assert.equal(html, null);
  assert.ok(report.every((entry) => !entry.ok));
});

test('feed images become thumbnails, the rest get tiles, and a summary is reported', async () => {
  const { html, imageSummary, thumbNames } = await runBuild({ profile: profileFor(), fetchImpl: fixtureFetch, client: clydeClient, now, imageDeps: imageDeps() });
  assert.match(html, /<img class="tile" loading="lazy" alt="" src="img\/[0-9a-f]{16}\.jpg">/);
  assert.match(html, /tile-fallback tile-uplift/);
  assert.equal(thumbNames.size, 5);
  assert.match(imageSummary, /^images: 5\/\d+ \(feed 5, og 0\) · \d+ fallback$/);
});

test('intro none never calls the client and blocklisted titles never render', async () => {
  const explodingClient = { messages: { create: async () => assert.fail('no Claude call for intro none') } };
  const profile = profileFor({ title: 'CRITTERS', intro: 'none', greeting: 'Hello critters', blocklist: ['reef'] });
  const { html, dropped } = await runBuild({ profile, fetchImpl: fixtureFetch, client: explodingClient, now, imageDeps: imageDeps() });
  assert.match(html, /<div class="clyde">Hello critters<\/div>/);
  assert.match(html, /<h1 class="wordmark">CRITTERS<\/h1>/);
  assert.doesNotMatch(html, /Reef bounces back/);
  assert.deepEqual(dropped.map((item) => item.title), ['Reef bounces back after decade of restoration']);
});

test('output goes to dist/ for joel and dist/<name>/ otherwise', () => {
  assert.match(outputDir('joel').pathname, /\/dist\/$/);
  assert.match(outputDir('critters').pathname, /\/dist\/critters\/$/);
});

test('the profile thumbSize and layout reach the thumbnails and the page', async () => {
  const sizes = new Set();
  const deps = { ...imageDeps(), resize: async (input, output, size) => (sizes.add(size), writeFileSync(output, readFileSync(input))) };
  const { html } = await runBuild({ profile: profileFor({ thumbSize: 640, layout: 'cards' }), fetchImpl: fixtureFetch, client: clydeClient, now, imageDeps: deps });
  assert.deepEqual([...sizes], [640]);
  assert.match(html, /<body class="layout-cards">/);
});
