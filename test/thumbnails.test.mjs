import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync, readFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { makeThumbnails, pruneThumbnails, thumbName, downloadImage, resizeWithSharp } from '../src/thumbnails.mjs';

let imgDir;
beforeEach(() => {
  imgDir = mkdtempSync(join(tmpdir(), 'gv-thumbs-'));
});

const fakeResize = async (input, output) => copyFileSync(input, output);
const item = (id, imageUrl) => ({ id, url: `https://site.test/${id}`, imageUrl });

test('thumbName is stable, short and jpg', () => {
  assert.match(thumbName('https://cdn.test/a.png'), /^[0-9a-f]{16}\.jpg$/);
  assert.equal(thumbName('https://cdn.test/a.png'), thumbName('https://cdn.test/a.png'));
});

test('thumbName differs by size, so a bigger profile never reuses a small thumb', () => {
  assert.notEqual(thumbName('https://cdn.test/a.png', 240), thumbName('https://cdn.test/a.png', 640));
});

test('makeThumbnails passes its size to resize', async () => {
  const sizes = [];
  const resize = async (input, output, size) => {
    sizes.push(size);
    copyFileSync(input, output);
  };
  const { items } = await makeThumbnails([item('s', 'https://cdn.test/s.jpg')], { imgDir, download: async () => Buffer.from('x'), resize, size: 640 });
  assert.deepEqual(sizes, [640]);
  assert.equal(items[0].thumb, `img/${thumbName('https://cdn.test/s.jpg', 640)}`);
});

test('downloads, resizes and sets thumb relative to dist', async () => {
  const downloads = [];
  const download = async (url) => {
    downloads.push(url);
    return Buffer.from(`bytes of ${url}`);
  };
  const { items, made, reused, failed } = await makeThumbnails(
    [item('a', 'https://cdn.test/a.png'), item('b', null)],
    { imgDir, download, resize: fakeResize },
  );
  const expectedName = thumbName('https://cdn.test/a.png');
  assert.equal(items[0].thumb, `img/${expectedName}`);
  assert.equal(items[1].thumb, null);
  assert.equal(readFileSync(join(imgDir, expectedName), 'utf8'), 'bytes of https://cdn.test/a.png');
  assert.deepEqual({ made, reused, failed }, { made: 1, reused: 0, failed: 0 });
  assert.deepEqual(downloads, ['https://cdn.test/a.png']);
  assert.deepEqual(readdirSync(imgDir), [expectedName], 'no temp files left behind');
});

test('reuses an existing thumbnail without downloading', async () => {
  writeFileSync(join(imgDir, thumbName('https://cdn.test/cached.jpg')), 'old');
  const download = async () => assert.fail('should not download');
  const { items, reused } = await makeThumbnails([item('c', 'https://cdn.test/cached.jpg')], { imgDir, download, resize: fakeResize });
  assert.equal(items[0].thumb, `img/${thumbName('https://cdn.test/cached.jpg')}`);
  assert.equal(reused, 1);
});

test('download or resize failure leaves thumb null and no files', async () => {
  const { items, failed } = await makeThumbnails(
    [item('d', 'https://cdn.test/d.jpg'), item('e', 'https://cdn.test/e.jpg')],
    {
      imgDir,
      download: async (url) => {
        if (url.endsWith('d.jpg')) throw new Error('404');
        return Buffer.from('fine');
      },
      resize: async () => {
        throw new Error('unsupported format');
      },
    },
  );
  assert.deepEqual(items.map((entry) => entry.thumb), [null, null]);
  assert.equal(failed, 2);
  assert.deepEqual(readdirSync(imgDir), []);
});

test('pruneThumbnails removes unreferenced jpgs only', () => {
  for (const name of ['keep.jpg', 'stale.jpg', 'notes.txt']) writeFileSync(join(imgDir, name), 'x');
  const removed = pruneThumbnails(imgDir, new Set(['keep.jpg']));
  assert.equal(removed, 1);
  assert.deepEqual(readdirSync(imgDir).sort(), ['keep.jpg', 'notes.txt']);
});

test('pruneThumbnails tolerates a missing directory', () => {
  assert.equal(pruneThumbnails(join(imgDir, 'nope'), new Set()), 0);
});

const imageResponse = (contentType, bytes) => ({
  ok: true,
  status: 200,
  headers: new Headers({ 'content-type': contentType }),
  body: new Response(Buffer.alloc(bytes, 1)).body,
});

test('downloadImage rejects non-images, SVG, oversized and HTTP errors', async () => {
  await assert.rejects(downloadImage('u', { fetchImpl: async () => imageResponse('text/html', 10) }), /not an image/);
  await assert.rejects(downloadImage('u', { fetchImpl: async () => imageResponse('image/svg+xml', 10) }), /not an image/);
  await assert.rejects(downloadImage('u', { fetchImpl: async () => imageResponse('image/jpeg', 2000), maxBytes: 1000 }), /too large/);
  await assert.rejects(downloadImage('u', { fetchImpl: async () => ({ ok: false, status: 403, headers: new Headers() }) }), /HTTP 403/);
  const bytes = await downloadImage('u', { fetchImpl: async () => imageResponse('image/webp', 500) });
  assert.equal(bytes.length, 500);
});


const makeImage = (path, width, height) =>
  sharp({ create: { width, height, channels: 3, background: '#3a86ff' } }).png().toFile(path);

test('resizeWithSharp fits inside 240px as a JPEG', async () => {
  const input = join(imgDir, 'big.png');
  const output = join(imgDir, 'big.jpg');
  await makeImage(input, 800, 600);
  await resizeWithSharp(input, output);
  const meta = await sharp(output).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['jpeg', 240, 180]);
});

test('resizeWithSharp takes a larger long side', async () => {
  const input = join(imgDir, 'wide.png');
  const output = join(imgDir, 'wide.jpg');
  await makeImage(input, 800, 600);
  await resizeWithSharp(input, output, 640);
  const meta = await sharp(output).metadata();
  assert.deepEqual([meta.width, meta.height], [640, 480]);
});

test('resizeWithSharp never enlarges', async () => {
  const input = join(imgDir, 'small.png');
  const output = join(imgDir, 'small.jpg');
  await makeImage(input, 100, 100);
  await resizeWithSharp(input, output);
  const meta = await sharp(output).metadata();
  assert.deepEqual([meta.width, meta.height], [100, 100]);
});

test('resizeWithSharp rejects bytes that are not an image', async () => {
  const input = join(imgDir, 'junk.bin');
  writeFileSync(input, 'not an image');
  await assert.rejects(resizeWithSharp(input, join(imgDir, 'junk.jpg')));
});
