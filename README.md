# Good Vibes

Hacker News mixed with good-vibes feeds (uplifting news, wonder, wholesome, maker) in one static page, introduced each build by Clyde.

## Run

```bash
make launch          # install if needed, fetch feeds, write dist/index.html, open it
make test            # offline, fixtures only
make                 # list all targets
```

## Clyde's intro

One `claude-haiku-5-5` call per build. The API key is read at call time from `~/.secrets/tokens/anthropic-api-key` and never written anywhere. With no key, no credit, or any API error, the page uses a canned line and the build still succeeds; the build log says why.

## Feeds

Edit `sources.json`. Each entry is `{ name, url, category, type }`:

- `category`: one of `hn`, `uplift`, `maker`, `wonder`, `wholesome` (this sets the interleave order and tag colour)
- `type`: `rss` (RSS 2.0 or Atom both work) or `hn-top`

A feed that errors, times out (10s), or returns a page with no items is skipped and named in the page footer. The build fails only if every feed fails, and it leaves the previous `dist/index.html` untouched.

## Mixing

48h window (7 days for `wonder`), deduped by normalized URL, max 5 per source, round-robin across categories, 40 items.

## Images

Each story gets a thumbnail from its feed (`media:content`, `media:thumbnail`, an image enclosure, or the first inline `<img>`), or else from the article's `og:image`. The build downloads each image and shrinks it with macOS `sips` to `dist/img/<hash>.jpg`, so the page makes no third-party requests when viewed. Existing thumbnails are reused and unreferenced ones are deleted after each build. A story with no usable image gets a tile in its category colour (`HN`, `UP`, `MK`, `WO`, `WH`). The build log prints a summary like `images: 36/40 (feed 24, og 13) · 4 fallback`.

## Read and dismissed

Nothing is marked automatically. Clicking a story's title, or its ✓ button, marks it read and fades it (press ✓ again to unmark). ✕ dismisses a story and hides it; the header's "N dismissed · undo" brings dismissed stories back. "hide read" hides read stories. Marks live in this browser's `localStorage` and expire after 14 days.

`make e2e` runs browser regression tests for this in headless Chrome (fixture page, no network).

## Not yet

Reddit (needs OAuth), thumbs and source tuning, scheduled rebuilds, deploying to joelmgallant.com.
