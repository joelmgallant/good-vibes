// Self-contained on purpose: render.mjs inlines this function's source into the page,
// so it must not reference anything outside its own body.
export function pruneSeen(seenMap, now, maxAgeMs) {
  const pruned = {};
  for (const [id, firstSeen] of Object.entries(seenMap || {})) {
    if (typeof firstSeen === 'number' && now - firstSeen <= maxAgeMs) pruned[id] = firstSeen;
  }
  return pruned;
}
