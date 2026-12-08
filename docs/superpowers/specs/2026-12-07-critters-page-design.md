# Critters Page — Design

Date: 2026-12-07
Status: Approved (brainstorming), pending implementation plan

## Goal

A second, shared good-vibes page for a small group of friends, starting with their first request: animals. It mixes cute animal posts, wildlife good news, and curious animal science. It rebuilds every morning in GitHub Actions and is served at `https://joelmgallant.com/good-vibes/`.

The page is meant as a refuge from doomscrolling, so it is strict about tone. It carries no animal death, illness or cruelty, no politics, and no "despite everything" framing.

The existing personal page keeps working exactly as it does today.

## Success criteria

- `node src/build.mjs` (no arguments) still writes `dist/index.html` from the personal profile, rendering the same HTML as today for the same inputs.
- `node src/build.mjs --profile critters` writes `dist/critters/index.html` and `dist/critters/img/`, with no Clyde API call.
- Items whose titles match the critters blocklist never reach the page, and the build log names each one it dropped.
- Thumbnails are made with `sharp`, so the build runs on macOS and Linux alike.
- A scheduled GitHub Actions workflow in the public `joelmgallant/good-vibes` repo builds the critters profile daily and deploys it to GitHub Pages. A build where every feed fails deploys nothing, so the last good page stays up.
- `npm test` passes offline.

## Profiles

A profile is one JSON file in `profiles/`. `sources.json` moves to `profiles/joel.json`.

```json
{
  "title": "CRITTERS",
  "intro": "none",
  "greeting": "Speak with Animals, cast as a ritual. No spell slots used.",
  "categories": ["cute", "wins", "curious"],
  "windowHours": { "default": 168, "wins": 720 },
  "perSourceCap": 8,
  "maxItems": 40,
  "blocklist": ["died", "..."],
  "sources": [{ "name": "...", "url": "...", "category": "cute", "type": "rss" }]
}
```

