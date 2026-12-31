import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fromPreset, saveConnection } from '../src/lib/connections';
import { db, type ModelRef, type StoredFile, type ToolId } from '../src/lib/db';
import { deleteChat, editTurn, send, turnsOf } from '../src/lib/engine';
import { isText, type NewFile } from '../src/lib/files';
import { toModelMessages } from '../src/lib/history';
import { dropIndexes, searchName } from '../src/lib/library';
import { isLive } from '../src/lib/live';
import { parseModels } from '../src/lib/models';
import { planTools } from '../src/lib/tools';

const model = (presetId: string, modelId: string): ModelRef => ({ connectionId: presetId, presetId, provider: presetId, modelId, name: modelId });
const buffer = (s: string): ArrayBuffer => new Uint8Array(new TextEncoder().encode(s)).buffer;
const text = (name: string, body: string): NewFile => ({ id: crypto.randomUUID(), name, mediaType: 'text/plain', data: buffer(body) });

interface Call { method: string; url: string; body: any }
let calls: Call[] = [];
type Reply = (call: Call) => Response | undefined;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const sse = (events: any[], named = false) =>
  new Response(events.map((e) => `${named ? `event: ${e.type}\n` : ''}data: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });

function serve(reply: Reply) {
  vi.stubGlobal('fetch', async (input: any, init: RequestInit = {}) => {
    const raw = init.body;
    const body = typeof raw === 'string' ? JSON.parse(raw) : raw instanceof Blob ? await raw.text() : raw;
    const call = { method: init.method ?? 'GET', url: String(input), body };
    calls.push(call);
    return reply(call) ?? json({ error: { message: `unexpected ${call.method} ${call.url}` } }, 500);
  });
}

async function ask(m: ModelRef, tools: ToolId[], extra: { library?: NewFile[]; files?: NewFile[] } = {}) {
  const id = await send(null, 'hello', [m], { tools, ...extra });
  return { id, answer: await finished(id) };
}
const finished = (chatId: string) =>
  vi.waitFor(async () => {
    const list = await db.answers.where('chatId').equals(chatId).toArray();
    expect(list.every((a) => a.status !== 'streaming' && !isLive(a.id))).toBe(true);
    return list[0];
  }, { timeout: 4000, interval: 10 });

beforeEach(() => {
  calls = [];
  for (const p of ['openai', 'anthropic', 'google', 'openrouter']) saveConnection(fromPreset(p, 'key', true));
});
afterEach(() => vi.unstubAllGlobals());

describe('OpenAI', () => {
  const events = [
    { type: 'response.created', response: { id: 'r', created_at: 1, model: 'gpt-6-sol' } },
    { type: 'response.output_item.added', output_index: 0, item: { type: 'web_search_call', id: 'ws', status: 'in_progress' } },
    { type: 'response.output_item.done', output_index: 0, item: { type: 'web_search_call', id: 'ws', status: 'completed', action: { type: 'search', query: 'addis weather', sources: [{ type: 'url', url: 'https://a.example' }] } } },
    { type: 'response.output_item.added', output_index: 1, item: { type: 'code_interpreter_call', id: 'ci', container_id: 'cntr', code: '', outputs: null, status: 'in_progress' } },
    { type: 'response.code_interpreter_call_code.done', output_index: 1, item_id: 'ci', code: 'print(42)' },
    { type: 'response.output_item.done', output_index: 1, item: { type: 'code_interpreter_call', id: 'ci', container_id: 'cntr', code: 'print(42)', outputs: [{ type: 'logs', logs: '42\n' }], status: 'completed' } },
    { type: 'response.output_item.added', output_index: 2, item: { type: 'image_generation_call', id: 'ig' } },
    { type: 'response.output_item.done', output_index: 2, item: { type: 'image_generation_call', id: 'ig', result: btoa('PICTURE') } },
    { type: 'response.output_item.added', output_index: 3, item: { type: 'message', id: 'm' } },
    { type: 'response.output_text.delta', item_id: 'm', delta: 'It is 42.' },
    { type: 'response.output_text.annotation.added', annotation: { type: 'url_citation', start_index: 0, end_index: 2, url: 'https://b.example', title: 'B' } },
    { type: 'response.output_text.annotation.added', annotation: { type: 'container_file_citation', container_id: 'cntr', file_id: 'cfile', filename: 'out.csv', start_index: 0, end_index: 2 } },
    { type: 'response.output_item.done', output_index: 3, item: { type: 'message', id: 'm' } },
    { type: 'response.completed', response: { usage: { input_tokens: 1, output_tokens: 9 } } },
  ];

  it('shows searches, code and sources, and keeps pictures and files', async () => {
    serve(({ url }) => (url.endsWith('/responses') ? sse(events) : url.endsWith('/containers/cntr/files/cfile/content') ? new Response('a,b') : undefined));
    const { id, answer } = await ask(model('openai', 'gpt-6-sol'), ['search', 'code', 'image', 'maps']);
    expect(answer.error).toBeUndefined();
    expect(answer).toMatchObject({ status: 'done', text: 'It is 42.', tokens: 9 });
    expect(answer.steps?.map((s) => [s.tool, s.input, s.output, s.done])).toEqual([
      ['search', 'addis weather', undefined, true], ['code', 'print(42)', '42\n', true], ['image', undefined, undefined, true],
    ]);
    expect(answer.sources).toEqual(expect.arrayContaining([{ title: 'https://a.example', url: 'https://a.example' }, expect.objectContaining({ url: 'https://b.example', cited: true })]));
    expect(answer.notes).toEqual(["Google Maps: openai doesn't offer this"]);
    const files = await db.files.where('chatId').equals(id).toArray();
    expect(files.map((f) => [f.name, f.mediaType, f.role]).sort()).toEqual([['image-1.webp', 'image/webp', 'output'], ['out.csv', 'text/csv', 'output']]);
    expect(calls[0].body.tools.map((t: any) => t.type).sort()).toEqual(['code_interpreter', 'image_generation', 'web_search']);
    expect(calls[0].body.store).toBe(false);

    // A follow-up sends the picture back, so it can be edited.
    await send(id, 'make it blue', [model('openai', 'gpt-6-sol')]);
    await finished(id);
    const input = calls.filter((c) => c.url.endsWith('/responses')).at(-1)!.body.input;
    expect(input.at(-1).content.some((p: any) => p.type === 'input_image' && p.image_url.includes(btoa('PICTURE')))).toBe(true);

    // Editing the first message removes what the old answers made.
    await editTurn((await turnsOf(id))[0], 'again', []);
    expect(await db.files.where('chatId').equals(id).count()).toBe(0);
  });

  it('copies documents for searching once, and deletes them with the chat', async () => {
    const done = [events[0], events[8], events[9], events[12], events[13]];
    serve(({ method, url }) => {
      if (url.endsWith('/responses')) return sse(done);
      if (method === 'DELETE') return json({ deleted: true });
      if (url.endsWith('/files') && !url.includes('vector_stores')) return json({ id: 'file-1' });
      if (url.endsWith('/vector_stores')) return json({ id: 'vs_1' });
      return json({ id: 'x', status: 'completed' });
    });
    const m = model('openai', 'gpt-6-sol');
    const { id, answer } = await ask(m, ['files'], { library: [text('data.csv', 'a,b')] });
    expect(answer.error).toBeUndefined();
    const asked = () => calls.filter((c) => c.url.endsWith('/responses'));
    expect(asked()[0].body.tools).toEqual([expect.objectContaining({ type: 'file_search', vector_store_ids: ['vs_1'] })]);
    await send(id, 'more', [m]);
    await finished(id);
    expect(asked()).toHaveLength(2);
    expect(calls.filter((c) => c.method === 'POST' && c.url === 'https://api.openai.com/v1/files')).toHaveLength(1);

    await deleteChat(id);
    await vi.waitFor(async () => expect(await db.indexes.count()).toBe(0));
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.url)).toEqual(['https://api.openai.com/v1/files/file-1', 'https://api.openai.com/v1/vector_stores/vs_1']);
    expect(await db.blobs.count()).toBe(0);
  });

  it('remembers a copy it could not delete, and tries again', async () => {
    await db.indexes.put({ id: 'c/openai', chatId: 'c', connectionId: 'openai', storeId: 'vs_2', files: {} });
    serve(() => json({ error: { message: 'down' } }, 500));
    vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
    await dropIndexes({ chatId: 'c' });
    expect(await db.indexes.where('doomed').equals(1).count()).toBe(1);
    serve(() => json({}));
    await dropIndexes({ chatId: 'c' });
    expect(await db.indexes.count()).toBe(0);
  });
});

describe('Anthropic', () => {
  const start = { type: 'message_start', message: { id: 'm', model: 'claude', role: 'assistant', usage: { input_tokens: 1 } } };
  const stop = (stop_reason: string) => [{ type: 'message_delta', delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 5 } }, { type: 'message_stop' }];

  it('carries on after a pause, and links citations in the text', async () => {
    let round = 0;
    serve(() =>
      round++ === 0
        ? sse([start,
            { type: 'content_block_start', index: 0, content_block: { type: 'server_tool_use', id: 's1', name: 'web_search', input: {} } },
            { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"query":"coffee"}' } },
            { type: 'content_block_stop', index: 0 },
            { type: 'content_block_start', index: 1, content_block: { type: 'web_search_tool_result', tool_use_id: 's1', content: [
              { type: 'web_search_result', url: 'https://x.example', title: 'X', encrypted_content: 'e' },
              { type: 'web_search_result', url: 'https://y.example', title: 'Y', encrypted_content: 'e' },
            ] } },
            { type: 'content_block_stop', index: 1 },
            ...stop('pause_turn')], true)
        : sse([start,
            { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
            { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Coffee is from Ethiopia' } },
            { type: 'content_block_delta', index: 0, delta: { type: 'citations_delta', citation: { type: 'web_search_result_location', url: 'https://y.example', title: 'Y', cited_text: 'c', encrypted_index: 'i' } } },
            { type: 'content_block_stop', index: 0 },
            ...stop('end_turn')], true),
    );
    const { answer } = await ask(model('anthropic', 'claude-opus-5-6'), ['search', 'page', 'code']);
    expect(answer.error).toBeUndefined();
    expect(calls).toHaveLength(2);
    expect(calls[1].body.messages.at(-1).role).toBe('assistant');
    expect(answer.steps).toEqual([expect.objectContaining({ tool: 'search', input: 'coffee', done: true })]);
    expect(answer.text).toBe('Coffee is from Ethiopia [[2]](<https://y.example>)');
    expect(answer.sources?.map((s) => [s.title, !!s.cited])).toEqual([['X', false], ['Y', true]]);
    expect(calls[0].body.tools.map((t: any) => t.type)).toEqual(['web_search_20250305', 'web_fetch_20250910', 'code_execution_20250825']);
  });
});

describe('Google', () => {
  const chunk = (parts: any[], extra = {}) => ({ candidates: [{ content: { role: 'model', parts }, index: 0, ...extra }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 3, totalTokenCount: 4 } });

  it('shows sources and the search suggestions Google requires', async () => {
    serve(() => sse([chunk([{ text: 'Sunny.' }]), chunk([{ text: '' }], { finishReason: 'STOP', groundingMetadata: {
      webSearchQueries: ['weather'], searchEntryPoint: { renderedContent: '<div>chips</div>' },
      groundingChunks: [{ web: { uri: 'https://g.example', title: 'G' } }],
    } })]));
    const { answer } = await ask(model('google', 'gemini-3.8-flash'), ['search', 'maps', 'code']);
    expect(answer).toMatchObject({ status: 'done', text: 'Sunny.', suggestions: '<div>chips</div>' });
    expect(answer.sources?.[0]).toMatchObject({ url: 'https://g.example', title: 'G' });
    expect(calls[0].body.tools).toEqual([{ googleSearch: {} }, { codeExecution: {} }, { googleMaps: {} }]);
  });

  it('asks image models for pictures and saves them', async () => {
    serve(() => sse([chunk([{ inlineData: { mimeType: 'image/png', data: btoa('PNG') } }], { finishReason: 'STOP' })]));
    const { id, answer } = await ask(model('google', 'gemini-nano-banana-3'), ['image']);
    expect(answer.status).toBe('done');
    expect(calls[0].body.generationConfig.responseModalities).toEqual(['TEXT', 'IMAGE']);
    expect((await db.files.where('chatId').equals(id).toArray()).map((f) => f.name)).toEqual(['image-1.png']);
  });

  it('uploads documents in a single request', async () => {
    let polls = 0;
    serve(({ method, url }) => {
      if (url.includes(':streamGenerateContent')) return sse([chunk([{ text: 'Found.' }], { finishReason: 'STOP' })]);
      if (url.includes('/upload/')) return json({ file: { name: 'files/f', state: 'ACTIVE' } });
      if (url.endsWith(':importFile')) return json({ name: 'fileSearchStores/s/operations/o' });
      if (url.includes('/operations/')) return json({ name: 'fileSearchStores/s/operations/o', done: ++polls > 0 });
      if (method === 'DELETE') return json({});
      return json({ name: 'fileSearchStores/s' });
    });
    const { answer } = await ask(model('google', 'gemini-3.8-flash'), ['files', 'search'], { library: [text('notes.txt', 'secret plan')] });
    expect(answer.error).toBeUndefined();
    const upload = calls.find((c) => c.url.includes('/upload/'))!;
    expect(upload.url).toBe('https://generativelanguage.googleapis.com/upload/v1beta/files?uploadType=multipart');
    expect(upload.body).toContain('"displayName":"notes.txt"');
    expect(upload.body).toContain('secret plan');
    expect(calls.find((c) => c.url.includes(':streamGenerateContent'))!.body.tools).toEqual([{ fileSearch: { fileSearchStoreNames: ['fileSearchStores/s'] } }]);
    expect(answer.notes?.[0]).toContain("can't use this together");
  });
});

describe('planTools', () => {
  const all: ToolId[] = ['search', 'page', 'code', 'files', 'image', 'maps'];
  it('never sends tools to other providers', () => {
    expect(planTools(model('openrouter', 'openai/gpt-6'), all).use).toEqual([]);
  });
  it('leaves out what a model is known not to support', () => {
    expect(planTools(model('anthropic', 'c'), ['search', 'code'], { id: 'c', name: 'c', can: { code: false } }).use).toEqual(['search']);
    expect(planTools(model('openai', 'gpt-5.4-nano'), ['image']).use).toEqual([]);
    expect(planTools(model('openai', 'gpt-6-sol'), ['image']).use).toEqual(['image']);
  });
  it('keeps to the combinations Gemini accepts', () => {
    expect(planTools(model('google', 'gemini-3.1-pro-preview'), ['search', 'maps']).use).toEqual(['search']);
    expect(planTools(model('google', 'gemini-3.1-pro-preview'), ['maps']).use).toEqual(['maps']);
    expect(planTools(model('google', 'gemini-3.8-flash'), ['search', 'maps']).use).toEqual(['search', 'maps']);
    expect(planTools(model('google', 'gemini-helium'), ['search', 'maps']).use).toEqual(['search', 'maps']);
  });
});

describe('files sent to a model', () => {
  const stored = (name: string, mediaType: string): StoredFile => ({ id: name, chatId: 'c', turnId: 't', role: 'input', name, mediaType, size: 1 });
  const files = [stored('p.png', 'image/png'), stored('d.pdf', 'application/pdf'), stored('n.md', 'text/plain')];
  const convert = async (can: any, pdf: boolean) => {
    const [m] = await toModelMessages([{ role: 'user', content: 'look', files }], can, pdf, { read: async () => buffer('BODY'), pdfText: async () => 'PDF WORDS' });
    return m.content as any[];
  };
  it('sends pictures and PDFs as they are when the model takes them', async () => {
    const parts = await convert({ image: true, pdf: true }, false);
    expect(parts.map((p) => p.mediaType ?? p.text)).toEqual(['image/png', 'application/pdf', '<file name="n.md">\nBODY\n</file>', 'look']);
  });
  it('sends the words of a PDF, and says a picture is missing, when it does not', async () => {
    const parts = await convert({ image: false }, false);
    expect(parts.every((p) => p.type === 'text')).toBe(true);
    expect(parts[0].text).toContain("can't see pictures");
    expect(parts[1].text).toContain('PDF WORDS');
  });
  it('tells text from other files', () => {
    expect(isText(buffer('héllo, ሰላም'))).toBe(true);
    expect(isText(new Uint8Array([80, 75, 3, 4, 0]).buffer)).toBe(false);
    expect(isText(new Uint8Array([0xff, 0xfe, 0x41]).buffer)).toBe(false);
  });
  it('gives OpenAI a file ending it knows', () => {
    expect([searchName({ name: 'a.csv' }), searchName({ name: 'b.PDF' })]).toEqual(['a.csv.txt', 'b.PDF']);
  });
  it('keeps attachments when a message is retried or edited', async () => {
    serve(() => json({ error: { message: 'no' } }, 400));
    const id = await send(null, 'see', [model('openai', 'gpt-6-sol')], { files: [text('n.txt', 'x')] });
    await finished(id);
    await editTurn((await turnsOf(id))[0], 'look', [model('openai', 'gpt-6-sol')]);
    await finished(id);
    expect(await db.files.where('chatId').equals(id).count()).toBe(1);
    expect(JSON.stringify(calls.at(-1)!.body.input)).toContain('n.txt');
  });
});

it('reads what each provider says a model can do', () => {
  const [claude] = parseModels({ kind: 'anthropic', presetId: 'anthropic' }, { data: [{ id: 'c', capabilities: { image_input: { supported: true }, pdf_input: { supported: false }, server_tools: { web_search: { supported: true }, code_execution: { supported: false } } } }] });
  expect(claude.can).toMatchObject({ image: true, pdf: false, search: true, code: false });
  const [router] = parseModels({ kind: 'compatible', presetId: 'openrouter' }, { data: [{ id: 'a/b', name: 'B', architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] } }] });
  expect(router.can).toEqual({ image: true, pdf: false });
});

