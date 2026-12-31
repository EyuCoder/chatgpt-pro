// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { connections, fromPreset, removeConnection, saveConnection } from '../src/lib/connections';
import { db } from '../src/lib/db';
import { cacheModels } from '../src/lib/models';

declare global {
  var __UI_SDK_STRICT__: boolean | undefined;
}
globalThis.__UI_SDK_STRICT__ = true;

let approve = false;
const agent = createAgent({ allow: (step) => !step.confirm || approve });
let App: typeof import('../src/App').App;

beforeAll(async () => {
  HTMLElement.prototype.showPopover = () => {};
  HTMLElement.prototype.hidePopover = () => {};
  Element.prototype.getAnimations = () => [];
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.checkVisibility = () => true;
  Element.prototype.getClientRects = () => [] as unknown as DOMRectList;
  document.elementFromPoint = () => null;
  document.elementsFromPoint = () => [];
  URL.createObjectURL = () => 'blob:test';
  URL.revokeObjectURL = () => {};
  window.matchMedia ??= () => ({ matches: false }) as MediaQueryList;
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  document.head.append(Object.assign(document.createElement('style'), { textContent: '[popover] { display: block !important }' }));
  ({ App } = await import('../src/App'));
});

const model = { connectionId: 'openai', presetId: 'openai', provider: 'OpenAI', modelId: 'gpt-6-sol', name: 'GPT-6 Sol' };

beforeEach(async () => {
  approve = false;
  location.hash = '';
  await Promise.all([db.chats, db.turns, db.answers].map((t) => t.clear()));
  saveConnection(fromPreset('openai', 'k', true));
  cacheModels('openai', [
    { id: 'gpt-6-sol', name: 'GPT-6 Sol' },
    { id: 'gpt-old', name: 'GPT Old', deprecated: true, retires: '2020-01-01' },
    { id: 'gpt-leaving', name: 'GPT Leaving', deprecated: true, retires: '2999-01-01' },
  ]);
});
afterEach(() => {
  cleanup();
  connections.get().forEach((c) => removeConnection(c.id));
  vi.unstubAllGlobals();
});

const seen = () => agent.snapshot().filter((e) => !e.offPage && e.component !== 'more' && e.component !== 'closed');
const labels = () => seen().map((e) => e.label);
const drive = (steps: Parameters<typeof agent.act>[0]['steps']) => act(() => agent.act({ steps }));
const chat = async () => {
  await db.chats.add({ id: 'c1', title: 'Coffee', createdAt: 1, updatedAt: 1, lineup: [model] });
  await db.turns.add({ id: 't1', chatId: 'c1', createdAt: 1, prompt: 'Where is coffee from?' });
  await db.answers.add({ id: 'a1', chatId: 'c1', turnId: 't1', order: 0, model, status: 'done', text: 'Ethiopia.', reasoning: '' });
};

test('an agent can find every control by name', async () => {
  await chat();
  location.hash = 'c1';
  render(<App />);
  await screen.findByText('Ethiopia.');
  for (const entry of seen()) expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
  for (const label of ['New chat', 'Open Coffee', 'Delete Coffee', 'Keys and settings', 'Message', 'Send', 'Ask GPT-6 Sol again', 'Copy the answer from GPT-6 Sol', 'Edit message']) {
    expect(labels()).toContain(label);
  }
});

test('an agent can choose a model, switch on a tool and send a message', async () => {
  const fetch = vi.fn(async () => new Response('{"error":{"message":"no"}}', { status: 401 }));
  vi.stubGlobal('fetch', fetch);
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Choose models' }));
  await screen.findByRole('button', { name: /GPT-6 Sol/ });
  expect(screen.queryByRole('button', { name: /GPT Old/ })).toBeNull();
  expect(screen.getByRole('button', { name: /GPT Leaving.*Retires/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /GPT-6 Sol/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));

  fireEvent.click(screen.getByRole('button', { name: 'Tools' }));
  const search = await screen.findByRole('switch', { name: 'Web search' });
  fireEvent.click(search);
  await waitFor(() => expect(search.getAttribute('aria-checked') ?? String((search as HTMLInputElement).checked)).toBe('true'));

  const result = await drive([{ ref: 'Message', action: 'setValue', args: ['Hello'] }]);
  expect(result.ok, result.error?.message).toBe(true);
  fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  const body = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
  expect(body.tools).toEqual([expect.objectContaining({ type: 'web_search' })]);
  await screen.findByText(/rejected the key/);
});

test('deleting a chat asks first, and an agent needs approval', async () => {
  await chat();
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Coffee' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(await db.chats.count()).toBe(1);

  fireEvent.click(screen.getByRole('button', { name: 'Delete Coffee' }));
  await screen.findByRole('alertdialog');
  const remove = [{ ref: 'Delete this chat?', action: 'press', args: ['Delete forever'] }];
  expect((await drive(remove)).ok).toBe(false);
  expect(await db.chats.count()).toBe(1);
  if (!screen.queryByRole('alertdialog')) fireEvent.click(screen.getByRole('button', { name: 'Delete Coffee' }));
  await screen.findByRole('alertdialog');
  approve = true;
  const result = await drive(remove);
  expect(result.ok, result.error?.message).toBe(true);
  await waitFor(async () => expect(await db.chats.count()).toBe(0));
});

test('a key is never shown to an agent, and is not a password field', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Keys and settings' }));
  fireEvent.click(await screen.findByRole('button', { name: /^Anthropic/ }));
  const field = (await screen.findByLabelText('Anthropic key')) as HTMLInputElement;
  const result = await drive([{ ref: 'Anthropic key', action: 'setValue', args: ['sk-very-secret'] }]);
  expect(result.ok, result.error?.message).toBe(true);
  expect(field.value).toBe('sk-very-secret');
  expect(field.type).toBe('text');
  expect(JSON.stringify(agent.snapshot())).not.toContain('sk-very-secret');
});
