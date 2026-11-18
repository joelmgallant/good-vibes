# Good Vibes Reader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Node build script that merges HN with good-vibes feeds into one static, self-contained "Night session" HTML page hosted by a Claude-written Clyde intro.

**Architecture:** A pipeline of small pure modules (normalize → mix → render) plus two side-effecting edges (fetch, Claude). Each edge takes an injected dependency (`fetchImpl`, `client`) so tests run offline. `build.mjs` wires everything and writes `dist/index.html`.

**Tech Stack:** Node 24 ESM, `fast-xml-parser`, `@anthropic-ai/sdk`, `node:test` + `node:assert/strict`.

Spec: `docs/superpowers/specs/2026-11-18-good-vibes-reader-design.md`

## Global Constraints

- Node 24, ES modules (`"type": "module"`), no TypeScript, no bundler.
- Runtime deps limited to `fast-xml-parser` and `@anthropic-ai/sdk`. No test framework deps.
- Model `claude-haiku-5-5`, `output_config.effort: "low"`, `max_tokens: 2000`.
- The API key is read from `~/.secrets/tokens/anthropic-api-key` at call time. It is never logged, never written to disk and never rendered.
- `User-Agent: good-vibes-reader/0.1` on every request; 10s timeout per feed.
- Window 48h (`wonder`: 7d); 5 per source; interleave order `hn, uplift, maker, wonder, wholesome`; 40 items max.
- Only `http:`/`https:` URLs survive normalization.
- Every module stays under 200 LOC.
- `npm test` must pass with no network.

## File map

| File | Responsibility |
|---|---|
| `package.json` | scripts `build`, `test`; deps |
| `sources.json` | feed list |
| `src/url.mjs` | `normalizeUrl(raw) → string \| null` |
| `src/normalize.mjs` | `parseFeed(xml, source, now)`, `hnItemToItem(record, source)` → Item[] / Item |
| `src/mix.mjs` | `mixItems(items, now) → Item[]` |
| `src/fetch-feeds.mjs` | `fetchAll(sources, {fetchImpl, now}) → {items, report}` |
| `src/clyde-intro.mjs` | `writeIntro(items, {client}) → Promise<string>`, `loadClient()` |
| `src/seen.mjs` | `pruneSeen(map, now, maxAgeMs)` (pure, also inlined into page) |
| `src/page/styles.css` | Night-session CSS |
| `src/page/seen-client.js` | browser script (seen memory, toggle) |
| `src/render.mjs` | `renderPage({items, intro, failures, builtAt}) → string` |
| `src/build.mjs` | `runBuild({sources, fetchImpl, client, now}) → {html, report}` + CLI entry |
| `test/fixtures/*` | rss.xml, atom.xml, hn-item.json |

---

### Task 1: Scaffold + URL normalization

**Files:** Create `package.json`, `src/url.mjs`, `test/url.test.mjs`

**Interfaces:** Produces `normalizeUrl(raw: string) → string | null`, which returns null for non-http(s) URLs or unparseable input.

- [ ] Step 1: Write `package.json` (`type: module`, scripts `test: node --test test/`, `build: node src/build.mjs`), then `npm i fast-xml-parser @anthropic-ai/sdk`.
- [ ] Step 2: Write the failing test:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl } from '../src/url.mjs';

