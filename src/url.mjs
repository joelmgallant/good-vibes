// Canonical form used as an item's id, so the same story from two feeds collapses.
// Returns null for anything that is not an http(s) URL — those are never rendered.
export function normalizeUrl(raw) {
  let parsed;
  try {
    parsed = new URL(String(raw ?? '').trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

  parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
  parsed.hash = '';
  for (const paramName of [...parsed.searchParams.keys()]) {
    if (paramName.toLowerCase().startsWith('utm_')) parsed.searchParams.delete(paramName);
  }

  const serialized = parsed.toString();
  return parsed.search ? serialized : serialized.replace(/\/+$/, '');
}
