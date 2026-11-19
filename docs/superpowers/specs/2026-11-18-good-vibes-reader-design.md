# Good Vibes Reader — Design

Date: 2026-11-18
Status: Approved (brainstorming), pending implementation plan

## Goal

A personal news reader that mixes Hacker News with good-vibes sources (uplifting news, delight & wonder, wholesome, maker). A daily intro written in Clyde's surfer voice hosts the page, and the page uses the "Night session" look. v1 runs locally on the Mac. The output is a static HTML file, so it can later ship to joelmgallant.com unchanged.

## Success criteria

- `npm run build` produces a single self-contained `dist/index.html` (inline CSS + JS, no external requests at view time).
- The page shows a Clyde intro, then roughly 40 interleaved stories across the five categories.
- Stories already seen are faded on later visits, and a header toggle hides them.
- One or more dead feeds, or a failed Claude call, never fail the build.
- `npm test` passes offline (fixtures only, no network).

## Architecture

Node 24, ES modules. Pipeline of small modules orchestrated by `build.mjs`.

```
good-vibes/
  sources.json          # feed list
  src/
    fetch-feeds.mjs     # parallel fetch, 10s timeout per feed, collects failures
    normalize.mjs       # RSS / Atom / HN JSON -> Item
    mix.mjs             # window, dedupe, per-source cap, interleave
    clyde-intro.mjs     # one Claude call -> intro text, canned fallback
    render.mjs          # (items, intro, failures) -> HTML string
    build.mjs           # orchestration, writes dist/index.html
  test/
    fixtures/           # saved RSS/Atom/HN samples
    *.test.mjs
  dist/index.html       # generated, gitignored
```

Dependencies: `fast-xml-parser`, `@anthropic-ai/sdk`. Tests use the built-in `node:test`.

### Item shape

```js
{ id, title, url, source, category, publishedAt, // ISO string
  hn: { points, comments, threadUrl } | null }
```

`id` is the normalized URL. Normalization lowercases the host, strips `www.`, drops `utm_*` query params and the URL fragment, and removes any trailing slash.

## Sources (v1)

`sources.json` entries: `{ name, url, category, type }`, where `type` is one of `rss`, `atom` or `hn-top`.

| Category | Source | URL |
|---|---|---|
| hn | Hacker News top | `https://hacker-news.firebaseio.com/v0/topstories.json` (`hn-top`, ≥100 points) |
| maker | Show HN | `https://hnrss.org/show?points=100` |
| maker | Hackaday | `https://hackaday.com/blog/feed/` |
| maker | Low-tech Magazine | `https://solar.lowtechmagazine.com/posts/index.xml` |
| uplift | Good News Network | `https://www.goodnewsnetwork.org/feed/` |
| uplift | Reasons to be Cheerful | `https://reasonstobecheerful.world/feed/` |
| wonder | Colossal | `https://www.thisiscolossal.com/feed/` |
| wonder | Atlas Obscura | `https://www.atlasobscura.com/feeds/latest` |
| wonder | The Marginalian | `https://www.themarginalian.org/feed/` |
| wonder | Public Domain Review | `https://publicdomainreview.org/rss.xml` |
| wonder | Kottke | `https://feeds.kottke.org/main` |
| wholesome | Lemmy c/upliftingnews | `https://lemmy.world/feeds/c/upliftingnews.xml?sort=TopDay` |

All URLs returned HTTP 200 with a feed body on 2026-11-18. Excluded because they failed that day: Reddit (429/403 unauthenticated), Positive News (403), NASA APOD (RSS now serves HTML; API returned 500), Future Crunch (404).

HN top: fetch the top 60 IDs, fetch those item records in parallel, keep stories with `score >= 100`. Each item's `url` is the story link (or the HN thread for text posts), and `hn.threadUrl` is `https://news.ycombinator.com/item?id=<id>`.

Requests send `User-Agent: good-vibes-reader/0.1`.

## Mixing rules (`mix.mjs`, pure)

1. Window: keep items published within 48h. The `wonder` category gets 7 days.
2. Dedupe by `id`. When duplicates collide, keep the item that has `hn` data.
3. Cap at 5 items per source, newest first.
4. Interleave round-robin over categories in the fixed order `hn, uplift, maker, wonder, wholesome`, newest first within each category, and skip categories that run out.
5. Truncate to 40 items.

## Clyde intro (`clyde-intro.mjs`)

- One `messages.create` call to `claude-haiku-5-5`, `max_tokens` about 200.
- Input: the titles, sources and categories of the first 10 mixed items.
- System prompt: Clyde is a chill, sharp surfer. Write 2–3 sentences introducing today's set. Mention only stories from the given list, never invent facts, use no more than two slang words, and use no markdown.
- Key: read from `~/.secrets/tokens/anthropic-api-key` at call time and trimmed. It is never logged or rendered.
- Fallback: on a missing key, a thrown error or empty output, return a random line from a small canned list. The build continues either way.
- The function takes an injectable client, so tests mock it.

## Page (`render.mjs`) — "Night session"

