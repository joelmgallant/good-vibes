# Critters Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a second good-vibes page from a "critters" profile (cute animals, wildlife wins, curious animal science, with a strict blocklist) and deploy it daily to `https://joelmgallant.com/good-vibes/` with GitHub Actions.

**Architecture:** A profile JSON file drives the existing pipeline (fetch → filter → mix → images → render). New pure modules `profile.mjs` and `filter.mjs`; `mix`, `render`, `thumbnails` and `build` take profile values instead of constants. `sharp` replaces macOS `sips` so the build runs on Linux. A public repo deploys `dist/critters` with `actions/deploy-pages`.

**Tech Stack:** Node 24 ES modules, `node:test`, `fast-xml-parser`, `sharp`, GitHub Actions + GitHub Pages.

Spec: `docs/superpowers/specs/2026-12-07-critters-page-design.md`.

## Global Constraints

- Node `>=24`, ES modules, tests with built-in `node:test`, run offline with `npm test`.
- `node src/build.mjs` with no arguments keeps writing `dist/index.html` from the personal profile, with the same HTML as today for the same inputs.
- The critters profile never constructs an Anthropic client; the workflow uses no secrets.
- No personal details (names, chat content, reader profiles) in any committed file: the repo is public.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Branch names have no slashes. Work happens on `critters-page`.

## File map

| File | Responsibility |
|---|---|
| `profiles/joel.json` (from `sources.json`) | Personal page profile |
| `profiles/critters.json` | Critters profile: sources, categories, windows, blocklist |
| `src/profile.mjs` | Load and validate a profile |
| `src/filter.mjs` | Whole-word blocklist filter on titles |
| `src/mix.mjs` | Mixing, now configurable |
| `src/render.mjs`, `src/page/styles.css` | Title, categories, greeting; new category colours |
| `src/thumbnails.mjs` | `resizeWithSharp` replaces `resizeWithSips` |
| `src/build.mjs` | `--profile`, per-profile output, filter logging |
| `.github/workflows/critters.yml` | Daily build and Pages deploy |
| `Makefile`, `README.md` | `make critters`, docs |

---

### Task 1: Profiles

**Files:**
- Create: `src/profile.mjs`, `profiles/critters.json`, `test/profile.test.mjs`
- Move: `sources.json` → `profiles/joel.json` (wrap the array in a profile object)

**Interfaces:**
- Produces: `loadProfile(name, { dir? }) → { name, title, intro: 'clyde'|'none', greeting?, categories: string[], windowHours: { default: number, [category]: number }, perSourceCap: number, maxItems: number, blocklist: string[], sources: Source[] }`; `validateProfile(raw, label) → raw` (throws `Error` with message `"<label>: <field> <reason>"`).

- [ ] **Step 1: Write the failing test** `test/profile.test.mjs`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProfile, validateProfile } from '../src/profile.mjs';

const valid = () => ({
  title: 'CRITTERS',
  intro: 'none',
  categories: ['cute', 'wins'],
  windowHours: { default: 48, wins: 336 },
  perSourceCap: 8,
  maxItems: 40,
  blocklist: ['died'],
  sources: [{ name: 'A', url: 'https://a.test/feed', category: 'cute', type: 'rss' }],
});

test('a valid profile passes through unchanged', () => {
  const raw = valid();
  assert.equal(validateProfile(raw, 'x.json'), raw);
});

const rejects = [
  ['title', (p) => { p.title = ''; }],
  ['intro', (p) => { p.intro = 'robot'; }],
  ['greeting', (p) => { p.greeting = 7; }],
  ['categories', (p) => { p.categories = []; }],
  ['windowHours.default', (p) => { p.windowHours = { wins: 5 }; }],
  ['windowHours.wins', (p) => { p.windowHours.wins = -1; }],
  ['perSourceCap', (p) => { p.perSourceCap = 0; }],
  ['maxItems', (p) => { p.maxItems = 'lots'; }],
  ['blocklist', (p) => { p.blocklist = ['ok', '']; }],
  ['sources', (p) => { p.sources = []; }],
  ['sources[0].category', (p) => { p.sources[0].category = 'hn'; }],
];
for (const [field, breakIt] of rejects) {
  test(`rejects a bad ${field}, naming the file and field`, () => {
    const profile = valid();
    breakIt(profile);
    assert.throws(() => validateProfile(profile, 'x.json'), (error) => error.message.startsWith(`x.json: ${field} `));
  });
}

