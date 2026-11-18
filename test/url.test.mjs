import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl } from '../src/url.mjs';

test('collapses www, utm, fragment, trailing slash, host case', () => {
  const variants = [
    'https://www.Example.com/a/b/?utm_source=x&utm_medium=y#top',
    'https://example.com/a/b',
    'https://EXAMPLE.com/a/b/',
  ];
  for (const variant of variants) assert.equal(normalizeUrl(variant), 'https://example.com/a/b');
});

test('keeps non-utm query params', () => {
  assert.equal(normalizeUrl('https://x.com/p?id=3&utm_campaign=z'), 'https://x.com/p?id=3');
});

test('root URL keeps a usable form', () => {
  assert.equal(normalizeUrl('https://www.example.com/'), 'https://example.com');
});

test('rejects non-http schemes and junk', () => {
  assert.equal(normalizeUrl('javascript:alert(1)'), null);
  assert.equal(normalizeUrl('data:text/html,hi'), null);
  assert.equal(normalizeUrl('not a url'), null);
  assert.equal(normalizeUrl(undefined), null);
});
