export const CATEGORY_ORDER = ['hn', 'uplift', 'maker', 'wonder', 'wholesome'];
export const MAX_ITEMS = 40;
export const PER_SOURCE_CAP = 5;
export const DEFAULT_MIX = {
  categories: CATEGORY_ORDER,
  windowHours: { default: 48, wonder: 168 },
  perSourceCap: PER_SOURCE_CAP,
  maxItems: MAX_ITEMS,
};

const HOUR_MS = 3600_000;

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

function withinWindow(item, now, windowHours) {
  const hours = windowHours[item.category] ?? windowHours.default;
  return now.getTime() - Date.parse(item.publishedAt) <= hours * HOUR_MS;
}

function dedupe(items) {
  const byId = new Map();
  for (const item of items) {
    const existing = byId.get(item.id);
    if (!existing || (!existing.hn && item.hn)) byId.set(item.id, item);
  }
  return [...byId.values()];
}

function capPerSource(items, cap) {
  return [...groupBy(items, (item) => item.source).values()].flatMap((sourceItems) =>
    sourceItems.sort(newestFirst).slice(0, cap),
  );
}

function interleave(items, categories) {
  const queues = groupBy(items, (item) => item.category);
  for (const queue of queues.values()) queue.sort(newestFirst);
  const order = [...categories, ...[...queues.keys()].filter((category) => !categories.includes(category))];

  const mixed = [];
  while (order.some((category) => queues.get(category)?.length)) {
    for (const category of order) {
      const next = queues.get(category)?.shift();
      if (next) mixed.push(next);
    }
  }
  return mixed;
}

export function mixItems(items, now, { categories, windowHours, perSourceCap, maxItems } = DEFAULT_MIX) {
  const fresh = items.filter((item) => withinWindow(item, now, windowHours));
  return interleave(capPerSource(dedupe(fresh), perSourceCap), categories).slice(0, maxItems);
}