test('both shipped profiles load and validate', () => {
  const joel = loadProfile('joel');
  assert.equal(joel.name, 'joel');
  assert.equal(joel.intro, 'clyde');
  assert.equal(joel.sources.length, 12);
  const critters = loadProfile('critters');
  assert.equal(critters.intro, 'none');
  assert.deepEqual(critters.categories, ['cute', 'wins', 'curious']);
});

test('rejects unsafe or unknown profile names', () => {
  assert.throws(() => loadProfile('../etc'), /lowercase letters, digits or dashes/);
  assert.throws(() => loadProfile('nope'), /profiles\/nope\.json: not found/);
});
```

- [ ] **Step 2: Run** `node --test test/profile.test.mjs` — expect FAIL (module not found).

- [ ] **Step 3: Implement** `src/profile.mjs`

```js
import { readFileSync } from 'node:fs';

export const PROFILES_DIR = new URL('../profiles/', import.meta.url);
const INTROS = ['clyde', 'none'];
const isPositive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== '';

export function validateProfile(raw, label) {
  const fail = (field, reason) => {
    throw new Error(`${label}: ${field} ${reason}`);
  };
  if (!isNonEmptyString(raw.title)) fail('title', 'must be a non-empty string');
  if (!INTROS.includes(raw.intro)) fail('intro', `must be one of ${INTROS.join(', ')}`);
  if (raw.greeting != null && typeof raw.greeting !== 'string') fail('greeting', 'must be a string');
  if (!Array.isArray(raw.categories) || raw.categories.length === 0 || !raw.categories.every(isNonEmptyString)) {
    fail('categories', 'must be a non-empty array of strings');
  }
  if (!raw.windowHours || !isPositive(raw.windowHours.default)) fail('windowHours.default', 'must be a positive number');
  for (const [category, hours] of Object.entries(raw.windowHours)) {
    if (!isPositive(hours)) fail(`windowHours.${category}`, 'must be a positive number');
  }
  if (!isPositive(raw.perSourceCap)) fail('perSourceCap', 'must be a positive number');
  if (!isPositive(raw.maxItems)) fail('maxItems', 'must be a positive number');
  if (!Array.isArray(raw.blocklist) || !raw.blocklist.every(isNonEmptyString)) {
    fail('blocklist', 'must be an array of non-empty strings');
  }
  if (!Array.isArray(raw.sources) || raw.sources.length === 0) fail('sources', 'must be a non-empty array');
  raw.sources.forEach((source, index) => {
    if (!raw.categories.includes(source.category)) {
      fail(`sources[${index}].category`, `"${source.category}" is not in categories`);
    }
  });
  return raw;
}

