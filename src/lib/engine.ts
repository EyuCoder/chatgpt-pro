import { streamText, type ModelMessage } from 'ai';
import { connectionById, type Connection } from './connections';
import { db, newId, type Answer, type ModelRef, type Source, type ToolId, type ToolStep, type Turn } from './db';
import { explainError } from './errors';
import { deleteFiles, readFile, storeFiles, storeOutput, type NewFile } from './files';
import { buildHistory, toModelMessages } from './history';
import { instructions } from './instructions';
import { dropIndexes, ensureIndex } from './library';
import { setLive, type Progress } from './live';
import { languageModel } from './llm';
import { authHeaders, makesImages, modelInfo } from './models';
import { pdfText } from './pdf';
import { buildTools, describeInput, describeOutput, madeUnreachableFile, planTools, stepTool } from './tools';

const running = new Map<string, AbortController>();

const PAINT_MS = 50;
const SAVE_MS = 1000;

export const turnsOf = (chatId: string) =>
  db.turns.where('[chatId+createdAt]').between([chatId, 0], [chatId, Infinity]).toArray();

const blankAnswer = (chatId: string, turnId: string, model: ModelRef, order: number): Answer => ({
  id: newId(), chatId, turnId, order, model, status: 'streaming', text: '', reasoning: '',
});

export interface Extra {
  /** Sent with this message. */
  files?: NewFile[];
  /** For a new chat only. An existing one already has these saved. */
  tools?: ToolId[];
  library?: NewFile[];
}

const everything = [db.chats, db.turns, db.answers, db.files, db.blobs];

/** Saves the message, then asks every model in the lineup at once. Returns the chat id. */
export async function send(chatId: string | null, prompt: string, lineup: ModelRef[], extra: Extra = {}): Promise<string> {
  const now = Date.now();
  const id = chatId ?? newId();
  let answers: Answer[] = [];
  const { files = [], library = [], tools = [] } = extra;
  await db.transaction('rw', everything, async () => {
    const last = chatId ? (await turnsOf(chatId)).at(-1) : undefined;
    const turn: Turn = { id: newId(), chatId: id, prompt, createdAt: Math.max(now, (last?.createdAt ?? 0) + 1) };
    answers = lineup.map((m, i) => blankAnswer(id, turn.id, m, i));
    if (chatId) await db.chats.update(chatId, { updatedAt: now, lineup });
    else await db.chats.add({ id, title: (prompt || files[0]?.name || 'New chat').replace(/\s+/g, ' ').slice(0, 60), createdAt: now, updatedAt: now, lineup, tools });
    if (!chatId) await storeFiles(library, { chatId: id, role: 'library' });
    await storeFiles(files, { chatId: id, turnId: turn.id, role: 'input' });
    await db.turns.add(turn);
    await db.answers.bulkAdd(answers);
  });
  answers.forEach((a) => void run(a));
  return id;
}

/** Changes a message and asks again. Everything after it is removed. */
export async function editTurn(turn: Turn, prompt: string, lineup: ModelRef[]) {
  const turns = await turnsOf(turn.chatId);
  const from = turns.filter((t) => t.createdAt >= turn.createdAt).map((t) => t.id);
  const doomed = await db.answers.where('turnId').anyOf(from).toArray();
  doomed.forEach((a) => stop(a.id));
  const answers = lineup.map((m, i) => blankAnswer(turn.chatId, turn.id, m, i));
  await db.transaction('rw', everything, async () => {
    // The edited message keeps its own attachments.
    await deleteFilesOf(doomed.map((a) => a.id), from.filter((id) => id !== turn.id));
    await db.answers.bulkDelete(doomed.map((a) => a.id));
    await db.turns.bulkDelete(from.filter((id) => id !== turn.id));
    await db.turns.put({ id: turn.id, chatId: turn.chatId, createdAt: turn.createdAt, prompt });
    await db.answers.bulkAdd(answers);
    await db.chats.update(turn.chatId, { updatedAt: Date.now(), lineup });
  });
  answers.forEach((a) => void run(a));
}

export async function retry(answer: Answer) {
  stop(answer.id);
  const fresh = blankAnswer(answer.chatId, answer.turnId, answer.model, answer.order);
  await db.transaction('rw', everything, async () => {
    await deleteFilesOf([answer.id], []);
    const turn = await db.turns.get(answer.turnId);
    if (turn?.keptAnswerId === answer.id) await db.turns.update(turn.id, { keptAnswerId: fresh.id });
    await db.answers.delete(answer.id);
    await db.answers.add(fresh);
  });
  void run(fresh);
}

async function deleteFilesOf(answerIds: string[], turnIds: string[]) {
  const ids = await db.files.where('answerId').anyOf(answerIds).or('turnId').anyOf(turnIds).primaryKeys();
  await deleteFiles(ids);
}

