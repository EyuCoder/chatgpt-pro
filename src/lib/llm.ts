import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogle } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';
import type { Connection } from './connections';

/**
 * The SDK labels requests with a user-agent header. Browsers must ask permission for it,
 * and some providers (Cohere, for one) only permit authorization and content-type.
 */
export const browserFetch: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers);
  headers.delete('user-agent');
  return fetch(input, { ...init, headers });
};

/** One interface over every provider. Requests go straight from this browser to them. */
export function languageModel(c: Connection, modelId: string): LanguageModel {
  switch (c.kind) {
    case 'openai':
      return createOpenAI({ apiKey: c.apiKey, baseURL: c.baseURL, fetch: browserFetch })(modelId);
    case 'anthropic':
      return createAnthropic({
        apiKey: c.apiKey,
        baseURL: c.baseURL,
        fetch: browserFetch,
        headers: { 'anthropic-dangerous-direct-browser-access': 'true' },
      })(modelId);
    case 'google':
      return createGoogle({ apiKey: c.apiKey, baseURL: c.baseURL, fetch: browserFetch })(modelId);
    case 'compatible':
      return createOpenAICompatible({
        name: c.presetId,
        baseURL: c.baseURL,
        fetch: browserFetch,
        apiKey: c.apiKey || undefined,
        includeUsage: true,
      })(modelId);
  }
}
