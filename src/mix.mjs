export const CATEGORY_ORDER = ['hn', 'uplift', 'maker', 'wonder', 'wholesome'];
export const MAX_ITEMS = 40;
export const PER_SOURCE_CAP = 5;

const HOUR_MS = 3600_000;
const WINDOW_MS = { default: 48 * HOUR_MS, wonder: 7 * 24 * HOUR_MS };

const newestFirst = (left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt);

function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

function withinWindow(item, now) {
  const windowMs = WINDOW_MS[item.category] ?? WINDOW_MS.default;
  return now.getTime() - Date.parse(item.publishedAt) <= windowMs;
}

function dedupe(items) {
  const byId = new Map();
  for (const item of items) {
    const existing = byId.get(item.id);
    if (!existing || (!existing.hn && item.hn)) byId.set(item.id, item);
  }
  return [...byId.values()];
}

function capPerSource(items) {
  return [...groupBy(items, (item) => item.source).values()].flatMap((sourceItems) =>
    sourceItems.sort(newestFirst).slice(0, PER_SOURCE_CAP),
  );
}

function interleave(items) {
  const queues = groupBy(items, (item) => item.category);
  for (const queue of queues.values()) queue.sort(newestFirst);
  const order = [...CATEGORY_ORDER, ...[...queues.keys()].filter((category) => !CATEGORY_ORDER.includes(category))];

  const mixed = [];
  while (order.some((category) => queues.get(category)?.length)) {
    for (const category of order) {
      const next = queues.get(category)?.shift();
      if (next) mixed.push(next);
    }
  }
  return mixed;
}

export function mixItems(items, now) {
  const fresh = items.filter((item) => withinWindow(item, now));
  return interleave(capPerSource(dedupe(fresh))).slice(0, MAX_ITEMS);
}