export function stop(answerId: string) {
  running.get(answerId)?.abort();
}

export async function deleteChat(chatId: string) {
  const answers = await db.answers.where('chatId').equals(chatId).toArray();
  answers.forEach((a) => stop(a.id));
  await db.transaction('rw', everything, async () => {
    await deleteFiles(await db.files.where('chatId').equals(chatId).primaryKeys());
    await db.answers.where('chatId').equals(chatId).delete();
    await db.turns.where('chatId').equals(chatId).delete();
    await db.chats.delete(chatId);
  });
  // The chat is gone here already; copies on the provider's side follow in the background.
  void dropIndexes({ chatId });
}

/** Everything needed to ask one model, worked out from what is saved. */
async function prepare(answer: Answer, connection: Connection, signal: AbortSignal, waiting: (text?: string) => void) {
  const { chatId, model } = answer;
  const [chat, turns, answers, files] = await Promise.all([
    db.chats.get(chatId),
    turnsOf(chatId),
    db.answers.where('chatId').equals(chatId).toArray(),
    db.files.where('chatId').equals(chatId).toArray(),
  ]);

  const documents = files.some((f) => f.role === 'library');
  const wanted = (chat?.tools ?? []).filter((id) => id !== 'files' || documents);
  const { use, notes } = planTools(model, wanted);
  let storeId: string | undefined;
  if (use.includes('files')) {
    waiting('Reading your documents…');
    storeId = await ensureIndex(connection, chatId, signal);
    waiting(undefined);
  }

  const messages = await toModelMessages(
    buildHistory(turns, answers, model, answer.turnId, files),
    modelInfo(model)?.can,
    connection.kind !== 'compatible',
    { read: readFile, pdfText },
  );
  return { messages, notes, tools: buildTools(model, use, storeId) };
}

/** Long searches on Claude pause and have to be asked to carry on. */
const MAX_ROUNDS = 6;

