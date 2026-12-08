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

## Profiles

Each page is built from a profile in `profiles/<name>.json`. `node src/build.mjs` builds `joel` into `dist/index.html`; `node src/build.mjs --profile <name>` builds any other profile into `dist/<name>/index.html`.

| Field | Meaning |
|---|---|
| `title` | Header wordmark and page title |
| `intro` | `clyde` (one Claude call) or `none` (no call) |
| `greeting` | Optional static line shown instead of Clyde when `intro` is `none` |
| `categories` | Interleave order and the header's category list; every source's `category` must be one of these |
| `windowHours` | Freshness window per category, with a `default` |
| `perSourceCap`, `maxItems` | Max items per source, and page length |
| `layout` | `rows` (default: compact list) or `cards` (picture-first grid) |
| `thumbSize` | Thumbnail long side in pixels (default 240) |
| `blocklist` | Whole words or phrases that drop an item when they appear in its title (case-insensitive) |
| `sources` | `{ name, url, category, type }`, where `type` is `rss` (RSS 2.0 or Atom) or `hn-top` |

A profile that fails validation stops the build before anything is fetched, and the error names the field.

A feed that errors, times out (10s), or returns a page with no items is skipped and named in the page footer. The build fails only if every feed fails, and it leaves the previous `index.html` untouched. Password-protected and private WordPress posts (`Protected:` / `Private:` titles) are always skipped.

## Mixing

Filter by the blocklist, keep items inside their category's window, dedupe by normalized URL, cap per source, round-robin across categories in profile order, truncate. For `joel`: 48h window (7 days for `wonder`), max 5 per source, 40 items.

## Images

Each story gets a thumbnail from its feed (`media:content`, `media:thumbnail`, an image enclosure, or the first inline `<img>`), or else from the article's `og:image`. When the feed declares its image narrower than the profile's `thumbSize` (Phys.org ships 90×90), the article's `og:image` is tried first and the feed image is the fallback. The build downloads each image and shrinks it with `sharp` to `img/<hash>.jpg` beside the profile's page, so the page makes no third-party requests when viewed. Existing thumbnails are reused and unreferenced ones are deleted after each build. A story with no usable image gets a tile in its category colour (`HN`, `UP`, `MK`, `WO`, `WH`). The build log prints a summary like `images: 36/40 (feed 24, og 13) · 4 fallback`.

## Read and dismissed

Nothing is marked automatically. Clicking a story's title, or its ✓ button, marks it read and fades it (press ✓ again to unmark). ✕ dismisses a story and hides it; the header's "N dismissed · undo" brings dismissed stories back. "hide read" hides read stories. Marks live in this browser's `localStorage` and expire after 14 days.

`make e2e` runs browser regression tests for this in headless Chrome (fixture page, no network).

## Critters page

A shared animals page for friends: cute posts, wildlife wins, and curious animal science, with a strict blocklist (no death, illness, cruelty or politics). Live at <https://joelmgallant.com/good-vibes/>.

- `make critters` builds it locally and opens it.
- `.github/workflows/critters.yml` builds and deploys it to GitHub Pages every day at 11:00 UTC, on every push to `main`, and on demand (`gh workflow run critters.yml`). It uses no secrets. If the build fails, nothing is deployed and the previous page stays up.
- To tune the blocklist, read the build log: it prints `filtered N` and one `⊘` line per dropped title.
- GitHub disables a public repo's schedules after 60 days without activity. The workflow's `keepalive` job re-enables its own schedule on every run.

## Not yet

Reddit (needs OAuth), Mastodon sources, filtering on descriptions, deploying the personal page.
