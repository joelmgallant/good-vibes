import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { USER_AGENT } from './fetch-feeds.mjs';
import { mapLimit, readCapped } from './map-limit.mjs';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const THUMB_LONG_SIDE = '240';
const execFileAsync = promisify(execFile);

export const thumbName = (imageUrl) => `${createHash('sha1').update(imageUrl).digest('hex').slice(0, 16)}.jpg`;

export async function downloadImage(url, { fetchImpl = fetch, timeoutMs = 10_000, maxBytes = MAX_IMAGE_BYTES } = {}) {
  const response = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'image/*' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const contentType = response.headers.get('content-type') ?? '';
  // sips cannot rasterize SVG, so treat it like any other non-image.
  if (!contentType.startsWith('image/') || contentType.includes('svg')) {
    response.body?.cancel?.().catch(() => {});
    throw new Error(`not an image (${contentType || 'no content-type'})`);
  }
  const bytes = await readCapped(response.body, maxBytes + 1);
  if (bytes.length > maxBytes) throw new Error('image too large');
  return bytes;
}

// sips can exit 0 without producing output, so check the file it was asked to write.
export async function resizeWithSips(inputPath, outputPath) {
  await execFileAsync('/usr/bin/sips', ['-s', 'format', 'jpeg', '-Z', THUMB_LONG_SIDE, inputPath, '--out', outputPath]);
  if (!existsSync(outputPath) || statSync(outputPath).size === 0) throw new Error('sips produced no output');
}

async function createThumbnail(imageUrl, name, { imgDir, download, resize }) {
  const sourcePath = join(imgDir, `${name}.src.part`);
  const resizedPath = join(imgDir, `${name}.out.part`);
  try {
    writeFileSync(sourcePath, await download(imageUrl));
    await resize(sourcePath, resizedPath);
    renameSync(resizedPath, join(imgDir, name));
  } finally {
    rmSync(sourcePath, { force: true });
    rmSync(resizedPath, { force: true });
  }
}

export async function makeThumbnails(items, { imgDir, download = downloadImage, resize = resizeWithSips, concurrency = 8 }) {
  mkdirSync(imgDir, { recursive: true });
  const stats = { made: 0, reused: 0, failed: 0 };
  const inFlight = new Map();

  const withThumbs = await mapLimit(items, concurrency, async (item) => {
    if (!item.imageUrl) return { ...item, thumb: null };
    const name = thumbName(item.imageUrl);
    if (existsSync(join(imgDir, name)) && !inFlight.has(name)) {
      stats.reused += 1;
      return { ...item, thumb: `img/${name}` };
    }
    if (!inFlight.has(name)) {
      inFlight.set(name, createThumbnail(item.imageUrl, name, { imgDir, download, resize }).then(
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
