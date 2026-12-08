import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFeed, hnItemToItem } from '../src/normalize.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const now = new Date('2026-11-18T12:00:00Z');
const uplift = { name: 'Fixture News', category: 'uplift' };
const wonder = { name: 'Fixture Wonder', category: 'wonder' };
const hnSource = { name: 'Hacker News', category: 'hn' };

test('RSS: parses items, drops non-http links', () => {
  const items = parseFeed(fixture('rss.xml'), uplift, now);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    id: 'https://example.org/reef',
    title: 'Reef bounces back after decade of restoration',
    url: 'https://www.example.org/reef/?utm_source=rss',
    source: 'Fixture News',
    category: 'uplift',
    publishedAt: '2026-11-17T10:00:00.000Z',
    hn: null,
    imageUrl: null,
    imageWidth: null,
  });
});

test('RSS: decodes entities, strips tags, missing date falls back to now', () => {
  const [, cats] = parseFeed(fixture('rss.xml'), uplift, now);
  assert.equal(cats.title, 'Tom & Jerry adopt a rescue cat');
  assert.equal(cats.publishedAt, now.toISOString());
});

test('Atom: picks alternate link, published then updated', () => {
  const items = parseFeed(fixture('atom.xml'), wonder, now);
  assert.equal(items.length, 2);
  assert.equal(items[0].url, 'https://wonder.example.com/library');
  assert.equal(items[0].publishedAt, '2026-11-16T12:00:00.000Z');
  assert.equal(items[1].url, 'https://wonder.example.com/mushrooms');
  assert.equal(items[1].publishedAt, '2026-11-15T08:30:00.000Z');
  assert.equal(items[1].category, 'wonder');
});

test('garbage XML yields no items rather than throwing', () => {
  assert.deepEqual(parseFeed('<html><body>blocked</body></html>', uplift, now), []);
});

test('HN: maps points, comments, thread, time', () => {
  const item = hnItemToItem(JSON.parse(fixture('hn-item.json')), hnSource);
  assert.deepEqual(item.hn, {
    points: 150,
    comments: 42,
    threadUrl: 'https://news.ycombinator.com/item?id=1',
  });
  assert.equal(item.url, 'https://github.com/someone/kayak');
  assert.equal(item.publishedAt, new Date(1795000000 * 1000).toISOString());
  assert.equal(item.category, 'hn');
});

test('HN: text post links to its thread', () => {
  const item = hnItemToItem({ id: 7, type: 'story', title: 'Ask HN: nice things?', score: 120, time: 1795000000 }, hnSource);
  assert.equal(item.url, 'https://news.ycombinator.com/item?id=7');
  assert.equal(item.hn.comments, 0);
});

test('feed images: media, thumbnail, enclosure, inline, escaped, none', () => {
  const items = parseFeed(fixture('rss-images.xml'), uplift, now);
  assert.deepEqual(
    items.map((item) => item.imageUrl),
    [
      'https://cdn.img.test/a.jpg',
      'https://cdn.img.test/b-thumb.png',
      'https://cdn.img.test/c.webp',
      'https://img.test/uploads/d.jpg',
      'https://cdn.img.test/e.jpg',
      null,
    ],
  );
});

test('HN items start with no image', () => {
  assert.equal(hnItemToItem(JSON.parse(fixture('hn-item.json')), hnSource).imageUrl, null);
});

test('RSS: drops password-protected and private WordPress posts', () => {
  const xml = `<rss><channel>
    <item><title>Protected: Members only</title><link>https://wp.test/a</link></item>
    <item><title>Private: Draft notes</title><link>https://wp.test/b</link></item>
    <item><title>Protected areas grow</title><link>https://wp.test/c</link></item>
  </channel></rss>`;
  const titles = parseFeed(xml, { name: 'WP', category: 'wins' }, new Date('2026-12-07T12:00:00Z')).map((item) => item.title);
  assert.deepEqual(titles, ['Protected areas grow']);
});

test('feed images carry their declared width, or null when the feed gives none', () => {
  const xml = `<rss xmlns:media="http://search.yahoo.com/mrss/"><channel>
    <item><title>Tiny</title><link>https://w.test/a</link><media:thumbnail url="https://cdn.test/a.jpg" width="90" height="90"/></item>
    <item><title>Wide</title><link>https://w.test/b</link><media:content url="https://cdn.test/b.jpg" medium="image" width="1200"/></item>
    <item><title>Unsized</title><link>https://w.test/c</link><enclosure url="https://cdn.test/c.jpg" type="image/jpeg"/></item>
    <item><title>None</title><link>https://w.test/d</link></item>
  </channel></rss>`;
  const widths = parseFeed(xml, uplift, now).map((item) => item.imageWidth);
  assert.deepEqual(widths, [90, 1200, null, null]);
});
