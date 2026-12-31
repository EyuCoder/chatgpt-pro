import { expect, it } from 'vitest';
import { isRetired, makerOf, parseModels, retirementLabel } from '../src/lib/models';

const read = (kind: any, presetId: string, data: unknown[]) => parseModels({ kind, presetId }, { data })[0];

it('reads the shutdown date each provider reports', () => {
  expect(read('openai', 'openai', [{ id: 'gpt-x', shutdown_date: '2027-01-14' }]).retires).toBe('2027-01-14');
  expect(read('openai', 'openai', [{ id: 'gpt-x', shutdown_date: null }]).deprecated).toBeUndefined();
  expect(read('anthropic', 'anthropic', [{ id: 'claude-x', lifecycle: 'deprecated', retires_at: '2027-01-22T00:00:00Z' }]).retires).toBe('2027-01-22');
  expect(read('compatible', 'openrouter', [{ id: 'a/b', name: 'B', expiration_date: '2027-01-28' }]).retires).toBe('2027-01-28');
  expect(read('compatible', 'mistral', [{ id: 'm', deprecation: '2027-02-01T12:00:00Z', deprecation_replacement_model: 'n' }])).toMatchObject({ retires: '2027-02-01', replacement: 'n' });
});

it('uses our table where the provider reports nothing', () => {
  const [m] = parseModels({ kind: 'google', presetId: 'google' }, { models: [{ name: 'models/gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', supportedGenerationMethods: ['generateContent'] }] });
  expect(m).toMatchObject({ retires: '2026-12-01', replacement: 'gemini-3.8-flash' });
  // The same name on someone's own server is not the provider's model.
  expect(read('compatible', 'custom', [{ id: 'deepseek-chat' }]).deprecated).toBeUndefined();
});

it('counts a model as retired only after its last day', () => {
  const m = { id: 'x', name: 'x', deprecated: true, retires: '2027-01-10' };
  expect(isRetired(m, '2027-01-10')).toBe(false);
  expect(isRetired(m, '2027-01-11')).toBe(true);
  expect(isRetired({ id: 'x', name: 'x', deprecated: true })).toBe(false);
  expect(retirementLabel({ id: 'x', name: 'x', deprecated: true })).toBe('Deprecated');
  expect(retirementLabel({ id: 'x', name: 'x' })).toBeNull();
});

it('groups OpenRouter aliases with their maker', () => {
  expect(makerOf('~anthropic/claude-latest')).toBe('anthropic');
});

it('leaves out OpenRouter models that only run in batches', () => {
  const models = parseModels({ kind: 'compatible', presetId: 'openrouter' }, { data: [
    { id: 'a/b', name: 'B', endpoints: ['/api/v1/chat/completions'] },
    { id: 'a/b:batch', name: 'B (batch)', endpoints: ['/api/v1/batches'] },
  ] });
  expect(models.map((m) => m.id)).toEqual(['a/b']);
});