async function run(answer: Answer) {
  const controller = new AbortController();
  running.set(answer.id, controller);
  const started = Date.now();
  const steps = new Map<string, ToolStep>();
  const sources: Source[] = [];
  const progress: Progress = { text: '', reasoning: '' };
  let files = 0;
  let tokens: number | undefined;
  let cutOff = false;
  let failure: unknown;
  let painted = 0;
  let saved = started;

  const snapshot = (): Progress => ({ ...progress, steps: [...steps.values()], sources: [...sources] });
  setLive(answer.id, snapshot());

  // update() does nothing if the chat was deleted meanwhile, so nothing comes back to life.
  const save = (patch: Partial<Answer>) => {
    const { waiting: _, ...rest } = snapshot();
    return db.answers.update(answer.id, { ...rest, ...patch });
  };

  const keepFile = async (file: Omit<NewFile, 'id'>) => {
    files++;
    await storeOutput(file, answer.chatId, answer.id);
  };

  /** Adds a source once, and returns its number for the reader. */
  const addSource = (source: Source) => {
    let at = sources.findIndex((s) => (source.url ? s.url === source.url : s.title === source.title));
    if (at < 0) at = sources.push(source) - 1;
    else if (source.cited) sources[at] = { ...sources[at], cited: true };
    return at + 1;
  };

  try {
    const connection = connectionById(answer.model.connectionId);
    if (!connection) throw new Error(`Add your ${answer.model.provider} key in Keys to use this model.`);
    const request = await prepare(answer, connection, controller.signal, (text) => {
      progress.waiting = text;
      setLive(answer.id, snapshot());
    });
    if (request.notes.length) progress.notes = request.notes;
    let messages: ModelMessage[] = request.messages;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      let paused = false;
      const result = streamText({
        model: languageModel(connection, answer.model.modelId),
        instructions: instructions.get().trim() || undefined,
        messages,
        tools: request.tools,
        abortSignal: controller.signal,
        providerOptions: {
          // Ask OpenAI not to keep these conversations on its side.
          openai: { store: false },
          ...(connection.kind === 'google' && makesImages(answer.model.modelId) && { google: { responseModalities: ['TEXT', 'IMAGE'] } }),
        },
        onError: () => {},
      });

      for await (const part of result.stream) {
        switch (part.type) {
          case 'text-delta':
            progress.text += part.text;
            break;
          case 'reasoning-delta':
            progress.reasoning += part.text;
            break;
          case 'text-end': {
            const cited = (part.citations ?? []).flatMap(({ source: s }) =>
              s.sourceType === 'url' ? [{ url: s.url, n: addSource({ title: s.title || s.url, url: s.url, cited: true }) }] : (addSource({ title: s.filename ?? s.title, cited: true }), []),
            );
            // OpenAI writes its own links into the text. Claude only reports them on the side.
            if (connection.kind === 'anthropic') {
              const unique = new Map(cited.map((c) => [c.n, c.url]));
              for (const [n, url] of unique) progress.text += ` [[${n}]](<${url.replace(/[<>]/g, encodeURIComponent)}>)`;
            }
            break;
          }
          case 'source': {
            if (part.sourceType === 'url') {
              addSource({ title: part.title || part.url, url: part.url });
              break;
            }
            const made = part.providerMetadata?.openai as { type?: string; containerId?: string; fileId?: string } | undefined;
            if (made?.type === 'container_file_citation') {
              await keepFile(await containerFile(connection, made.containerId!, made.fileId!, part.filename ?? part.title));
            } else addSource({ title: part.filename ?? part.title, cited: true });
            break;
          }
          case 'file':
            await keepFile({
              name: `image-${files + 1}.${part.file.mediaType.split('/')[1]?.replace('jpeg', 'jpg').replace(/\+.*/, '') ?? 'bin'}`,
              mediaType: part.file.mediaType,
              data: toBuffer(part.file.uint8Array),
            });
            break;
          case 'tool-call': {
            const tool = stepTool(part.toolName);
            if (tool) steps.set(part.toolCallId, { id: part.toolCallId, tool, input: describeInput(part.input), done: false });
            break;
          }
          case 'tool-result': {
            const tool = stepTool(part.toolName);
            if (!tool || part.preliminary) break;
            const output = part.output as any;
            const before = steps.get(part.toolCallId);
            const found = describeOutput(tool, output);
            steps.set(part.toolCallId, { id: part.toolCallId, tool, input: before?.input ?? found.input, output: found.output, done: true });
            if (tool === 'image' && typeof output?.result === 'string') {
              await keepFile({ name: `image-${files + 1}.webp`, mediaType: 'image/webp', data: fromBase64(output.result) });
            }
            if (madeUnreachableFile(output)) {
              progress.notes = [...new Set([...(progress.notes ?? []), "Claude made a file, but Anthropic doesn't let web pages download it. Ask for the contents in the answer instead"])];
            }
            break;
          }
          case 'tool-error': {
            const step = steps.get(part.toolCallId);
            if (step) steps.set(step.id, { ...step, output: explainError(part.error, answer.model.provider), done: true });
            break;
          }
          case 'finish-step': {
            const html = (part.providerMetadata?.google as any)?.groundingMetadata?.searchEntryPoint?.renderedContent;
            if (typeof html === 'string') progress.suggestions = html;
            break;
          }
          case 'finish':
            tokens = (tokens ?? 0) + (part.totalUsage.outputTokens ?? 0) || undefined;
            cutOff = part.finishReason === 'length';
            paused = part.rawFinishReason === 'pause_turn';
            break;
          case 'error':
            failure = part.error;
            break;
        }
        const now = Date.now();
        if (now - painted > PAINT_MS) {
          painted = now;
          setLive(answer.id, snapshot());
        }
        if (now - saved > SAVE_MS) {
          saved = now;
          await save({});
        }
      }
      if (!paused || failure || controller.signal.aborted) break;
      messages = [...messages, ...(await result.responseMessages)];
    }
  } catch (error) {
    failure = error;
  }

  for (const [id, step] of steps) steps.set(id, { ...step, done: true });
  const ms = Date.now() - started;
  try {
    if (controller.signal.aborted) await save({ status: 'stopped', ms });
    else if (failure) await save({ status: 'error', error: explainError(failure, answer.model.provider), ms });
    else if (!progress.text.trim() && !files) await save({ status: 'error', error: 'The model finished without writing anything. Try again or pick another model.', ms });
    else await save({ status: 'done', tokens, cutOff, ms });
  } finally {
    running.delete(answer.id);
    setLive(answer.id, null);
  }
}

/** Files made by OpenAI's code tool vanish after about 20 minutes, so they are copied here at once. */
async function containerFile(c: Connection, containerId: string, fileId: string, name: string): Promise<Omit<NewFile, 'id'>> {
  const res = await fetch(`${c.baseURL}/containers/${containerId}/files/${fileId}/content`, { headers: authHeaders(c) });
  if (!res.ok) throw new Error(`Couldn't download ${name}, which the model made. Try again.`);
  return { name, mediaType: typeOf(name), data: await res.arrayBuffer() };
}

const TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  pdf: 'application/pdf', csv: 'text/csv', txt: 'text/plain', md: 'text/markdown', json: 'application/json',
};
const typeOf = (name: string) => TYPES[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';

const toBuffer = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;
const fromBase64 = (text: string): ArrayBuffer => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;