| Field | Meaning | Personal-profile value |
|---|---|---|
| `title` | Header wordmark and `<title>` | `GOOD VIBES` |
| `intro` | `clyde` (one Claude call, today's behaviour) or `none` (no call, no Clyde box) | `clyde` |
| `greeting` | Optional static line shown where the Clyde box would be, when `intro` is `none` | absent |
| `categories` | Interleave order and the header's category list | `["hn","uplift","maker","wonder","wholesome"]` |
| `windowHours` | Freshness window per category, with `default` | `{ "default": 48, "wonder": 168 }` |
| `perSourceCap` | Max items per source | `5` |
| `maxItems` | Page length | `40` |
| `blocklist` | Terms that drop an item (see Filter) | `[]` |
| `sources` | Same entry shape as today's `sources.json` | today's 12 feeds |

`src/profile.mjs` (new, pure) loads and validates a profile. It rejects a missing or empty `sources`, an `intro` other than `clyde`/`none`, a source whose `category` is not in `categories`, and a non-positive `perSourceCap`/`maxItems`/window. It names the profile file and the field in the error. The build exits non-zero on an invalid profile before fetching anything.

`build.mjs` takes `--profile <name>` (default `joel`). The personal profile writes to `dist/`, and any other profile writes to `dist/<name>/`. Each output folder holds its own `img/` and prunes only its own thumbnails.

## Critters sources (v1)

All returned HTTP 200 with items on 2026-12-07.

| Category | Source | URL | Note |
|---|---|---|---|
| cute | Lemmy c/aww | `https://lemmy.world/feeds/c/aww.xml?sort=Hot` | 20 items, image posts; links go to the Lemmy post |
| cute | Lemmy c/cat | `https://lemmy.world/feeds/c/cat.xml?sort=Hot` | 20 items, all from the last 7 days |
| wins | Good News Network: Animals | `https://www.goodnewsnetwork.org/category/news/animals/feed/` | About 2 new items a week, hence the 30-day window |
| wins | Rewilding Europe | `https://rewildingeurope.com/feed/` | Low volume, consistently positive |
| curious | Phys.org: Plants & Animals | `https://phys.org/rss-feed/biology-news/plants-animals/` | High volume; relies on the blocklist (e.g. disease studies) |

Rejected on 2026-12-07: Guardian wildlife and Mongabay (mostly decline, trafficking and cruelty stories that no keyword list can make safe), Audubon (policy and advocacy, i.e. politics), The Dodo, Live Science, WCS, Re:wild, Discover Wildlife (404), Treehugger and Positive News (403), Reddit (OAuth), and several Lemmy communities (empty feeds). Mastodon hashtag feeds work, but their items have no titles and are strangers' personal photos, so v1 does not re-host them.

The `cute`, `wins` and `curious` categories get tag colours from the existing palette (`#ff006e`, `#06d6a0`, `#3a86ff`) and fallback-tile monograms `CU`, `WI`, `CR`.

## Locked posts

`normalize.mjs` drops any item whose title starts with `Protected:` or `Private:` (WordPress password-protected and private posts), for every profile: readers cannot open them. Found live in the Rewilding Europe feed on 2026-12-07.

## Filter (`src/filter.mjs`, pure)

- `filterItems(items, blocklist)` returns `{ kept, dropped }`.
- A term matches as a whole word or whole phrase, case-insensitively, against the item title. Inflections are listed explicitly rather than stemmed (`die`, `dies`, `died`, `dying`), so `diet` and `skill` never match.
- It runs after normalization and before mixing, so a dropped item never takes a source's cap slot.
- The build logs `filtered N: <title> (<source>)` for each dropped item, so the list can be tuned from the Actions log.

The critters blocklist covers four groups:

1. Death and loss: `die`, `dies`, `died`, `dying`, `dead`, `death`, `deaths`, `kill`, `kills`, `killed`, `killing`, `euthanize`, `euthanized`, `euthanasia`, `put down`, `rainbow bridge`, `rip`, `passed away`, `in memoriam`, `goodbye`, `last day`, `carcass`, `corpse`.
2. Illness and injury: `cancer`, `tumor`, `tumour`, `disease`, `sick`, `illness`, `infection`, `virus`, `injured`, `injury`, `wounded`.
3. Harm: `abuse`, `abused`, `cruelty`, `tortured`, `poaching`, `poacher`, `poachers`, `trafficking`, `trafficked`, `slaughter`, `cull`, `culling`, `hunting`, `trophy`.
4. Politics and doom: `trump`, `election`, `minister`, `government`, `congress`, `parliament`, `senate`, `lawsuit`, `protest`, `war`, `climate crisis`, `collapse`, `crisis`, `risk`, `risks`, `threat`, `threats`, `decline`, `declining`.

`extinct`, `extinction` and `endangered` are deliberately **not** blocked: good-news headlines use them ("Oysters make a comeback after extinction", "endangered seal pup rescued").

The filter is title-only in v1. A sad story with a neutral title can still get through, and the logged drop list is how the terms get tuned.

## Mixing

`mixItems(items, now, config)` takes `{ categories, windowHours, perSourceCap, maxItems }` from the profile. Its defaults are today's constants, so existing tests and the personal page are unchanged. The rules themselves (window, dedupe, cap, round-robin interleave, truncate) are the same.

## Page

- Same "Night session" look and the same read/dismiss behaviour (each visitor's marks live in their own browser).
- The header wordmark and `<title>` come from `title`, and the category list from `categories`.
- With `intro: none`, the Clyde box shows `greeting` if set, with no "CLYDE SEZ:" label. With no greeting, the box is omitted entirely.
- Thumbnails are re-hosted under the profile's `img/` as today, so the page makes no third-party requests.

## Thumbnails

`resizeWithSips` is replaced by `resizeWithSharp(inputPath, outputPath)`: fit inside 240×240, never enlarge, JPEG quality 80. The signature and the "check the output exists and is non-empty" guard stay. SVG stays rejected at download. `sharp` becomes a dependency (prebuilt for darwin-arm64 and linux-x64). The `/usr/bin/sips` call is removed, so nothing in the build is macOS-only.

## Deployment

- A new **public** GitHub repo, `joelmgallant/good-vibes`, with `main` as the default branch. Pages source: "GitHub Actions". Because `joelmgallant.github.io` has the custom domain `joelmgallant.com`, the project site is served at `https://joelmgallant.com/good-vibes/`. Creating the repo and enabling Pages are confirmed with Joel at implementation time, because they publish the code.
- `.github/workflows/critters.yml`:
    - Triggers: `schedule` at `0 11 * * *` (07:00 Atlantic standard time), `workflow_dispatch`, and `push` to `main`.
    - Job `build`: `ubuntu-latest`, `actions/setup-node` with Node 24, `npm ci`, `npm test`, `node src/build.mjs --profile critters`, then `actions/upload-pages-artifact` with `dist/critters`.
    - Job `deploy`: `actions/deploy-pages`, with `pages: write` and `id-token: write`.
    - No secrets. The critters profile never constructs an Anthropic client.
- If the build exits non-zero (an invalid profile, or every feed failed), the upload and deploy steps don't run, and the previous deployment stays live.
- GitHub disables scheduled workflows in a public repo after 60 days with no repository activity. A final step calls `PUT /repos/{owner}/{repo}/actions/workflows/critters.yml/enable` with the job's `GITHUB_TOKEN` (`actions: write`) to keep the schedule alive. Implementation must confirm the call succeeds. If it doesn't, the fallback is to document the 60-day re-enable in the README.
- The repo stays free of personal details: no names, chat content or profiles of the readers, in code or docs.

## Local use

- `make critters` builds the critters profile and opens `dist/critters/index.html`.
- `make launch`, `make build` and `make open` keep their current meaning (the personal profile).

## Testing

`node:test`, offline. New and changed tests:

- `profile`: valid profiles load, and each validation rule rejects with a message that names the field. Both real profiles in `profiles/` pass validation.
- `filter`: whole-word and phrase matching, case-insensitivity, no matches inside other words (`diet`, `skill`, `warm`), and the exact `kept`/`dropped` split. The critters blocklist does not drop a set of known-good headlines ("This Blue Whale Population Grew 1,000%", "Oysters Are Making a Comeback After Extinction").
- `mix`: a custom config changes the window, cap, order and length. The default config reproduces today's results.
- `render`: `title` and `categories` appear in the header. `intro: none` with a greeting renders the box without the label, and without a greeting renders no box.
- `thumbnails`: `resizeWithSharp` shrinks a generated 800×600 image to 240×180 and leaves a 100×100 image at 100×100.
- `build`: the critters profile never calls the client, filtered items are absent from the HTML, and output paths are per profile.
- `make e2e` is unchanged and runs locally only (it needs Chrome).

Acceptance after deployment: a `workflow_dispatch` run goes green, and `https://joelmgallant.com/good-vibes/` returns 200 with the CRITTERS wordmark and at least one item from each category.

## Addendum (2026-12-07): bigger pictures

- Profiles gain `layout` (`rows`, the default, or `cards`) and `thumbSize` (default 240). Critters uses `cards` and 640.
- `cards` puts `layout-cards` on `<body>`; the same row markup becomes a responsive grid (`minmax(260px, 1fr)`, picture first at 4:3, up to 1120px wide), so read/dismiss keeps working unchanged.
- Thumbnail names hash the size with the URL, so a 640px profile never reuses a 240px file.
- Items carry `imageWidth`, the width the feed declares (or null). When it is below `thumbSize`, the build tries the article's `og:image` first and keeps the feed image as the fallback. Phys.org's feed ships 90×90 thumbnails; its `og:image` is 2880px wide.
- The Phys.org feed URL moved to `https://phys.org/rss-feed/biology-news/animals/` (the old one redirects).

## Not in v1

Mastodon sources, per-person sections, filtering on item descriptions, a separate visual theme, deploying the personal page, and a namespaced `localStorage` key (only needed if a second good-vibes page ever shares the origin).
