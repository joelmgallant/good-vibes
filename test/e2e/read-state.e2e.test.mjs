import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderPage } from '../../src/render.mjs';
import { chromeAvailable, launchBrowser } from './cdp.mjs';

const skip = chromeAvailable() ? false : 'Google Chrome not installed';
let browser;
let pageUrl;

before(async () => {
  if (skip) return;
  const items = Array.from({ length: 30 }, (_, index) => ({
    id: `https://e2e.test/${index}`,
    title: `E2E story ${index}`,
    url: `https://e2e.test/${index}`,
    source: 'E2E',
    category: 'uplift',
    publishedAt: '2026-11-18T10:00:00.000Z',
    hn: null,
    imageUrl: null,
    thumb: null,
  }));
  const dir = mkdtempSync(join(tmpdir(), 'gv-e2e-page-'));
  writeFileSync(join(dir, 'index.html'), renderPage({ items, intro: 'E2E swell.', failures: [], builtAt: new Date('2026-11-18T12:00:00Z') }));
  pageUrl = pathToFileURL(join(dir, 'index.html')).href;
  browser = await launchBrowser();
  await browser.goto(pageUrl);
});

after(() => browser?.close());

const rowState = () =>
  browser.evaluate(`[...document.querySelectorAll('.row')].map((row) =>
    row.classList.contains('dismissed') ? 'dismissed'
      : row.classList.contains('read') || row.classList.contains('seen') ? 'read' : 'new')`);
const indexesWith = (states, wanted) => states.flatMap((state, index) => (state === wanted ? [index] : []));
// Clicking a real story link would navigate away; cancel navigation on the link itself, the page's handler still sees the click.
const clickTitle = (index) =>
  browser.evaluate(`(() => { const link = document.querySelectorAll('.row .title')[${index}];
    link.addEventListener('click', (event) => event.preventDefault(), { once: true }); link.click(); })()`);
const clickAction = (index, action) => browser.evaluate(`document.querySelectorAll('.row')[${index}].querySelector('[data-action="${action}"]').click()`);

test('refreshing and scrolling never mark anything read', { skip }, async () => {
  assert.equal(indexesWith(await rowState(), 'new').length, 30, 'precondition: fresh page starts all new');
  await browser.sleep(1500);
  await browser.evaluate(`window.scrollTo(0, document.body.scrollHeight)`);
  await browser.sleep(1500);
  await browser.reload();
  assert.deepEqual(indexesWith(await rowState(), 'new').length, 30);
});

test('clicking a title marks it read and it stays read after refresh', { skip }, async () => {
  await clickTitle(0);
  assert.deepEqual(indexesWith(await rowState(), 'read'), [0]);
  await browser.reload();
  assert.deepEqual(indexesWith(await rowState(), 'read'), [0]);
});

test('the mark-read button toggles read and unread', { skip }, async () => {
  await clickAction(1, 'toggle-read');
  assert.deepEqual(indexesWith(await rowState(), 'read'), [0, 1]);
  await browser.reload();
  await clickAction(1, 'toggle-read');
  assert.deepEqual(indexesWith(await rowState(), 'read'), [0]);
  await browser.reload();
  assert.deepEqual(indexesWith(await rowState(), 'read'), [0]);
});

test('dismiss hides a row across refreshes, and undo restores it', { skip }, async () => {
  await clickAction(2, 'dismiss');
  assert.deepEqual(indexesWith(await rowState(), 'dismissed'), [2]);
  assert.equal(await browser.evaluate(`getComputedStyle(document.querySelectorAll('.row')[2]).display`), 'none');
  await browser.reload();
  assert.deepEqual(indexesWith(await rowState(), 'dismissed'), [2]);
  assert.match(await browser.evaluate(`document.getElementById('restore-dismissed').textContent`), /1 dismissed/);
  await browser.evaluate(`document.getElementById('restore-dismissed').click()`);
  await browser.reload();
  assert.deepEqual(indexesWith(await rowState(), 'dismissed'), []);
});

test('legacy passive seen data is discarded', { skip }, async () => {
  await browser.evaluate(`localStorage.setItem('gv:seen', JSON.stringify({ 'https://e2e.test/5': Date.now() }))`);
  await browser.reload();
  assert.equal(await browser.evaluate(`localStorage.getItem('gv:seen')`), null);
  assert.ok(!indexesWith(await rowState(), 'read').includes(5));
});
