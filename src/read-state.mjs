// Pure helpers for read/dismissed marks ({ [storyId]: firstMarkedEpochMs }).
// Self-contained on purpose: render.mjs inlines each function's source into the page.

export function pruneOld(marks, now, maxAgeMs) {
  const kept = {};
  for (const [id, markedAt] of Object.entries(marks || {})) {
    if (typeof markedAt === 'number' && now - markedAt <= maxAgeMs) kept[id] = markedAt;
  }
  return kept;
}

export function markIn(marks, id, now) {
  if (marks[id]) return marks;
  const next = Object.assign({}, marks);
  next[id] = now;
  return next;
}

export function toggleIn(marks, id, now) {
  const next = Object.assign({}, marks);
  if (next[id]) delete next[id];
  else next[id] = now;
  return next;
}
