import { parseFeed, hnItemToItem } from './normalize.mjs';

export const USER_AGENT = 'good-vibes-reader/0.1';
export const HN_ITEM_URL = (id) => `https://hacker-news.firebaseio.com/v0/item/${id}.json`;
const HN_TOP_LIMIT = 60;
const HN_MIN_POINTS = 100;

async function getResponse(url, { fetchImpl, timeoutMs }) {
  const response = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

async function fetchHnTop(source, options) {
  const ids = await (await getResponse(source.url, options)).json();
  const records = await Promise.allSettled(
    ids.slice(0, HN_TOP_LIMIT).map(async (id) => (await getResponse(HN_ITEM_URL(id), options)).json()),
  );
  return records
    .filter((outcome) => outcome.status === 'fulfilled' && outcome.value)
    .map((outcome) => outcome.value)
    .filter((record) => record.type === 'story' && (record.score ?? 0) >= HN_MIN_POINTS)
    .map((record) => hnItemToItem(record, source))
    .filter(Boolean);
}

async function fetchFeed(source, options) {
  const xml = await (await getResponse(source.url, options)).text();
  const items = parseFeed(xml, source, options.now);
  if (items.length === 0) throw new Error('no items in feed');
  return items;
}

async function fetchSource(source, options) {
  return source.type === 'hn-top' ? fetchHnTop(source, options) : fetchFeed(source, options);
}

export async function fetchAll(sources, { fetchImpl = fetch, now = new Date(), timeoutMs = 10_000 } = {}) {
  const options = { fetchImpl, now, timeoutMs };
  const outcomes = await Promise.allSettled(sources.map((source) => fetchSource(source, options)));

  const items = [];
  const report = outcomes.map((outcome, index) => {
    const { name } = sources[index];
    if (outcome.status === 'rejected') {
      const reason = outcome.reason?.name === 'TimeoutError' ? 'timed out' : String(outcome.reason?.message ?? outcome.reason);
      return { name, ok: false, reason };
    }
    items.push(...outcome.value);
    return { name, ok: true, count: outcome.value.length };
  });
  return { items, report };
}
