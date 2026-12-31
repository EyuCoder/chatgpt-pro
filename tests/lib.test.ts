import { beforeEach, describe, expect, it } from 'vitest';
import { connections, fromPreset, normalizeBaseURL, removeConnection, saveConnection } from '../src/lib/connections';
import type { Answer, ModelRef, Turn } from '../src/lib/db';
import { explainError, HttpError } from '../src/lib/errors';
import { buildHistory } from '../src/lib/history';
import { convertLegacy } from '../src/lib/legacy';
import { parseModels } from '../src/lib/models';

const ref = (id: string): ModelRef => ({ connectionId: 'c', presetId: 'custom', provider: 'C', modelId: id, name: id });
const turn = (id: string, extra: Partial<Turn> = {}): Turn => ({ id, chatId: 'x', createdAt: 1, prompt: `q-${id}`, ...extra });
const answer = (turnId: string, model: string, text: string, order = 0): Answer => ({
  id: `${turnId}-${model}`, chatId: 'x', turnId, order, model: ref(model), status: 'done', text, reasoning: '',
});

describe('buildHistory', () => {
  const turns = [turn('1'), turn('2')];
  it('gives each model its own earlier answer', () => {
    const answers = [answer('1', 'a', 'from a'), answer('1', 'b', 'from b', 1)];
    expect(buildHistory(turns, answers, ref('b'), '2').map((m) => m.content)).toEqual(['q-1', 'from b', 'q-2']);
  });
  it('gives a newly added model the first answer', () => {
    const answers = [answer('1', 'b', 'from b', 1), answer('1', 'a', 'from a')];
    expect(buildHistory(turns, answers, ref('new'), '2')[1].content).toBe('from a');
  });
  it('prefers the answer the user kept', () => {
    const answers = [answer('1', 'a', 'from a'), answer('1', 'b', 'from b', 1)];
    expect(buildHistory([turn('1', { keptAnswerId: '1-b' }), turn('2')], answers, ref('a'), '2')[1].content).toBe('from b');
  });
  it('drops unanswered turns and ignores later ones', () => {
    expect(buildHistory([...turns, turn('3')], [], ref('a'), '2')).toEqual([{ role: 'user', content: 'q-2' }]);
  });
});

describe('connections', () => {
  beforeEach(() => connections.get().forEach((c) => removeConnection(c.id)));
  it('keeps unremembered keys out of localStorage', () => {
    saveConnection(fromPreset('openai', ' secret ', false));
    expect(localStorage.getItem('omnichat.connections')).not.toContain('secret');
    expect(sessionStorage.getItem('omnichat.connections')).toContain('"secret"');
  });
  it('moves a key out of localStorage when remembering is turned off', () => {
    saveConnection(fromPreset('openai', 'secret', true));
    saveConnection(fromPreset('openai', 'secret', false));
    expect(localStorage.getItem('omnichat.connections')).not.toContain('secret');
    expect(connections.get()).toHaveLength(1);
  });
  it('only accepts https, or http on this computer', () => {
    expect(normalizeBaseURL('http://localhost:11434/v1/')).toBe('http://localhost:11434/v1');
    expect(normalizeBaseURL('https://api.example.com/v1')).toBe('https://api.example.com/v1');
    for (const bad of ['http://example.com', 'http://localhost.evil.com', 'javascript:alert(1)', 'nope', 'https://u:p@x.com'])
      expect(() => normalizeBaseURL(bad)).toThrow();
  });
});

describe('parseModels', () => {
  const ids = (kind: any, presetId: string, body: unknown) => parseModels({ kind, presetId }, body).map((m) => m.id);
  it('hides OpenAI models that cannot chat', () => {
    expect(ids('openai', 'openai', { data: [{ id: 'gpt-9' }, { id: 'text-embedding-3' }, { id: 'whisper-1' }, { id: 'gpt-image-2' }] })).toEqual(['gpt-9']);
  });
  it('reads the Google format', () => {
    expect(ids('google', 'google', { models: [
      { name: 'models/gemini-x', displayName: 'Gemini X', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/embed', supportedGenerationMethods: ['embedContent'] },
    ] })).toEqual(['gemini-x']);
  });
  it('uses the output types OpenRouter reports', () => {
    expect(ids('compatible', 'openrouter', { data: [
      { id: 'a/b-instruct', name: 'B', architecture: { output_modalities: ['text'] } },
      { id: 'a/img', name: 'I', architecture: { output_modalities: ['image'] } },
    ] })).toEqual(['a/b-instruct']);
  });
  it('reads a bare list and removes duplicates', () => {
    expect(ids('compatible', 'together', [{ id: 'x', type: 'chat' }, { id: 'x', type: 'chat' }, { id: 'y', type: 'image' }])).toEqual(['x']);
  });
  it('keeps every model on a custom server', () => {
    expect(ids('compatible', 'custom', { data: [{ id: 'llama-instruct' }] })).toEqual(['llama-instruct']);
  });
});

describe('explainError', () => {
  it('reads through the retry wrapper', () => {
    expect(explainError({ message: 'Failed after 3 attempts', lastError: { statusCode: 401 } }, 'Groq')).toContain('rejected the key');
  });
  it('explains HTTP and network failures', () => {
    expect(explainError(new HttpError(402, 'x'), 'P')).toContain('out of credit');
    expect(explainError(new TypeError('Failed to fetch'), 'P')).toContain('Couldn\'t reach P');
  });
});

it('converts a chat saved by version 2', () => {
  const { turns, answers } = convertLegacy([
    { text: 'hi', createdAt: 5 }, { text: 'hello', ai: true, selected: 'ChatGPT' },
    { text: 'a cat', createdAt: 5 }, { text: 'https://x/y.png', ai: true, selected: 'DALL·E' },
  ], 'c');
  expect(turns.map((t) => t.prompt)).toEqual(['hi', 'a cat']);
  expect(turns[1].createdAt).toBeGreaterThan(turns[0].createdAt);
  expect(answers[0].text).toBe('hello');
  expect(answers[1].text).toContain('expired');
});