export function loadProfile(name, { dir = PROFILES_DIR } = {}) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`profile name "${name}" must be lowercase letters, digits or dashes`);
  const label = `profiles/${name}.json`;
  let text;
  try {
    text = readFileSync(new URL(`${name}.json`, dir), 'utf8');
  } catch {
    throw new Error(`${label}: not found`);
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`${label}: invalid JSON (${error.message})`);
  }
  return { name, ...validateProfile(raw, label) };
}
```

- [ ] **Step 4: Create profiles.** `git mv sources.json profiles/joel.json`, then wrap it:

```json
{
  "title": "GOOD VIBES",
  "intro": "clyde",
  "categories": ["hn", "uplift", "maker", "wonder", "wholesome"],
  "windowHours": { "default": 48, "wonder": 168 },
  "perSourceCap": 5,
  "maxItems": 40,
  "blocklist": [],
  "sources": [ ...the existing 12 entries, unchanged... ]
}
```

`profiles/critters.json`:

```json
{
  "title": "CRITTERS",
  "intro": "none",
  "greeting": "Speak with Animals, cast as a ritual. No spell slots used.",
  "categories": ["cute", "wins", "curious"],
  "windowHours": { "default": 48, "wins": 336, "curious": 168 },
  "perSourceCap": 8,
  "maxItems": 40,
  "blocklist": [
    "die", "dies", "died", "dying", "dead", "death", "deaths", "kill", "kills", "killed", "killing",
    "euthanize", "euthanized", "euthanasia", "put down", "rainbow bridge", "rip", "passed away", "in memoriam",
    "goodbye", "last day", "carcass", "corpse",
    "cancer", "tumor", "tumour", "disease", "sick", "illness", "infection", "virus", "injured", "injury", "wounded",
    "abuse", "abused", "cruelty", "tortured", "poaching", "poacher", "poachers", "trafficking", "trafficked",
    "slaughter", "cull", "culling", "hunting", "trophy",
    "trump", "election", "minister", "government", "congress", "parliament", "senate", "lawsuit", "protest", "war",
    "climate crisis", "collapse", "crisis"
  ],
  "sources": [
    { "name": "Lemmy c/aww", "url": "https://lemmy.world/feeds/c/aww.xml?sort=Hot", "category": "cute", "type": "rss" },
    { "name": "Lemmy c/cat", "url": "https://lemmy.world/feeds/c/cat.xml?sort=Hot", "category": "cute", "type": "rss" },
    { "name": "Good News Network", "url": "https://www.goodnewsnetwork.org/category/news/animals/feed/", "category": "wins", "type": "rss" },
    { "name": "Rewilding Europe", "url": "https://rewildingeurope.com/feed/", "category": "wins", "type": "rss" },
    { "name": "Phys.org", "url": "https://phys.org/rss-feed/biology-news/plants-animals/", "category": "curious", "type": "rss" }
  ]
}
```

`build.mjs` still reads `sources.json` until Task 6; in this task change its `main()` read to `loadProfile('joel').sources` so `make build` keeps working.

- [ ] **Step 5: Run** `npm test` — expect all pass. **Commit** `feat: load and validate build profiles`.

---

### Task 2: Blocklist filter

**Files:** Create `src/filter.mjs`, `test/filter.test.mjs`.

**Interfaces:**
- Produces: `filterItems(items, terms: string[]) → { kept: Item[], dropped: Item[] }`.

- [ ] **Step 1: Write the failing test** `test/filter.test.mjs`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterItems } from '../src/filter.mjs';
import { loadProfile } from '../src/profile.mjs';

const items = (...titles) => titles.map((title, index) => ({ id: `i${index}`, title }));
const droppedTitles = (titles, terms) => filterItems(items(...titles), terms).dropped.map((item) => item.title);

test('drops whole-word matches, case-insensitively', () => {
  assert.deepEqual(droppedTitles(['Beloved Otter DIED today', 'Otter naps'], ['died']), ['Beloved Otter DIED today']);
});

test('never matches inside other words', () => {
  assert.deepEqual(droppedTitles(['Diet of a koala', 'A skill for ducks', 'Warm burrows', 'Ripe figs'], ['die', 'kill', 'war', 'rip']), []);
});

test('matches phrases across any whitespace', () => {
  assert.deepEqual(droppedTitles(['Crossed the rainbow  bridge', 'A rainbow over a bridge'], ['rainbow bridge']), ['Crossed the rainbow  bridge']);
});

test('splits kept and dropped exactly, keeping order', () => {
  const { kept, dropped } = filterItems(items('a', 'sick goose', 'b'), ['sick']);
  assert.deepEqual(kept.map((item) => item.id), ['i0', 'i2']);
  assert.deepEqual(dropped.map((item) => item.id), ['i1']);
});

test('an empty blocklist keeps everything', () => {
  const all = items('x', 'y');
  assert.deepEqual(filterItems(all, []), { kept: all, dropped: [] });
});

test('critters blocklist keeps known-good headlines and drops known-bad ones', () => {
  const { blocklist } = loadProfile('critters');
  const good = [
    'This Blue Whale Population Grew 1,000% Since the End of Antarctic Whaling',
    'Oysters Are Making a Comeack After Extinction from Scottish Highlands Over 100 Years Ago',
    'Climbers Lug Endangered and Orphaned Seal Pup Up a Cliff to Safety',
    'Undergraduate student discovers new snake species in 60-year-old collection',
    'How killer whales share their food',
  ];
  const bad = [
    'Canine bladder cancer detected months before symptoms emerge',
    'Why do animals investigate their dead? Horse study suggests a surprising answer',
    'Dozens of bears were tortured and killed by a father and his sons',
    'RIP to the best boy',
  ];
  assert.deepEqual(droppedTitles(good, blocklist), []);
  assert.deepEqual(droppedTitles(bad, blocklist), bad);
});
```

