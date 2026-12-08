import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractOgImage, addOgImages } from '../src/og-image.mjs';

const page = 'https://news.test/story/1';

test('extractOgImage handles both attribute orders', () => {
  assert.equal(extractOgImage('<meta property="og:image" content="https://cdn.test/a.jpg">', page), 'https://cdn.test/a.jpg');
  assert.equal(extractOgImage("<meta content='https://cdn.test/b.jpg' property='og:image' />", page), 'https://cdn.test/b.jpg');
});

test('extractOgImage resolves relative URLs and decodes &amp;', () => {
  assert.equal(extractOgImage('<meta property="og:image" content="/img/c.png?w=1&amp;h=2">', page), 'https://news.test/img/c.png?w=1&h=2');
});

test('extractOgImage falls back to secure_url then twitter:image', () => {
  assert.equal(extractOgImage('<meta property="og:image:secure_url" content="https://cdn.test/s.jpg">', page), 'https://cdn.test/s.jpg');
  assert.equal(extractOgImage('<meta name="twitter:image" content="https://cdn.test/t.jpg">', page), 'https://cdn.test/t.jpg');
});

test('extractOgImage returns null when absent or non-http', () => {
  assert.equal(extractOgImage('<html><head><title>x</title></head></html>', page), null);
  assert.equal(extractOgImage('<meta property="og:image" content="data:image/png;base64,AAA">', page), null);
});

function htmlResponse(html) {
  return { ok: true, status: 200, headers: new Headers({ 'content-type': 'text/html' }), body: new Response(html).body };
}

test('addOgImages only fetches items without an image, tolerates failures', async () => {
  const fetched = [];
  const fetchImpl = async (url) => {
    fetched.push(url);
    if (url === 'https://a.test/') return htmlResponse('<meta property="og:image" content="https://cdn.test/a.jpg">');
    throw new Error('boom');
  };
  const items = [
    { id: '1', url: 'https://a.test/', imageUrl: null },
    { id: '2', url: 'https://b.test/', imageUrl: null },
    { id: '3', url: 'https://c.test/', imageUrl: 'https://cdn.test/feed.jpg' },
  ];
  const { items: enriched, found } = await addOgImages(items, { fetchImpl });
  assert.deepEqual(fetched.sort(), ['https://a.test/', 'https://b.test/']);
  assert.deepEqual(enriched.map((item) => item.imageUrl), ['https://cdn.test/a.jpg', null, 'https://cdn.test/feed.jpg']);
  assert.equal(found, 1);
});

test('addOgImages skips non-HTML responses', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/pdf' }), body: new Response('%PDF').body });
  const { items } = await addOgImages([{ id: '1', url: 'https://pdf.test/x.pdf', imageUrl: null }], { fetchImpl });
  assert.equal(items[0].imageUrl, null);
});

test('addOgImages upgrades feed images declared smaller than minWidth, keeping the feed image as fallback', async () => {
  const fetched = [];
  const fetchImpl = async (url) => {
    fetched.push(url);
    if (url === 'https://tiny.test/') return htmlResponse('<meta property="og:image" content="https://cdn.test/hires.jpg">');
    return htmlResponse('<p>no og here</p>');
  };
  const items = [
    { id: '1', url: 'https://tiny.test/', imageUrl: 'https://cdn.test/tmb.jpg', imageWidth: 90 },
    { id: '2', url: 'https://tiny-no-og.test/', imageUrl: 'https://cdn.test/tmb2.jpg', imageWidth: 90 },
    { id: '3', url: 'https://big.test/', imageUrl: 'https://cdn.test/big.jpg', imageWidth: 1200 },
    { id: '4', url: 'https://unsized.test/', imageUrl: 'https://cdn.test/unsized.jpg', imageWidth: null },
  ];
  const { items: enriched, found } = await addOgImages(items, { fetchImpl, minWidth: 640 });
  assert.deepEqual(fetched.sort(), ['https://tiny-no-og.test/', 'https://tiny.test/']);
  assert.deepEqual(enriched.map((item) => item.imageUrl), [
    'https://cdn.test/hires.jpg',
    'https://cdn.test/tmb2.jpg',
    'https://cdn.test/big.jpg',
    'https://cdn.test/unsized.jpg',
  ]);
  assert.equal(found, 1);
});
