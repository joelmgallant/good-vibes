import { USER_AGENT } from './fetch-feeds.mjs';
import { mapLimit, readCapped } from './map-limit.mjs';

const MAX_HTML_BYTES = 256 * 1024;
const PREFERRED_KEYS = ['og:image', 'og:image:secure_url', 'og:image:url', 'twitter:image', 'twitter:image:src'];

function metaTags(html) {
  const tags = new Map();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    const content = tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1];
    if (key && content && !tags.has(key)) tags.set(key, content);
  }
  return tags;
}

export function extractOgImage(html, pageUrl) {
  const tags = metaTags(html);
  for (const key of PREFERRED_KEYS) {
    const content = tags.get(key);
    if (!content) continue;
    try {
      const resolved = new URL(content.trim().replace(/&amp;/g, '&'), pageUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') return resolved.toString();
    } catch {
      /* try the next key */
    }
  }
  return null;
}

async function fetchOgImage(url, { fetchImpl, timeoutMs }) {
  try {
    const response = await fetchImpl(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'follow',
    });
    const contentType = response.headers?.get?.('content-type') ?? '';
    if (!response.ok || !response.body || !contentType.includes('html')) {
      response.body?.cancel?.().catch(() => {});
      return null;
    }
    const html = (await readCapped(response.body, MAX_HTML_BYTES)).toString('utf8');
    return extractOgImage(html, response.url || url);
  } catch {
    return null;
  }
}

export async function addOgImages(items, { fetchImpl = fetch, concurrency = 8, timeoutMs = 10_000 } = {}) {
  let found = 0;
  const enriched = await mapLimit(items, concurrency, async (item) => {
    if (item.imageUrl) return item;
    const imageUrl = await fetchOgImage(item.url, { fetchImpl, timeoutMs });
    if (imageUrl) found += 1;
    return { ...item, imageUrl };
  });
  return { items: enriched, found };
}
