import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProfile, validateProfile } from '../src/profile.mjs';

const valid = () => ({
  title: 'CRITTERS',
  intro: 'none',
  categories: ['cute', 'wins'],
  windowHours: { default: 48, wins: 336 },
  perSourceCap: 8,
  maxItems: 40,
  blocklist: ['died'],
  sources: [{ name: 'A', url: 'https://a.test/feed', category: 'cute', type: 'rss' }],
});

test('a valid profile passes through unchanged', () => {
  const raw = valid();
  assert.equal(validateProfile(raw, 'x.json'), raw);
});

const rejects = [
  ['title', (profile) => { profile.title = ''; }],
  ['intro', (profile) => { profile.intro = 'robot'; }],
  ['greeting', (profile) => { profile.greeting = 7; }],
  ['categories', (profile) => { profile.categories = []; }],
  ['windowHours.default', (profile) => { profile.windowHours = { wins: 5 }; }],
  ['windowHours.wins', (profile) => { profile.windowHours.wins = -1; }],
  ['perSourceCap', (profile) => { profile.perSourceCap = 0; }],
  ['maxItems', (profile) => { profile.maxItems = 'lots'; }],
  ['blocklist', (profile) => { profile.blocklist = ['ok', '']; }],
  ['sources', (profile) => { profile.sources = []; }],
  ['sources[0].category', (profile) => { profile.sources[0].category = 'hn'; }],
  ['layout', (profile) => { profile.layout = 'masonry'; }],
  ['thumbSize', (profile) => { profile.thumbSize = 0; }],
];
for (const [field, breakIt] of rejects) {
  test(`rejects a bad ${field}, naming the file and field`, () => {
    const profile = valid();
    breakIt(profile);
    assert.throws(() => validateProfile(profile, 'x.json'), (error) => error.message.startsWith(`x.json: ${field} `));
  });
}

test('both shipped profiles load and validate', () => {
  const joel = loadProfile('joel');
  assert.equal(joel.name, 'joel');
  assert.equal(joel.intro, 'clyde');
  assert.equal(joel.sources.length, 12);
  const critters = loadProfile('critters');
  assert.equal(critters.intro, 'none');
  assert.deepEqual(critters.categories, ['cute', 'wins', 'curious']);
  assert.equal(critters.layout, 'cards');
  assert.equal(critters.thumbSize, 640);
});

test('layout and thumbSize default to rows and 240', () => {
  const joel = loadProfile('joel');
  assert.equal(joel.layout, 'rows');
  assert.equal(joel.thumbSize, 240);
});

test('rejects unsafe or unknown profile names', () => {
  assert.throws(() => loadProfile('../etc'), /lowercase letters, digits or dashes/);
  assert.throws(() => loadProfile('nope'), /profiles\/nope\.json: not found/);
});
