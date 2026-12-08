import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPage } from '../src/render.mjs';

const builtAt = new Date('2026-11-18T12:00:00Z');
const items = [
  {
    id: 'https://news.test/a',
    title: '<b>"Tom & Jerry"</b> adopt a cat',
    url: 'https://news.test/a',
    source: 'Good News Network',
    category: 'uplift',
    publishedAt: '2026-11-18T09:00:00.000Z',
    hn: null,
    imageUrl: 'https://cdn.test/cat.jpg',
    thumb: 'img/abc123.jpg',
  },
  {
    id: 'https://github.com/x/kayak',
    title: 'Show HN: Solar kayak',
    url: 'https://github.com/x/kayak',
    source: 'Hacker News',
    category: 'hn',
    publishedAt: '2026-11-18T11:30:00.000Z',
    hn: { points: 150, comments: 42, threadUrl: 'https://news.ycombinator.com/item?id=1' },
    imageUrl: null,
    thumb: null,
  },
];

const render = (overrides = {}) => renderPage({ items, intro: 'Swell is up, dude.', failures: [], builtAt, ...overrides });

test('includes Clyde box, intro and every title', () => {
  const html = render();
  assert.match(html, /CLYDE SEZ/);
  assert.match(html, /Swell is up, dude\./);
  assert.match(html, /Show HN: Solar kayak/);
});

test('escapes titles', () => {
  const html = render();
  assert.match(html, /&lt;b&gt;&quot;Tom &amp; Jerry&quot;&lt;\/b&gt; adopt a cat/);
  assert.doesNotMatch(html, /<b>"Tom/);
});

test('HN rows show points, comments and thread link; others show domain and age', () => {
  const html = render();
  assert.match(html, /150 points/);
  assert.match(html, /href="https:\/\/news\.ycombinator\.com\/item\?id=1"[^>]*>42 comments/);
  assert.match(html, /news\.test · 3h/);
});

test('rows carry data-id for seen memory', () => {
  assert.match(render(), /data-id="https:\/\/news\.test\/a"/);
});

test('footer lists failures only when there are some', () => {
  assert.match(render({ failures: ['Kottke', 'Hackaday'] }), /Kottke, Hackaday wiped out this round/);
  assert.doesNotMatch(render(), /wiped out/);
});

test('is self-contained and mobile ready', () => {
  const html = render();
  assert.match(html, /<meta name="viewport"/);
  assert.doesNotMatch(html, /<script src=/);
  assert.doesNotMatch(html, /<link rel="stylesheet"/);
  assert.match(html, /function pruneOld/);
  assert.match(html, /function toggleIn/);
});

test('rows with a thumbnail render a lazy image tile', () => {
  assert.match(render(), /<img class="tile" loading="lazy" alt="" src="img\/abc123\.jpg">/);
});

test('rows without a thumbnail render a category monogram tile', () => {
  assert.match(render(), /<span class="tile tile-fallback tile-hn" aria-hidden="true">HN<\/span>/);
});

test('tag lives in the meta line and the full title is in the title attribute', () => {
  const html = render();
  assert.match(html, /<span class="meta"><span class="tag tag-hn">hn<\/span>/);
  assert.match(html, /<a class="title" href="https:\/\/github\.com\/x\/kayak" title="Show HN: Solar kayak"/);
});

test('each row has mark-read and dismiss buttons', () => {
  const html = render();
  assert.equal((html.match(/<button type="button" class="act" data-action="toggle-read" aria-label="Mark read" title="Mark read">/g) ?? []).length, 2);
  assert.equal((html.match(/<button type="button" class="act" data-action="dismiss" aria-label="Dismiss" title="Dismiss">/g) ?? []).length, 2);
});

test('header has hide-read toggle and a hidden dismissed-restore link', () => {
  const html = render();
  assert.match(html, /<input type="checkbox" id="hide-read"> hide read/);
  assert.match(html, /<button type="button" id="restore-dismissed" class="restore" hidden><\/button>/);
  assert.doesNotMatch(html, /hide-seen/);
});

test('title and categories come from the profile', () => {
  const html = render({ title: 'CRITTERS', categories: ['cute', 'wins', 'curious'] });
  assert.match(html, /<title>Critters<\/title>/);
  assert.match(html, /<h1 class="wordmark">CRITTERS<\/h1>/);
  assert.match(html, /cute \/ wins \/ curious/);
});

test('defaults keep the personal page header', () => {
  const html = render();
  assert.match(html, /<title>Good Vibes<\/title>/);
  assert.match(html, /<h1 class="wordmark">GOOD VIBES<\/h1>/);
});

test('no intro with a greeting shows the greeting without the Clyde label', () => {
  const html = render({ intro: null, greeting: 'Speak with <Animals>' });
  assert.match(html, /<div class="clyde">Speak with &lt;Animals&gt;<\/div>/);
  assert.doesNotMatch(html, /CLYDE SEZ/);
});

test('no intro and no greeting renders no box', () => {
  assert.doesNotMatch(render({ intro: null }), /class="clyde"/);
});

test('critters categories get monogram tiles', () => {
  const html = render({ items: [{ ...items[1], hn: null, category: 'curious', thumb: null }] });
  assert.match(html, /tile-fallback tile-curious" aria-hidden="true">CR</);
});

test('cards layout marks the body; rows is the default', () => {
  assert.match(render({ layout: 'cards' }), /<body class="layout-cards">/);
  assert.match(render(), /<body>/);
});