- [ ] **Step 2: Run** `node --test test/filter.test.mjs` — expect FAIL.

- [ ] **Step 3: Implement** `src/filter.mjs`

```js
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Letters/digits on either side mean the term sits inside another word ("diet", "skill").
function blocklistPattern(terms) {
  if (terms.length === 0) return null;
  const alternatives = terms.map((term) => escapeRegex(term.trim()).replace(/\s+/g, '\\s+'));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
}

export function filterItems(items, terms) {
  const pattern = blocklistPattern(terms);
  if (!pattern) return { kept: items, dropped: [] };
  const kept = [];
  const dropped = [];
  for (const item of items) (pattern.test(item.title) ? dropped : kept).push(item);
  return { kept, dropped };
}
```

- [ ] **Step 4: Run** `npm test` — expect pass. **Commit** `feat: whole-word blocklist filter for titles`.

---

### Task 3: Configurable mixing

**Files:** Modify `src/mix.mjs`, `test/mix.test.mjs`.

**Interfaces:**
- Produces: `mixItems(items, now, config = DEFAULT_MIX)` where `config` is `{ categories, windowHours, perSourceCap, maxItems }` (a profile works as-is); `DEFAULT_MIX` exported. `CATEGORY_ORDER`, `MAX_ITEMS`, `PER_SOURCE_CAP` stay exported.

- [ ] **Step 1: Add failing test** to `test/mix.test.mjs`

```js
test('a custom config sets window, cap, order and length', () => {
  const config = { categories: ['wins', 'cute'], windowHours: { default: 48, wins: 336 }, perSourceCap: 2, maxItems: 3 };
  const cute = Array.from({ length: 3 }, (_, index) => item({ category: 'cute', source: 'C', publishedAt: hoursAgo(index + 1) }));
  const oldWin = item({ category: 'wins', source: 'W', publishedAt: hoursAgo(24 * 10) });
  const ancientWin = item({ category: 'wins', source: 'W', publishedAt: hoursAgo(24 * 15) });
  const ids = mixItems([...cute, oldWin, ancientWin], now, config).map((mixed) => mixed.id);
  assert.deepEqual(ids, [oldWin.id, cute[0].id, cute[1].id]);
});
```

- [ ] **Step 2: Run** `node --test test/mix.test.mjs` — expect FAIL (cap 5 and fixed order ignore the config).

- [ ] **Step 3: Implement** — replace the constants block and functions in `src/mix.mjs`:

