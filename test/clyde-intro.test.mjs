import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeIntro, loadClient, CANNED_LINES, MODEL } from '../src/clyde-intro.mjs';

const items = Array.from({ length: 12 }, (_, index) => ({
  id: `https://e.com/${index}`,
  title: `Headline ${index}`,
  url: `https://e.com/${index}`,
  source: 'Src',
  category: 'uplift',
  publishedAt: '2026-11-18T10:00:00.000Z',
  hn: null,
}));

function fakeClient(respond) {
  const requests = [];
  return {
    requests,
    messages: {
      create: async (request) => {
        requests.push(request);
        return respond(request);
      },
    },
  };
}

test('returns trimmed text and sends the expected request', async () => {
  const client = fakeClient(() => ({
    stop_reason: 'end_turn',
    content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: ' Swell is up, dude. ' }],
  }));
  const intro = await writeIntro(items, { client });
  assert.equal(intro, 'Swell is up, dude.');

  const [request] = client.requests;
  assert.equal(MODEL, 'claude-haiku-5-5');
  assert.equal(request.model, MODEL);
  assert.equal(request.output_config.effort, 'low');
  assert.match(request.system, /Clyde/);
  const prompt = request.messages[0].content;
  assert.match(prompt, /Headline 0/);
  assert.match(prompt, /Headline 9/);
  assert.doesNotMatch(prompt, /Headline 10/);
});

for (const [label, client] of [
  ['rejected call', fakeClient(() => Promise.reject(new Error('529 overloaded')))],
  ['refusal', fakeClient(() => ({ stop_reason: 'refusal', content: [] }))],
  ['empty text', fakeClient(() => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: '   ' }] }))],
  ['no client', null],
]) {
  test(`falls back to a canned line on ${label}`, async () => {
    const intro = await writeIntro(items, { client });
    assert.ok(CANNED_LINES.includes(intro), `got: ${intro}`);
  });
}

test('loadClient returns null when the key file is missing', () => {
  assert.equal(loadClient({ keyPath: '/nonexistent/anthropic-api-key' }), null);
});
