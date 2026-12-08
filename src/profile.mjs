import { readFileSync } from 'node:fs';

export const PROFILES_DIR = new URL('../profiles/', import.meta.url);
const INTROS = ['clyde', 'none'];
const LAYOUTS = ['rows', 'cards'];
const DEFAULTS = { layout: 'rows', thumbSize: 240 };
const isPositive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== '';

export function validateProfile(raw, label) {
  const fail = (field, reason) => {
    throw new Error(`${label}: ${field} ${reason}`);
  };
  if (!isNonEmptyString(raw.title)) fail('title', 'must be a non-empty string');
  if (!INTROS.includes(raw.intro)) fail('intro', `must be one of ${INTROS.join(', ')}`);
  if (raw.greeting != null && typeof raw.greeting !== 'string') fail('greeting', 'must be a string');
  if (!Array.isArray(raw.categories) || raw.categories.length === 0 || !raw.categories.every(isNonEmptyString)) {
    fail('categories', 'must be a non-empty array of strings');
  }
  if (!raw.windowHours || !isPositive(raw.windowHours.default)) fail('windowHours.default', 'must be a positive number');
  for (const [category, hours] of Object.entries(raw.windowHours)) {
    if (!isPositive(hours)) fail(`windowHours.${category}`, 'must be a positive number');
  }
  if (!isPositive(raw.perSourceCap)) fail('perSourceCap', 'must be a positive number');
  if (!isPositive(raw.maxItems)) fail('maxItems', 'must be a positive number');
  if (!Array.isArray(raw.blocklist) || !raw.blocklist.every(isNonEmptyString)) {
    fail('blocklist', 'must be an array of non-empty strings');
  }
  if (raw.layout != null && !LAYOUTS.includes(raw.layout)) fail('layout', `must be one of ${LAYOUTS.join(', ')}`);
  if (raw.thumbSize != null && !isPositive(raw.thumbSize)) fail('thumbSize', 'must be a positive number');
  if (!Array.isArray(raw.sources) || raw.sources.length === 0) fail('sources', 'must be a non-empty array');
  raw.sources.forEach((source, index) => {
    if (!raw.categories.includes(source.category)) {
      fail(`sources[${index}].category`, `"${source.category}" is not in categories`);
    }
  });
  return raw;
}

export function loadProfile(name, { dir = PROFILES_DIR } = {}) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`profile name "${name}" must be lowercase letters, digits or dashes`);
  const label = `profiles/${name}.json`;
  let text;
  try {
    text = readFileSync(new URL(`${name}.json`, dir), 'utf8');
  } catch {
    throw new Error(`${label}: not found`);
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`${label}: invalid JSON (${error.message})`);
  }
  return { name, ...DEFAULTS, ...validateProfile(raw, label) };
}
