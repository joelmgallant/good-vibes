import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { USER_AGENT } from './fetch-feeds.mjs';
import { mapLimit, readCapped } from './map-limit.mjs';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const DEFAULT_THUMB_SIZE = 240;
const PAGE_BACKGROUND = '#16223f';

export const thumbName = (imageUrl, size = DEFAULT_THUMB_SIZE) =>
  `${createHash('sha1').update(`${size}:${imageUrl}`).digest('hex').slice(0, 16)}.jpg`;

export async function downloadImage(url, { fetchImpl = fetch, timeoutMs = 10_000, maxBytes = MAX_IMAGE_BYTES } = {}) {
  const response = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'image/*' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const contentType = response.headers.get('content-type') ?? '';
  // SVG is rejected: it can embed external references, so treat it like any other non-image.
  if (!contentType.startsWith('image/') || contentType.includes('svg')) {
    response.body?.cancel?.().catch(() => {});
    throw new Error(`not an image (${contentType || 'no content-type'})`);
  }
  const bytes = await readCapped(response.body, maxBytes + 1);
  if (bytes.length > maxBytes) throw new Error('image too large');
  return bytes;
}

// Transparent images get the page colour behind them instead of black.
export async function resizeWithSharp(inputPath, outputPath, longSide = DEFAULT_THUMB_SIZE) {
  await sharp(inputPath)
    .rotate()
    .resize(longSide, longSide, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: PAGE_BACKGROUND })
    .jpeg({ quality: 80 })
    .toFile(outputPath);
  if (!existsSync(outputPath) || statSync(outputPath).size === 0) throw new Error('sharp produced no output');
}

async function createThumbnail(imageUrl, name, { imgDir, download, resize, size }) {
  const sourcePath = join(imgDir, `${name}.src.part`);
  const resizedPath = join(imgDir, `${name}.out.part`);
  try {
    writeFileSync(sourcePath, await download(imageUrl));
    await resize(sourcePath, resizedPath, size);
    renameSync(resizedPath, join(imgDir, name));
  } finally {
    rmSync(sourcePath, { force: true });
    rmSync(resizedPath, { force: true });
  }
}

export async function makeThumbnails(items, { imgDir, download = downloadImage, resize = resizeWithSharp, concurrency = 8, size = DEFAULT_THUMB_SIZE }) {
  mkdirSync(imgDir, { recursive: true });
  const stats = { made: 0, reused: 0, failed: 0 };
  const inFlight = new Map();

  const withThumbs = await mapLimit(items, concurrency, async (item) => {
    if (!item.imageUrl) return { ...item, thumb: null };
    const name = thumbName(item.imageUrl, size);
    if (existsSync(join(imgDir, name)) && !inFlight.has(name)) {
      stats.reused += 1;
      return { ...item, thumb: `img/${name}` };
    }
    if (!inFlight.has(name)) {
      inFlight.set(name, createThumbnail(item.imageUrl, name, { imgDir, download, resize, size }).then(
        () => (stats.made += 1, true),
        () => (stats.failed += 1, false),
      ));
    }
    const ok = await inFlight.get(name);
    return { ...item, thumb: ok ? `img/${name}` : null };
  });
  return { items: withThumbs, ...stats };
}

export function pruneThumbnails(imgDir, keepNames) {
  if (!existsSync(imgDir)) return 0;
  let removed = 0;
  for (const name of readdirSync(imgDir)) {
    if (name.endsWith('.jpg') && !keepNames.has(name)) {
      rmSync(join(imgDir, name), { force: true });
      removed += 1;
    }
  }
  return removed;
}