```js
export const CATEGORY_ORDER = ['hn', 'uplift', 'maker', 'wonder', 'wholesome'];
export const MAX_ITEMS = 40;
export const PER_SOURCE_CAP = 5;
export const DEFAULT_MIX = { categories: CATEGORY_ORDER, windowHours: { default: 48, wonder: 168 }, perSourceCap: PER_SOURCE_CAP, maxItems: MAX_ITEMS };

const HOUR_MS = 3600_000;
// groupBy, newestFirst, dedupe unchanged

function withinWindow(item, now, windowHours) {
  const hours = windowHours[item.category] ?? windowHours.default;
  return now.getTime() - Date.parse(item.publishedAt) <= hours * HOUR_MS;
}

function capPerSource(items, cap) {
  return [...groupBy(items, (item) => item.source).values()].flatMap((sourceItems) => sourceItems.sort(newestFirst).slice(0, cap));
}

function interleave(items, categories) {
  const queues = groupBy(items, (item) => item.category);
  for (const queue of queues.values()) queue.sort(newestFirst);
  const order = [...categories, ...[...queues.keys()].filter((category) => !categories.includes(category))];
  // loop unchanged
}

export function mixItems(items, now, { categories, windowHours, perSourceCap, maxItems } = DEFAULT_MIX) {
  const fresh = items.filter((item) => withinWindow(item, now, windowHours));
  return interleave(capPerSource(dedupe(fresh), perSourceCap), categories).slice(0, maxItems);
}
```

- [ ] **Step 4: Run** `npm test` — all pass (existing mix tests use the defaults). **Commit** `feat: mixing takes its window, cap, order and length from config`.

---

### Task 4: Render title, categories and greeting

**Files:** Modify `src/render.mjs`, `src/page/styles.css`, `test/render.test.mjs`.

**Interfaces:**
- Produces: `renderPage({ items, intro, failures, builtAt, title = 'GOOD VIBES', categories = CATEGORY_ORDER, greeting = null })`. `intro` is a string (Clyde box with "CLYDE SEZ:") or `null`; when `null`, a non-empty `greeting` renders `<div class="clyde">greeting</div>`, otherwise no box.

- [ ] **Step 1: Add failing tests** to `test/render.test.mjs`

```js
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
```

- [ ] **Step 2: Run** `node --test test/render.test.mjs` — expect FAIL.

- [ ] **Step 3: Implement** in `src/render.mjs`:

```js
const MONOGRAMS = { hn: 'HN', uplift: 'UP', maker: 'MK', wonder: 'WO', wholesome: 'WH', cute: 'CU', wins: 'WI', curious: 'CR' };
const toTitleCase = (text) => text.toLowerCase().replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());

function renderIntroBox(intro, greeting) {
  if (intro) return `<div class="clyde"><b>CLYDE SEZ:</b> ${escapeHtml(intro)}</div>`;
  return greeting ? `<div class="clyde">${escapeHtml(greeting)}</div>` : '';
}
```

In `renderPage`, add the new parameters, use `<title>${escapeHtml(toTitleCase(title))}</title>`, `<h1 class="wordmark">${escapeHtml(title)}</h1>`, `${escapeHtml(categories.join(' / '))}`, and `${renderIntroBox(intro, greeting)}` in place of the hard-coded Clyde div.

In `src/page/styles.css` `:root` add `--cat-cute: #ff006e; --cat-wins: #06d6a0; --cat-curious: #3a86ff;`, and next to the existing rules add `.tag-cute`/`.tag-wins`/`.tag-curious` (`color: var(--cat-…)`) and `.tile-cute`/`.tile-wins`/`.tile-curious` (`--tile-color: var(--cat-…)`).

- [ ] **Step 4: Run** `npm test` — all pass. **Commit** `feat: page title, categories and greeting come from the profile`.

---

### Task 5: Thumbnails with sharp

**Files:** Modify `src/thumbnails.mjs`, `test/thumbnails.test.mjs`, `package.json`, `package-lock.json`.

**Interfaces:**
- Produces: `resizeWithSharp(inputPath, outputPath) → Promise<void>` (default `resize` in `makeThumbnails`). `resizeWithSips` is removed.

- [ ] **Step 1:** `npm install sharp` (adds it to `dependencies`).

