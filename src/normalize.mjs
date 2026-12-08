import { XMLParser } from 'fast-xml-parser';
import { normalizeUrl } from './url.mjs';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  htmlEntities: true,
});

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const asArray = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);

const textOf = (node) => {
  if (node == null) return '';
  if (typeof node === 'object') return String(node['#text'] ?? '');
  return String(node);
};

// Feeds often double-encode titles or wrap HTML in CDATA, so strip tags then decode.
function cleanTitle(raw) {
  const withoutTags = textOf(raw).replace(/<[^>]*>/g, '');
  const decoded = withoutTags.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const codePoint = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
  return decoded.replace(/\s+/g, ' ').trim();
}

function toIsoDate(raw, fallback) {
  const parsed = raw ? new Date(textOf(raw)) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : fallback.toISOString();
}

function atomLink(links) {
  const candidates = asArray(links);
  const alternate = candidates.find((link) => !link['@_rel'] || link['@_rel'] === 'alternate');
  return alternate?.['@_href'];
}

function resolveImageUrl(candidate, baseUrl) {
  if (!candidate) return null;
  try {
    const resolved = new URL(String(candidate).trim().replace(/&amp;/g, '&'), baseUrl || undefined);
    return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.toString() : null;
  } catch {
    return null;
  }
}

const isImageNode = (node) => node?.['@_medium'] === 'image' || String(node?.['@_type'] ?? '').startsWith('image/');

// Feeds like Hackaday list the author avatar first, so prefer the widest image.
function widestMediaContent(nodes) {
  const images = asArray(nodes).filter((node) => node?.['@_url'] && (isImageNode(node) || !node['@_medium']));
  images.sort((left, right) => Number(right['@_width'] ?? 0) - Number(left['@_width'] ?? 0));
  return images[0];
}

function declaredWidth(node) {
  const width = Number(node?.['@_width']);
  return Number.isFinite(width) && width > 0 ? width : null;
}

function firstInlineImage(...htmlFields) {
  for (const field of htmlFields) {
    const html = textOf(field).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
    const match = html.match(/<img\b[^>]*?\bsrc=["']([^"']+)["']/i);
    if (match) return match[1];
  }
  return null;
}

// Width is what the feed declares (null when it says nothing); a tiny declared width lets the build look for a bigger og:image.
function feedImageCandidate(entry) {
  const mediaGroup = entry['media:group'] ?? {};
  const node =
    widestMediaContent([...asArray(entry['media:content']), ...asArray(mediaGroup['media:content'])]) ??
    asArray(entry['media:thumbnail'] ?? mediaGroup['media:thumbnail']).find((thumb) => thumb?.['@_url']) ??
    asArray(entry.enclosure).find((enclosure) => isImageNode(enclosure) && enclosure['@_url']);
  if (node) return { url: node['@_url'], width: declaredWidth(node) };
  return { url: firstInlineImage(entry['content:encoded'], entry.description, entry.content, entry.summary), width: null };
}

function imageOf(entry, baseUrl) {
  const { url, width } = feedImageCandidate(entry);
  const imageUrl = resolveImageUrl(url, baseUrl);
  return { imageUrl, imageWidth: imageUrl ? width : null };
}

export const feedImage = (entry, baseUrl) => imageOf(entry, baseUrl).imageUrl;

// WordPress feeds can list posts that readers cannot open.
const isLockedPost = (title) => /^(protected|private):\s/i.test(title);

function buildItem({ title, url, publishedAt, imageUrl = null, imageWidth = null }, source) {
  const id = normalizeUrl(url);
  const cleanedTitle = cleanTitle(title);
  if (!id || !cleanedTitle || isLockedPost(cleanedTitle)) return null;
  return { id, title: cleanedTitle, url: String(url).trim(), source: source.name, category: source.category, publishedAt, hn: null, imageUrl, imageWidth };
}

export function parseFeed(xml, source, now) {
  let doc;
  try {
    doc = parser.parse(xml);
  } catch {
    return [];
  }

  const rssItems = asArray(doc?.rss?.channel?.item).map((entry) => ({
    title: entry.title,
    url: textOf(entry.link),
    publishedAt: toIsoDate(entry.pubDate ?? entry['dc:date'], now),
    ...imageOf(entry, textOf(entry.link)),
  }));
  const atomEntries = asArray(doc?.feed?.entry).map((entry) => ({
    title: entry.title,
    url: atomLink(entry.link),
    publishedAt: toIsoDate(entry.published ?? entry.updated, now),
    ...imageOf(entry, atomLink(entry.link)),
  }));

  return [...rssItems, ...atomEntries].map((raw) => buildItem(raw, source)).filter(Boolean);
}

export function hnItemToItem(record, source) {
  const threadUrl = `https://news.ycombinator.com/item?id=${record.id}`;
  const item = buildItem(
    {
      title: record.title,
      url: record.url || threadUrl,
      publishedAt: new Date(record.time * 1000).toISOString(),
    },
    source,
  );
  if (!item) return null;
  return { ...item, hn: { points: record.score ?? 0, comments: record.descendants ?? 0, threadUrl } };
}
