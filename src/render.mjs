import { readFileSync } from 'node:fs';
import { pruneOld, markIn, toggleIn } from './read-state.mjs';
import { CATEGORY_ORDER } from './mix.mjs';

const pageAsset = (name) => readFileSync(new URL(`./page/${name}`, import.meta.url), 'utf8');

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPES[char]);

function relativeAge(publishedAt, builtAt) {
  const minutes = Math.max(0, Math.round((builtAt - Date.parse(publishedAt)) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

const domainOf = (url) => new URL(url).hostname.replace(/^www\./, '');

const MONOGRAMS = { hn: 'HN', uplift: 'UP', maker: 'MK', wonder: 'WO', wholesome: 'WH', cute: 'CU', wins: 'WI', curious: 'CR' };
const toTitleCase = (text) => text.toLowerCase().replace(/(^|\s)(\p{L})/gu, (match, space, letter) => space + letter.toUpperCase());

function metaLine(item, builtAt) {
  const age = relativeAge(item.publishedAt, builtAt);
  const tag = `<span class="tag tag-${escapeHtml(item.category)}">${escapeHtml(item.category)}</span>`;
  if (item.hn) {
    const thread = escapeHtml(item.hn.threadUrl);
    return `${tag} ${item.hn.points} points · <a href="${thread}" rel="noopener">${item.hn.comments} comments</a> · ${age}`;
  }
  return `${tag} ${escapeHtml(domainOf(item.url))} · ${age} · ${escapeHtml(item.source)}`;
}

function renderTile(item) {
  if (item.thumb) return `<img class="tile" loading="lazy" alt="" src="${escapeHtml(item.thumb)}">`;
  const monogram = MONOGRAMS[item.category] ?? item.category.slice(0, 2).toUpperCase();
  return `<span class="tile tile-fallback tile-${escapeHtml(item.category)}" aria-hidden="true">${escapeHtml(monogram)}</span>`;
}

function renderRow(item, builtAt) {
  const title = escapeHtml(item.title);
  return `<li class="row" data-id="${escapeHtml(item.id)}">
  <div class="row-body">
    <span class="meta">${metaLine(item, builtAt)}</span>
    <a class="title" href="${escapeHtml(item.url)}" title="${title}" rel="noopener">${title}</a>
  </div>
  <div class="actions">
    <button type="button" class="act" data-action="toggle-read" aria-label="Mark read" title="Mark read">✓</button>
    <button type="button" class="act" data-action="dismiss" aria-label="Dismiss" title="Dismiss">✕</button>
  </div>
  ${renderTile(item)}
</li>`;
}

function renderIntroBox(intro, greeting) {
  if (intro) return `<div class="clyde"><b>CLYDE SEZ:</b> ${escapeHtml(intro)}</div>`;
  return greeting ? `<div class="clyde">${escapeHtml(greeting)}</div>` : '';
}

function renderFooter(failures) {
  return failures.length ? `<footer>${escapeHtml(failures.join(', '))} wiped out this round.</footer>` : '<footer></footer>';
}

export function renderPage({ items, intro, failures, builtAt, title = 'GOOD VIBES', categories = CATEGORY_ORDER, greeting = null, layout = 'rows' }) {
  const builtLabel = builtAt.toLocaleString('en-CA', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(toTitleCase(title))}</title>
<style>
${pageAsset('styles.css')}
</style>
</head>
<body${layout === 'cards' ? ' class="layout-cards"' : ''}>
<header>
  <div class="header-inner">
    <h1 class="wordmark">${escapeHtml(title)}</h1>
    <span class="cats">${escapeHtml(categories.join(' / '))}</span>
    <span class="controls">
      <button type="button" id="restore-dismissed" class="restore" hidden></button>
      <label><input type="checkbox" id="hide-read"> hide read</label>
      <time datetime="${builtAt.toISOString()}">${escapeHtml(builtLabel)}</time>
    </span>
  </div>
</header>
<main>
  ${renderIntroBox(intro, greeting)}
  <ol class="rows">
${items.map((item) => renderRow(item, builtAt)).join('\n')}
  </ol>
</main>
${renderFooter(failures)}
<script>
${[pruneOld, markIn, toggleIn].map((helper) => helper.toString()).join('\n')}
${pageAsset('read-client.js')}
</script>
</body>
</html>
`;
}
