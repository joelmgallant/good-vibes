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

## Seen memory

Stories you click, or that sit at least half on screen for a second, fade on your next visit ("hide seen" hides them). Stored in this browser's `localStorage`, pruned after 14 days.

## Not yet

Reddit (needs OAuth), thumbs and source tuning, scheduled rebuilds, deploying to joelmgallant.com.
