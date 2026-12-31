import { afterEach, expect, it, vi } from 'vitest';
import { generateText } from 'ai';
import { fromPreset } from '../src/lib/connections';
import { languageModel } from '../src/lib/llm';

afterEach(() => vi.unstubAllGlobals());

// Browsers block a request if it carries a header the provider didn't allow, so the list must stay short.
it.each([
  ['openai', ['authorization', 'content-type']],
  ['google', ['content-type', 'x-goog-api-key']],
  ['cohere', ['authorization', 'content-type']],
  ['anthropic', ['anthropic-dangerous-direct-browser-access', 'anthropic-version', 'content-type', 'x-api-key']],
])('%s requests only carry headers browsers may send', async (preset, expected) => {
  let sent: string[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    sent = [...new Headers(init.headers).keys()].sort();
    return new Response('{}', { status: 401 });
  });
  await generateText({ model: languageModel(fromPreset(preset, 'k', false), 'some-model'), prompt: 'hi', maxRetries: 0 }).catch(() => {});
  expect(sent).toEqual(expected);
});