- Palette: navy `#101a33` header and `#16223f` body, text `#e8ecf5`, muted `#6c7a99`, and a neon gradient `#ff006e → #ffbe0b → #3a86ff` used only on the header wordmark and the 3px header underline.
- Header: "GOOD VIBES" wordmark in heavy type, category labels in monospace, a "hide seen" toggle and the build timestamp.
- Clyde box: 2px `#ffbe0b` border, monospace, rotated −0.5°, with a "CLYDE SEZ:" label.
- Story rows: a monospace category tag in its colour (uplift `#06d6a0`, maker `#ffbe0b`, wholesome `#ff006e`, wonder `#3a86ff`, hn `#ff9f1c`), then the title link, then meta (domain · age, or for HN items: points · comments linking to the thread). Rows are separated by 1px `#26345a` lines.
- Footer: the names of feeds that failed this build ("Kottke wiped out this round"), or nothing if none failed.
- Dark only in v1. Must work at phone width: 16px side gutter, no horizontal scroll.
- All text is HTML-escaped. Only `http:` and `https:` URLs are rendered as links, and items with any other scheme are dropped.

### Seen memory (inline script)

- `localStorage` key `gv:seen` holds `{ [id]: firstSeenEpochMs }`.
- An item is marked seen when its link is clicked, or when its row was at least 50% visible in the viewport for 1s or more (`IntersectionObserver`). Visible rows are queued and written on `pagehide`, so they fade on the *next* visit, not the current one. A clicked item fades immediately.
- On load, IDs older than 14 days are pruned, and rows whose IDs are in the map get `opacity: .33`.
- The "hide seen" toggle hides faded rows, and the toggle state is remembered under `gv:hideSeen`.
- Every storage access is wrapped in try/catch, and the page renders normally without storage.

## Error handling

- Each feed: a 10s `AbortController` timeout. Any failure (network, non-2xx, parse) is recorded as `{ name, reason }` and the build skips that feed. A 2xx response that parses to zero items also counts as a failure ("no items in feed"), because block pages come back as 200 HTML.
- The build logs a per-feed summary (item count or failure reason) to stdout.
- The build exits non-zero only if every feed failed. In that case it does not write `dist/index.html`, so the last good page survives.

## Testing

`node:test`, run with `npm test`, fully offline.

- `normalize`: RSS, Atom and HN fixtures produce correct Items. Missing dates fall back to fetch time, and `javascript:` links are dropped.
- URL normalization: utm params, `www.`, trailing slash and fragment variants collapse to one id.
- `mix`: window cutoff per category, dedupe prefers HN data, the per-source cap holds, interleave order is correct, and the result is truncated to 40.
- `clyde-intro`: a mock client success returns the text, and a mock throw or a missing key returns a canned line.
- Seen pruning: extract the pruning logic as a pure function and test it.
- Smoke: run the build pipeline on fixtures with a mocked Clyde. The HTML contains the intro, an expected title and escaped special characters, and contains no API key.

## Out of scope (v1)

Reddit (needs OAuth), thumbs and source tuning, light mode, launchd scheduling, deploying to joelmgallant.com.

---

## Addendum (2026-11-18): Images + even-row layout

Approved after v1 shipped. This addendum supersedes the "Story rows" bullet above.

### Pipeline

fetch → mix → find images → thumbnails → Clyde → render.

### Item shape

Items gain two fields: `imageUrl: string | null` (the source image) and `thumb: string | null` (a path relative to `dist/`, e.g. `img/3fa2….jpg`).

### Finding images

1. **Feed (`normalize.mjs`):** use the first of `media:content` (image medium or type) → `media:thumbnail` → an `enclosure` whose type is `image/*` → the first `<img src>` in `content:encoded`, `description`, `content` or `summary`. The URL is resolved against the item link, and only http(s) URLs are kept.
2. **`og:image` (`og-image.mjs`):** runs only for mixed items without `imageUrl`. It fetches `item.url` (for HN, the story link), reads up to the first 256KB, takes `og:image`, then `og:image:secure_url`, then `twitter:image` (attributes may appear in either order), and resolves the result against the page URL. 8 requests at a time, 10s timeout each.

### Thumbnails (`thumbnails.mjs`)

- File: `dist/img/<first 16 hex chars of sha1(imageUrl)>.jpg`. If the file already exists, it is reused without a download.
- Download: 10s timeout. Only `image/*` content types, at most 5MB. The body is written to a temp file, then `sips -s format jpeg -Z 240 <tmp> --out <file>`.
- Any failure leaves `thumb: null`.
- After render, any file in `dist/img/` that the current page does not reference is deleted.
- The downloader and resizer are injected, so tests use fakes.

### Layout A: even rows

- Each row has a fixed height of 72px and is a flex row. The body is on the left, with a meta line (tag · points/domain · age) above a title clamped to 2 lines. The full title is in the `title` attribute.
- On the right is a 60×60 tile with 4px radius: either `<img loading="lazy" alt="" src="img/…">` with `object-fit: cover`, or a fallback with a gradient and border in the category colour plus a monogram (`HN`, `UP`, `MK`, `WO`, `WH`).
- On phones the rows keep the 72px height and the 60px tile.

### Error handling

Image steps never fail the build. The build log gets a summary line: `images: N/M (feed X, og Y) · Z fallback`.
