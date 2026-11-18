import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { fetchAll } from './fetch-feeds.mjs';
import { mixItems } from './mix.mjs';
import { writeIntro, loadClient } from './clyde-intro.mjs';
import { renderPage } from './render.mjs';

const PROJECT_ROOT = new URL('../', import.meta.url);

export async function runBuild({ sources, fetchImpl = fetch, client, now = new Date() }) {
  const { items, report } = await fetchAll(sources, { fetchImpl, now });
  if (report.every((entry) => !entry.ok)) return { html: null, report };

  const mixed = mixItems(items, now);
  const intro = await writeIntro(mixed, { client });
  const failures = report.filter((entry) => !entry.ok).map((entry) => entry.name);
  return { html: renderPage({ items: mixed, intro, failures, builtAt: now }), report };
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
  const { html, report } = await runBuild({ sources, client });
  logReport(report);

  if (!html) {
    console.error('Every feed failed; leaving the previous page in place.');
    process.exit(1);
  }

  const distDir = new URL('dist/', PROJECT_ROOT);
  mkdirSync(distDir, { recursive: true });
  const target = new URL('index.html', distDir);
  const temp = new URL('index.html.tmp', distDir);
  writeFileSync(temp, html);
  renameSync(temp, target);
  console.log(`Wrote ${target.pathname}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
