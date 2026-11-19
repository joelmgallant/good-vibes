# Images + Even Rows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Give every row an image (feed → og:image → category tile) in a fixed-height, even-row layout.

**Architecture:** Two new side-effecting modules (`og-image.mjs`, `thumbnails.mjs`) take injected I/O. `normalize.mjs` gains pure image extraction, and `render.mjs` switches to layout A. Spec: the addendum in `docs/superpowers/specs/2026-11-18-good-vibes-reader-design.md`.

## Global Constraints

- No new npm dependencies; resizing uses `/usr/bin/sips` via `execFile`.
- Thumbnails: 240px on the long side, JPEG, `dist/img/<sha1-16>.jpg`; 5MB cap; `image/*` only; 10s timeouts.
- og:image fetches: 8 at a time, first 256KB only, only for mixed items with no `imageUrl`.
- Image failures never fail the build.
- Every module stays under 200 LOC; `npm test` stays offline.

### Task 1: Feed image extraction
- [ ] Add a `test/fixtures/rss-images.xml` fixture: one item each for media:content, media:thumbnail, image enclosure, inline `<img>` in content:encoded (relative src), and none.
- [ ] Failing tests: expected `imageUrl` per item; the relative src is resolved against the item link; existing tests gain `imageUrl: null`.
- [ ] Implement `feedImage(entry, baseUrl)` in `normalize.mjs`; `hnItemToItem` sets `imageUrl: null`.
- [ ] Green, then commit.

### Task 2: og:image enrichment
- [ ] Failing tests for `extractOgImage(html, pageUrl)`: property-first and content-first order, relative URL, twitter fallback, none → null.
- [ ] Failing tests for `addOgImages(items, {fetchImpl, concurrency})`: only fetches items without `imageUrl`, failures leave null, and the returned stats count `og`.
- [ ] Implement with a small `mapLimit` helper and a 256KB read cap via the response body reader.
- [ ] Green, then commit.

### Task 3: Thumbnails
- [ ] Failing tests for `makeThumbnails(items, {imgDir, download, resize})` using a temp dir and fakes:
    - Creates `img/<hash>.jpg`, sets `thumb`.
    - Cache hit skips the download.
    - Download/resize failure gives `thumb: null`.
    - Non-image content type is rejected.
- [ ] Failing test for `pruneThumbnails(imgDir, keepNames)`.
- [ ] Implement, with real `downloadImage` (fetch, caps) and `resizeWithSips` (execFile) as default deps.
- [ ] Green, then commit.

### Task 4: Layout A render + build wiring
- [ ] Failing render tests:
    - A row with `thumb` renders `<img loading="lazy" … src="img/…">`.
    - A row without one renders the `tile-fallback tile-hn` HN monogram.
    - The title attribute carries the full title.
    - The tag sits inside `.meta`.
- [ ] Update the CSS: 72px rows, line clamp, tiles.
- [ ] Build test: fake `imageDeps` produce thumbs, and the summary line is returned.
- [ ] Wire `build.mjs`: mix → addOgImages → makeThumbnails → intro → render → prune; log the summary.
- [ ] `make test`, `make launch`, then screenshots at desktop and 390px. Commit.
