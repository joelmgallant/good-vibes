import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterItems } from '../src/filter.mjs';
import { loadProfile } from '../src/profile.mjs';

const items = (...titles) => titles.map((title, index) => ({ id: `i${index}`, title }));
const droppedTitles = (titles, terms) => filterItems(items(...titles), terms).dropped.map((item) => item.title);

test('drops whole-word matches, case-insensitively', () => {
  assert.deepEqual(droppedTitles(['Beloved Otter DIED today', 'Otter naps'], ['died']), ['Beloved Otter DIED today']);
});

test('never matches inside other words', () => {
  assert.deepEqual(droppedTitles(['Diet of a koala', 'A skill for ducks', 'Warm burrows', 'Ripe figs'], ['die', 'kill', 'war', 'rip']), []);
});

test('matches phrases across any whitespace', () => {
  assert.deepEqual(droppedTitles(['Crossed the rainbow  bridge', 'A rainbow over a bridge'], ['rainbow bridge']), ['Crossed the rainbow  bridge']);
});

test('splits kept and dropped exactly, keeping order', () => {
  const { kept, dropped } = filterItems(items('a', 'sick goose', 'b'), ['sick']);
  assert.deepEqual(kept.map((item) => item.id), ['i0', 'i2']);
  assert.deepEqual(dropped.map((item) => item.id), ['i1']);
});

test('an empty blocklist keeps everything', () => {
  const all = items('x', 'y');
  assert.deepEqual(filterItems(all, []), { kept: all, dropped: [] });
});

test('critters blocklist keeps known-good headlines and drops known-bad ones', () => {
  const { blocklist } = loadProfile('critters');
  const good = [
    'This Blue Whale Population Grew 1,000% Since the End of Antarctic Whaling',
    'Oysters Are Making a Comeack After Extinction from Scottish Highlands Over 100 Years Ago',
    'Climbers Lug Endangered and Orphaned Seal Pup Up a Cliff to Safety',
    'Undergraduate student discovers new snake species in 60-year-old collection',
    'How killer whales share their food',
  ];
  const bad = [
    'Canine bladder cancer detected months before symptoms emerge',
    'Why do animals investigate their dead? Horse study suggests a surprising answer',
    'Dozens of bears were tortured and killed by a father and his sons',
    'RIP to the best boy',
  ];
  assert.deepEqual(droppedTitles(good, blocklist), []);
  assert.deepEqual(droppedTitles(bad, blocklist), bad);
});
