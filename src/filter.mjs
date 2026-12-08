const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A letter or digit on either side means the term sits inside another word ("diet", "skill").
function blocklistPattern(terms) {
  if (terms.length === 0) return null;
  const alternatives = terms.map((term) => escapeRegex(term.trim()).replace(/\s+/g, '\\s+'));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
}

export function filterItems(items, terms) {
  const pattern = blocklistPattern(terms);
  if (!pattern) return { kept: items, dropped: [] };
  const kept = [];
  const dropped = [];
  for (const item of items) (pattern.test(item.title) ? dropped : kept).push(item);
  return { kept, dropped };
}