- [ ] **Step 2: Add failing tests** to `test/thumbnails.test.mjs` (import `resizeWithSharp` and `sharp`):

```js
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
```

- [ ] **Step 3: Run** `node --test test/thumbnails.test.mjs` — expect FAIL (no export).

- [ ] **Step 4: Implement** — in `src/thumbnails.mjs` drop the `execFile`/`promisify` imports and `resizeWithSips`; add:

```js
import sharp from 'sharp';

const THUMB_LONG_SIDE = 240;
const PAGE_BACKGROUND = '#16223f';

// Transparent PNGs get the page colour behind them instead of black.
export async function resizeWithSharp(inputPath, outputPath) {
  await sharp(inputPath)
    .rotate()
    .resize(THUMB_LONG_SIDE, THUMB_LONG_SIDE, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: PAGE_BACKGROUND })
    .jpeg({ quality: 80 })
    .toFile(outputPath);
  if (!existsSync(outputPath) || statSync(outputPath).size === 0) throw new Error('sharp produced no output');
}
```

Change `makeThumbnails`' default to `resize = resizeWithSharp`, and the SVG comment to "SVG is rejected: it can embed external references".

- [ ] **Step 5: Run** `npm test` — all pass. **Commit** `feat: resize thumbnails with sharp so the build runs on Linux`.

---

### Task 6: Build by profile

**Files:** Modify `src/build.mjs`, `test/build.test.mjs`, `Makefile`, `README.md`, `.gitignore` (unchanged: `dist/` already ignored).

**Interfaces:**
- Consumes: `loadProfile`, `filterItems`, `mixItems(items, now, profile)`, `renderPage({ …, title, categories, greeting })`, `resizeWithSharp`.
- Produces: `runBuild({ profile, fetchImpl, client, now, imageDeps }) → { html, report, imageSummary, thumbNames, dropped }`; `outputDir(name) → URL` (`dist/` for `joel`, `dist/<name>/` otherwise).

- [ ] **Step 1: Update tests** in `test/build.test.mjs`: build a profile from the existing `sources` and pass `profile` instead of `sources` in every existing call:

```js
const profileFor = (overrides = {}) => ({
  name: 'test', title: 'GOOD VIBES', intro: 'clyde', categories: ['hn', 'uplift', 'maker', 'wonder', 'wholesome'],
  windowHours: { default: 48, wonder: 168 }, perSourceCap: 5, maxItems: 40, blocklist: [], sources, ...overrides,
});
```

and add:

```js
test('intro none never calls the client and blocklisted titles never render', async () => {
  const explodingClient = { messages: { create: async () => assert.fail('no Claude call for intro none') } };
  const profile = profileFor({ title: 'CRITTERS', intro: 'none', greeting: 'Hello critters', blocklist: ['reef'] });
  const { html, dropped } = await runBuild({ profile, fetchImpl: fixtureFetch, client: explodingClient, now, imageDeps: imageDeps() });
  assert.match(html, /<div class="clyde">Hello critters<\/div>/);
  assert.doesNotMatch(html, /Reef bounces back/);
  assert.deepEqual(dropped.map((item) => item.title), ['Reef bounces back after decade of restoration']);
});

test('output goes to dist/ for joel and dist/<name>/ otherwise', () => {
  assert.match(outputDir('joel').pathname, /\/dist\/$/);
  assert.match(outputDir('critters').pathname, /\/dist\/critters\/$/);
});
```

(Check the exact fixture title in `test/fixtures/rss.xml` and that only one item contains "reef"; adjust the term if not.)

- [ ] **Step 2: Run** `node --test test/build.test.mjs` — expect FAIL.

- [ ] **Step 3: Implement** `src/build.mjs`:

```js
import { parseArgs } from 'node:util';
import { filterItems } from './filter.mjs';
import { loadProfile } from './profile.mjs';

const DEFAULT_PROFILE = 'joel';
export const outputDir = (name) => (name === DEFAULT_PROFILE ? DIST_DIR : new URL(`${name}/`, DIST_DIR));

export async function runBuild({ profile, fetchImpl = fetch, client, now = new Date(), imageDeps }) {
  const { items, report } = await fetchAll(profile.sources, { fetchImpl, now });
  if (report.every((entry) => !entry.ok)) return { html: null, report, dropped: [] };

  const { kept, dropped } = filterItems(items, profile.blocklist);
  const mixed = mixItems(kept, now, profile);
  const [{ items: withImages, thumbNames, imageSummary }, intro] = await Promise.all([
    addImages(mixed, { fetchImpl, imageDeps }),
    profile.intro === 'clyde' ? writeIntro(mixed, { client }) : null,
  ]);
  const failures = report.filter((entry) => !entry.ok).map((entry) => entry.name);
  const html = renderPage({
    items: withImages, intro, failures, builtAt: now,
    title: profile.title, categories: profile.categories, greeting: profile.greeting ?? null,
  });
  return { html, report, imageSummary, thumbNames, dropped };
}
```

`main()`: `const { values } = parseArgs({ options: { profile: { type: 'string', default: DEFAULT_PROFILE } } });` then `loadProfile` inside try/catch (print the message, `process.exit(1)`); `client = profile.intro === 'clyde' ? loadClient() : null` (warn only when `intro` is `clyde` and no key); `imgDir = fileURLToPath(new URL('img/', outDir))`; log `filtered N` then one `  ⊘ <title> (<source>)` line per dropped item; write `index.html` atomically into `outDir`; prune `imgDir` only.

`Makefile`: add `critters: node_modules ## Build the critters page and open it` running `node src/build.mjs --profile critters && open dist/critters/index.html`, and add `critters` to `.PHONY`.

`README.md`: replace the Feeds section's `sources.json` with profiles (`profiles/<name>.json`, fields table in brief, `--profile`), note `sharp` replaces `sips`, add a "Critters page" section (URL, `make critters`, daily workflow, blocklist tuning from the Actions log, 60-day schedule note) and remove "deploying" from Not yet.

- [ ] **Step 4: Run** `npm test`, then `node src/build.mjs --profile critters` (live network) and check the log shows each feed, a `filtered` line and `Wrote …/dist/critters/index.html`; then `node src/build.mjs` writes `dist/index.html` as before. **Commit** `feat: build any profile with --profile; critters page`.

---

### Task 7: Deploy

**Files:** Create `.github/workflows/critters.yml`.

- [ ] **Step 1: Write the workflow**

```yaml
name: Critters page

on:
  schedule:
    - cron: '0 11 * * *'
  workflow_dispatch:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm test
      - run: node src/build.mjs --profile critters
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist/critters

  deploy:
    needs: build
    runs-on: ubuntu-latest
    permissions:
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4

  # GitHub disables schedules after 60 days without repo activity; re-enabling resets that.
  keepalive:
    runs-on: ubuntu-latest
    permissions:
      actions: write
    steps:
      - run: gh api -X PUT "repos/${{ github.repository }}/actions/workflows/critters.yml/enable"
        env:
          GH_TOKEN: ${{ github.token }}
```

Commit `ci: build and deploy the critters page daily`.

- [ ] **Step 2: Merge** `critters-page` into `main` (fast-forward).

- [ ] **Step 3: Publish** (Joel authorized deployment): `gh repo create joelmgallant/good-vibes --public --source . --remote origin`, enable Pages with the Actions source: `gh api -X POST repos/joelmgallant/good-vibes/pages -f build_type=workflow`, then `git push -u origin main`.

- [ ] **Step 4: Verify** with `gh run watch` that build, deploy and keepalive all succeed (if keepalive fails, remove the job and document the 60-day re-enable in the README instead). Then `curl -sI https://joelmgallant.com/good-vibes/` returns 200, and the body contains `<h1 class="wordmark">CRITTERS</h1>` and rows tagged `cute`, `wins` and `curious`.