test('collapses www, utm, fragment, trailing slash, host case', () => {
  const variants = [
    'https://www.Example.com/a/b/?utm_source=x&utm_medium=y#top',
    'https://example.com/a/b',
    'https://EXAMPLE.com/a/b/',
  ];
  for (const v of variants) assert.equal(normalizeUrl(v), 'https://example.com/a/b');
});
test('keeps non-utm query params', () => {
  assert.equal(normalizeUrl('https://x.com/p?id=3&utm_campaign=z'), 'https://x.com/p?id=3');
});
test('rejects non-http schemes and junk', () => {
  assert.equal(normalizeUrl('javascript:alert(1)'), null);
  assert.equal(normalizeUrl('not a url'), null);
  assert.equal(normalizeUrl(undefined), null);
});
```

- [ ] Step 3: `npm test`. Expected: FAIL (module not found).
- [ ] Step 4: Implement:

```js
export function normalizeUrl(raw) {
  let parsed;
  try { parsed = new URL(String(raw ?? '').trim()); } catch { return null; }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
  parsed.hash = '';
  for (const key of [...parsed.searchParams.keys()]) {
    if (key.toLowerCase().startsWith('utm_')) parsed.searchParams.delete(key);
  }
  let out = parsed.toString();
  if (!parsed.search) out = out.replace(/\/+$/, '');
  return out;
}
```

- [ ] Step 5: `npm test`. Expected: 3 pass. Commit `feat: scaffold project and URL normalization`.

### Task 2: Feed normalization

**Files:** Create `src/normalize.mjs`, `test/normalize.test.mjs`, `test/fixtures/rss.xml`, `test/fixtures/atom.xml`, `test/fixtures/hn-item.json`

**Interfaces:**
- Consumes `normalizeUrl`.
- Produces `parseFeed(xml: string, source: {name, category}, now: Date) → Item[]` (handles both RSS 2.0 and Atom) and `hnItemToItem(record, source) → Item | null`.
- `Item = { id, title, url, source, category, publishedAt: ISO string, hn: {points, comments, threadUrl} | null }`.

- [ ] Step 1: Write fixtures:
    - RSS: 3 items. One is normal, one has `&amp;` in the title and no pubDate, and one has a `javascript:` link.
    - Atom: 2 entries with `<link rel="alternate" href>`, one with `<updated>` only.
    - HN JSON: `{id: 1, title, url, score: 150, descendants: 42, time: 1795000000, type: "story"}`.
- [ ] Step 2: Write tests:
    - The RSS fixture yields 2 items; the decoded title contains `&`; the missing date equals `now.toISOString()`; the `javascript:` item is dropped.
    - Atom yields 2 items, with the date taken from `published || updated`.
    - HN maps `points: 150`, `comments: 42`, `threadUrl: https://news.ycombinator.com/item?id=1`, `publishedAt` from `time*1000`.
    - An HN text post (no url) uses `threadUrl` as `url`.
- [ ] Step 3: Run and see it FAIL. Then implement with `XMLParser({ignoreAttributes:false, attributeNamePrefix:'@_', htmlEntities:true})`.
    - Decode remaining entities.
    - `asArray` helper.
    - RSS path `rss.channel.item`; Atom path `feed.entry`.
    - Atom link pick: first `link` with rel `alternate` or no rel.
    - Titles trimmed, with any tags stripped.
    - Invalid dates fall back to `now`.
- [ ] Step 4: Tests pass. Commit `feat: normalize RSS, Atom and HN items`.

### Task 3: Mixing

**Files:** Create `src/mix.mjs`, `test/mix.test.mjs`

**Interfaces:** Consumes Item[]. Produces `mixItems(items: Item[], now: Date) → Item[]`, plus exported constants `CATEGORY_ORDER` and `MAX_ITEMS = 40`.

- [ ] Step 1: Tests (use an `item(overrides)` factory helper):
    - A 3-day-old `uplift` item is dropped, but a 3-day-old `wonder` item is kept.
    - Same id twice (one with `hn`, one without) → the one with `hn` is kept.
    - 8 items from one source → 5 kept, newest first.
    - One item each of `wholesome, hn, maker` → output order `hn, maker, wholesome`.
    - 2 hn + 1 uplift → order `hn, uplift, hn`.
    - 100 items across many sources → length 40.
- [ ] Step 2: FAIL, then implement: window filter → dedupe Map (prefer `hn`) → group by source, sort desc, slice 5 → group by category, sort desc → round-robin over `CATEGORY_ORDER` → slice 40.
- [ ] Step 3: Pass. Commit `feat: mix items with window, dedupe, cap and interleave`.

### Task 4: Fetching

**Files:** Create `src/fetch-feeds.mjs`, `test/fetch-feeds.test.mjs`

**Interfaces:**
- Consumes `parseFeed` and `hnItemToItem`.
- Produces `fetchAll(sources, {fetchImpl = fetch, now = new Date(), timeoutMs = 10000}) → Promise<{items: Item[], report: Array<{name, ok: boolean, count?: number, reason?: string}>}>`.
- `hn-top` type: fetch the top-story ids, take the first 60, fetch `https://hacker-news.firebaseio.com/v0/item/<id>.json` for each, keep `type === 'story' && score >= 100`.

- [ ] Step 1: Tests with a fake `fetchImpl(url)` returning `{ok, status, text(), json()}`:
    - An rss source with fixture XML gives `ok: true` and count 2.
    - A 500 response gives `ok: false` with reason `HTTP 500`, and the other feeds still return items.
    - A thrown error gives `ok: false` with the error message as reason.
    - `hn-top` with ids `[1,2]`, where item 2 has score 50 → 1 item.
    - Each fake call receives `headers['User-Agent'] === 'good-vibes-reader/0.1'` and a `signal`.
