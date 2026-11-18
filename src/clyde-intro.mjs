import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';

export const MODEL = 'claude-haiku-5-5';
const DEFAULT_KEY_PATH = join(homedir(), '.secrets', 'tokens', 'anthropic-api-key');
const HEADLINE_COUNT = 10;

export const CANNED_LINES = [
  "Swell's mellow today, dude. Here's what washed up.",
  'Grab a board, my guy. Fresh set rolling in below.',
  "Conditions unknown, vibes still immaculate. Here's the lineup.",
  "Clyde's out in the water. Help yourself to today's catch.",
];

const SYSTEM_PROMPT = `You are Clyde, a laid-back, sharp surfer who hosts a daily good-news reader.
Write a 2-3 sentence welcome that introduces today's stories.
Rules:
- Mention only stories from the list you are given. Never invent facts, numbers, or details beyond the headlines.
- Use at most two slang words. Warm, dry, quietly confident.
- Plain text only: no markdown, no lists, no emoji beyond one at most.`;

const randomCannedLine = () => CANNED_LINES[Math.floor(Math.random() * CANNED_LINES.length)];

// Returns null rather than throwing, so a missing key just means canned lines.
export function loadClient({ keyPath = DEFAULT_KEY_PATH } = {}) {
  let apiKey;
  try {
    apiKey = readFileSync(keyPath, 'utf8').trim();
  } catch {
    return null;
  }
  return apiKey ? new Anthropic({ apiKey }) : null;
}

function headlinePrompt(items) {
  const lines = items
    .slice(0, HEADLINE_COUNT)
    .map((item, index) => `${index + 1}. [${item.category}] ${item.title} (${item.source})`);
  return `Today's stories:\n${lines.join('\n')}`;
}

export async function writeIntro(items, { client }) {
  if (!client || items.length === 0) return randomCannedLine();
  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: 'low' },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: headlinePrompt(items) }],
    });
    if (response.stop_reason === 'refusal') return randomCannedLine();
    const text = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join(' ')
      .trim();
    return text || randomCannedLine();
  } catch (error) {
    const apiMessage = error?.error?.error?.message ?? error?.message ?? 'unknown error';
    console.warn(`clyde: intro call failed (${error?.status ?? error?.name}: ${apiMessage}), using a canned line`);
    return randomCannedLine();
  }
}
