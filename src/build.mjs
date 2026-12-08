import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { fetchAll } from './fetch-feeds.mjs';
import { filterItems } from './filter.mjs';
import { mixItems } from './mix.mjs';
import { addOgImages } from './og-image.mjs';
import { makeThumbnails, pruneThumbnails } from './thumbnails.mjs';
import { writeIntro, loadClient } from './clyde-intro.mjs';
import { renderPage } from './render.mjs';
import { loadProfile } from './profile.mjs';

const PROJECT_ROOT = new URL('../', import.meta.url);
const DIST_DIR = new URL('dist/', PROJECT_ROOT);
const DEFAULT_PROFILE = 'joel';

// The personal page keeps its original home; every other profile gets its own folder.
export const outputDir = (name) => (name === DEFAULT_PROFILE ? DIST_DIR : new URL(`${name}/`, DIST_DIR));

async function addImages(items, { fetchImpl, imageDeps, size }) {
  const { items: withOg, found: fromOg } = await addOgImages(items, { fetchImpl, minWidth: size });
  const fromFeed = withOg.filter((item) => item.imageUrl).length - fromOg;
  const { items: withThumbs } = await makeThumbnails(withOg, { size, ...imageDeps });
  const thumbNames = new Set(withThumbs.filter((item) => item.thumb).map((item) => item.thumb.slice('img/'.length)));
  const fallback = withThumbs.length - thumbNames.size;
  const imageSummary = `images: ${withThumbs.length - fallback}/${withThumbs.length} (feed ${fromFeed}, og ${fromOg}) · ${fallback} fallback`;
  return { items: withThumbs, thumbNames, imageSummary };
}

export async function runBuild({ profile, fetchImpl = fetch, client, now = new Date(), imageDeps }) {
  const { items, report } = await fetchAll(profile.sources, { fetchImpl, now });
  if (report.every((entry) => !entry.ok)) return { html: null, report, dropped: [] };

  const { kept, dropped } = filterItems(items, profile.blocklist);
  const mixed = mixItems(kept, now, profile);
  const [{ items: withImages, thumbNames, imageSummary }, intro] = await Promise.all([
    addImages(mixed, { fetchImpl, imageDeps, size: profile.thumbSize }),
    profile.intro === 'clyde' ? writeIntro(mixed, { client }) : null,
  ]);
  const failures = report.filter((entry) => !entry.ok).map((entry) => entry.name);
  const html = renderPage({
    items: withImages,
    intro,
    failures,
    builtAt: now,
    title: profile.title,
    categories: profile.categories,
    greeting: profile.greeting ?? null,
    layout: profile.layout,
  });
  return { html, report, imageSummary, thumbNames, dropped };
}

function logReport(report) {
  for (const entry of report) {
    console.log(entry.ok ? `  ✔ ${entry.name}: ${entry.count} items` : `  ✖ ${entry.name}: ${entry.reason}`);
  }
}

function logDropped(dropped) {
  console.log(`  filtered ${dropped.length}`);
  for (const item of dropped) console.log(`    ⊘ ${item.title} (${item.source})`);
}

function readProfile() {
  const { values } = parseArgs({ options: { profile: { type: 'string', default: DEFAULT_PROFILE } } });
  try {
    return loadProfile(values.profile);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

async function main() {
  const profile = readProfile();
  const client = profile.intro === 'clyde' ? loadClient() : null;
  if (profile.intro === 'clyde' && !client) console.warn('clyde: no API key found, using canned lines');

  const outDir = outputDir(profile.name);
  const imgDir = fileURLToPath(new URL('img/', outDir));
  console.log(`Building ${profile.name}: fetching ${profile.sources.length} feeds...`);
  const { html, report, imageSummary, thumbNames, dropped } = await runBuild({ profile, client, imageDeps: { imgDir } });
  logReport(report);

  if (!html) {
    console.error('Every feed failed; leaving the previous page in place.');
    process.exit(1);
  }
  logDropped(dropped);

  mkdirSync(outDir, { recursive: true });
  const target = new URL('index.html', outDir);
  const temp = new URL('index.html.tmp', outDir);
  writeFileSync(temp, html);
  renameSync(temp, target);
  const pruned = pruneThumbnails(imgDir, thumbNames);
  console.log(`  ${imageSummary}${pruned ? ` · pruned ${pruned} old` : ''}`);
  console.log(`Wrote ${target.pathname}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