- [ ] Step 2: FAIL, then implement with `Promise.allSettled` per source and `AbortSignal.timeout(timeoutMs)`.
- [ ] Step 3: Pass. Commit `feat: fetch feeds in parallel with per-feed failure capture`.

### Task 5: Clyde intro

**Files:** Create `src/clyde-intro.mjs`, `test/clyde-intro.test.mjs`

**Interfaces:**
- Produces `writeIntro(items, {client}) → Promise<string>`, which never throws.
- Produces `loadClient({keyPath}) → Anthropic | null`, which returns null if the key file is missing or empty.
- Produces exported `CANNED_LINES: string[]`.

- [ ] Step 1: Tests:
    - A fake client whose `messages.create` resolves `{stop_reason:'end_turn', content:[{type:'thinking',thinking:''},{type:'text',text:' Hey dude. '}]}` → `'Hey dude.'`.
    - The fake receives `model === 'claude-haiku-5-5'`, `output_config.effort === 'low'`, and a user message listing the first 10 titles.
    - A rejected promise → result is in `CANNED_LINES`.
    - `stop_reason: 'refusal'` → canned.
    - Empty text → canned.
    - `client: null` → canned.
    - `loadClient({keyPath: '/nonexistent'})` → null.
- [ ] Step 2: FAIL, then implement. The system prompt says: chill sharp surfer named Clyde; 2–3 sentences; only reference the given stories; never invent facts; at most two slang words; no markdown. Concatenate `text` blocks.
- [ ] Step 3: Pass. Commit `feat: Clyde intro via Claude with canned fallback`.

### Task 6: Page rendering + seen memory

**Files:** Create `src/seen.mjs`, `src/page/styles.css`, `src/page/seen-client.js`, `src/render.mjs`, `test/seen.test.mjs`, `test/render.test.mjs`

**Interfaces:**
- Produces `pruneSeen(map: Record<string, number>, now: number, maxAgeMs: number) → Record<string, number>`.
- Produces `renderPage({items, intro, failures: string[], builtAt: Date}) → string`.
- Each row is `<li class="row" data-id="<escaped id>">`. The page inlines `pruneSeen.toString()`, `seen-client.js` and `styles.css`.

- [ ] Step 1: Seen tests: entries older than maxAge are removed, newer ones are kept, and the input isn't mutated.
- [ ] Step 2: Render tests:
    - The output contains `CLYDE SEZ`, the intro text and each title.
    - A title `<b>"Tom & Jerry"</b>` renders escaped.
    - An HN item renders `150 points` and a link to its threadUrl.
    - Failures render "wiped out this round"; no failures renders no footer text.
    - The output contains `<meta name="viewport"`, and there is no `<script src` or `<link rel="stylesheet"`.
- [ ] Step 3: FAIL, then implement.
    - Write the CSS from the spec palette.
    - Client JS: IntersectionObserver ≥50% for ≥1s queues ids; `pagehide` writes; a click marks the row seen immediately; on load, prune and fade; "hide seen" toggle under `gv:hideSeen`; every storage access in try/catch.
    - Relative age helper: `Xm`, `Xh`, `Xd`.
- [ ] Step 4: Pass. Commit `feat: render Night session page with seen memory`.

### Task 7: Build orchestration, sources, smoke test, live run

**Files:** Create `src/build.mjs`, `sources.json`, `test/build.test.mjs`, `README.md`

**Interfaces:**
- Consumes everything above.
- Produces `runBuild({sources, fetchImpl, client, now}) → Promise<{html: string | null, report}>`. `html` is null when every feed failed.
- CLI: logs the report and writes `dist/index.html`. It exits 1 without writing when `html` is null.

- [ ] Step 1: Smoke test:
    - A fake fetch serves fixtures and a fake client returns a known intro.
    - The HTML contains the intro and a fixture title.
    - The HTML does not contain the string `sk-ant`.
    - When every fetch fails, `html === null`.
- [ ] Step 2: FAIL, then implement, and write `sources.json` with the 12 spec feeds.
- [ ] Step 3: `npm test` all pass. Then run `npm run build` live (network plus one Haiku call) and check the per-feed report.
- [ ] Step 4: Render `dist/index.html` in headless Chrome at desktop width and at 390px, and view the screenshots.
- [ ] Step 5: Write a README (run, add a feed, where the key comes from). Commit `feat: build orchestration and live sources`.
