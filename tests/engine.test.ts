import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { saveConnection } from '../src/lib/connections';
import { db, type ModelRef } from '../src/lib/db';
import { deleteChat, editTurn, retry, send, stop, turnsOf } from '../src/lib/engine';
import { getLive, isLive } from '../src/lib/live';
// @ts-expect-error plain JavaScript helper
import { fakeProvider } from './fake-provider.mjs';

const { server, requests } = fakeProvider({ delay: 3 });
const model = (id: string): ModelRef => ({ connectionId: 'fake', presetId: 'custom', provider: 'Fake', modelId: id, name: id });
const answersOf = async (chatId: string) => (await db.answers.where('chatId').equals(chatId).toArray()).sort((a, b) => a.order - b.order);
const settled = (chatId: string) =>
  vi.waitFor(async () => {
    const list = await answersOf(chatId);
    expect(list.every((a) => a.status !== 'streaming' && !isLive(a.id))).toBe(true);
    return list;
  }, { timeout: 4000, interval: 10 });

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  saveConnection({ id: 'fake', presetId: 'custom', name: 'Fake', kind: 'compatible', baseURL: `http://127.0.0.1:${port}/v1`, apiKey: 'k', remember: true });
});
afterAll(() => server.close());
beforeEach(() => void (requests.length = 0));

it('asks several models at once and keeps one failure from hurting the others', async () => {
  const id = await send(null, 'hello', [model('echo-small'), model('thinker'), model('broken')]);
  const [a, b, c] = await settled(id);
  expect(a).toMatchObject({ status: 'done', tokens: 42 });
  expect(a.text).toContain('heard: hello');
  expect(b.reasoning).toBe('Let me think.');
  expect(c).toMatchObject({ status: 'error' });
  expect(c.error).toContain('rejected the key');
  expect(requests[0].authorization).toBe('Bearer k');
});

it('remembers the conversation when the model changes mid-chat', async () => {
  const id = await send(null, 'first', [model('echo-small')]);
  await settled(id);
  await send(id, 'second', [model('echo-large')]);
  await settled(id);
  const sent = requests.at(-1).body.messages;
  expect(sent.map((m: any) => m.role)).toEqual(['user', 'assistant', 'user']);
  expect(sent[1].content).toContain('echo-small');
});

it('stops an answer and keeps what was written', async () => {
  const id = await send(null, 'stop me', [model('slow')]); // takes about a second in full
  const [a] = await answersOf(id);
  await vi.waitFor(() => expect(getLive(a.id)?.text).toBeTruthy(), { interval: 1 });
  const seen = getLive(a.id)!.text;
  stop(a.id);
  const [stopped] = await settled(id);
  expect(stopped.status).toBe('stopped');
  expect(stopped.text.startsWith(seen)).toBe(true);
  expect(stopped.text).not.toContain('It received');
  expect(stopped.ms).toBeLessThan(600);
});

it('retries in place', async () => {
  const id = await send(null, 'again', [model('echo-small'), model('echo-large')]);
  const [first] = await settled(id);
  await retry(first);
  const list = await settled(id);
  expect(list).toHaveLength(2);
  expect(list[0].id).not.toBe(first.id);
  expect(list[0].model.modelId).toBe('echo-small');
});

it('editing a message removes what came after it', async () => {
  const id = await send(null, 'one', [model('echo-small')]);
  await settled(id);
  await send(id, 'two', [model('echo-small')]);
  await settled(id);
  await editTurn((await turnsOf(id))[0], 'changed', [model('echo-large')]);
  const list = await settled(id);
  expect((await turnsOf(id)).map((t) => t.prompt)).toEqual(['changed']);
  expect(list).toHaveLength(1);
  expect(list[0].text).toContain('heard: changed');
});

it('deleting a chat mid-answer leaves nothing behind', async () => {
  const id = await send(null, 'bye', [model('echo-small')]);
  await deleteChat(id);
  await new Promise((r) => setTimeout(r, 100));
  expect(await answersOf(id)).toEqual([]);
  expect(await turnsOf(id)).toEqual([]);
});
