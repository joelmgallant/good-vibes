import { readFileSync } from 'node:fs';
import { pruneSeen } from './seen.mjs';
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

function metaLine(item, builtAt) {
  const age = relativeAge(item.publishedAt, builtAt);
  if (item.hn) {
    const thread = escapeHtml(item.hn.threadUrl);
    return `${item.hn.points} points · <a href="${thread}" rel="noopener">${item.hn.comments} comments</a> · ${age}`;
  }
  return `${escapeHtml(domainOf(item.url))} · ${age} · ${escapeHtml(item.source)}`;
}

function renderRow(item, builtAt) {
  return `<li class="row" data-id="${escapeHtml(item.id)}">
  <span class="tag tag-${escapeHtml(item.category)}">${escapeHtml(item.category)}</span>
  <a class="title" href="${escapeHtml(item.url)}" rel="noopener">${escapeHtml(item.title)}</a>
  <span class="meta">${metaLine(item, builtAt)}</span>
</li>`;
}

function renderFooter(failures) {
  return failures.length ? `<footer>${escapeHtml(failures.join(', '))} wiped out this round.</footer>` : '<footer></footer>';
}

export function renderPage({ items, intro, failures, builtAt }) {
  const builtLabel = builtAt.toLocaleString('en-CA', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Good Vibes</title>
<style>
${pageAsset('styles.css')}
</style>
</head>
<body>
<header>
  <div class="header-inner">
    <h1 class="wordmark">GOOD VIBES</h1>
    <span class="cats">${CATEGORY_ORDER.join(' / ')}</span>
    <span class="controls">
      <label><input type="checkbox" id="hide-seen"> hide seen</label>
      <time datetime="${builtAt.toISOString()}">${escapeHtml(builtLabel)}</time>
    </span>
  </div>
</header>
<main>
  <div class="clyde"><b>CLYDE SEZ:</b> ${escapeHtml(intro)}</div>
  <ol class="rows">
${items.map((item) => renderRow(item, builtAt)).join('\n')}
  </ol>
</main>
${renderFooter(failures)}
<script>
${pruneSeen.toString()}
${pageAsset('seen-client.js')}
</script>
</body>
</html>
`;
}
