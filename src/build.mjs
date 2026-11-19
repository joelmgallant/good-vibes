import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fetchAll } from './fetch-feeds.mjs';
import { mixItems } from './mix.mjs';
import { addOgImages } from './og-image.mjs';
import { makeThumbnails, pruneThumbnails } from './thumbnails.mjs';
import { writeIntro, loadClient } from './clyde-intro.mjs';
import { renderPage } from './render.mjs';

const PROJECT_ROOT = new URL('../', import.meta.url);
const DIST_DIR = new URL('dist/', PROJECT_ROOT);
const DEFAULT_IMG_DIR = fileURLToPath(new URL('img/', DIST_DIR));

async function addImages(items, { fetchImpl, imageDeps }) {
  const fromFeed = items.filter((item) => item.imageUrl).length;
  const { items: withOg, found: fromOg } = await addOgImages(items, { fetchImpl });
  const { items: withThumbs } = await makeThumbnails(withOg, imageDeps);
  const thumbNames = new Set(withThumbs.filter((item) => item.thumb).map((item) => item.thumb.slice('img/'.length)));
  const fallback = withThumbs.length - thumbNames.size;
  const imageSummary = `images: ${withThumbs.length - fallback}/${withThumbs.length} (feed ${fromFeed}, og ${fromOg}) · ${fallback} fallback`;
  return { items: withThumbs, thumbNames, imageSummary };
}

export async function runBuild({ sources, fetchImpl = fetch, client, now = new Date(), imageDeps = { imgDir: DEFAULT_IMG_DIR } }) {
  const { items, report } = await fetchAll(sources, { fetchImpl, now });
  if (report.every((entry) => !entry.ok)) return { html: null, report };

  const mixed = mixItems(items, now);
  const [{ items: withImages, thumbNames, imageSummary }, intro] = await Promise.all([
    addImages(mixed, { fetchImpl, imageDeps }),
    writeIntro(mixed, { client }),
  ]);
  const failures = report.filter((entry) => !entry.ok).map((entry) => entry.name);
  const html = renderPage({ items: withImages, intro, failures, builtAt: now });
  return { html, report, imageSummary, thumbNames };
}

function logReport(report) {
  for (const entry of report) {
    console.log(entry.ok ? `  ✔ ${entry.name}: ${entry.count} items` : `  ✖ ${entry.name}: ${entry.reason}`);
  }
}

async function main() {
  const sources = JSON.parse(readFileSync(new URL('sources.json', PROJECT_ROOT), 'utf8'));
  const client = loadClient();
  if (!client) console.warn('clyde: no API key found, using canned lines');

  console.log(`Fetching ${sources.length} feeds...`);
  const { html, report, imageSummary, thumbNames } = await runBuild({ sources, client });
  logReport(report);

  if (!html) {
    console.error('Every feed failed; leaving the previous page in place.');
    process.exit(1);
  }

  mkdirSync(DIST_DIR, { recursive: true });
  const target = new URL('index.html', DIST_DIR);
  const temp = new URL('index.html.tmp', DIST_DIR);
  writeFileSync(temp, html);
  renameSync(temp, target);
  const pruned = pruneThumbnails(DEFAULT_IMG_DIR, thumbNames);
  console.log(`  ${imageSummary}${pruned ? ` · pruned ${pruned} old` : ''}`);
  console.log(`Wrote ${target.pathname}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
