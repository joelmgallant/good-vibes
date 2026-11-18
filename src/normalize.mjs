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

function buildItem({ title, url, publishedAt }, source) {
  const id = normalizeUrl(url);
  const cleanedTitle = cleanTitle(title);
  if (!id || !cleanedTitle) return null;
  return { id, title: cleanedTitle, url: String(url).trim(), source: source.name, category: source.category, publishedAt, hn: null };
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
  }));
  const atomEntries = asArray(doc?.feed?.entry).map((entry) => ({
    title: entry.title,
    url: atomLink(entry.link),
    publishedAt: toIsoDate(entry.published ?? entry.updated, now),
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
