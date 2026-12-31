import { streamText } from 'ai';
import { connectionById } from './connections';
import { db, newId, type Answer, type ModelRef, type Turn } from './db';
import { explainError } from './errors';
import { buildHistory } from './history';
import { instructions } from './instructions';
import { setLive } from './live';
import { languageModel } from './llm';

const running = new Map<string, AbortController>();

const PAINT_MS = 50;
const SAVE_MS = 1000;

export const turnsOf = (chatId: string) =>
  db.turns.where('[chatId+createdAt]').between([chatId, 0], [chatId, Infinity]).toArray();

const blankAnswer = (chatId: string, turnId: string, model: ModelRef, order: number): Answer => ({
  id: newId(), chatId, turnId, order, model, status: 'streaming', text: '', reasoning: '',
});

/** Saves the message, then asks every model in the lineup at once. Returns the chat id. */
export async function send(chatId: string | null, prompt: string, lineup: ModelRef[]): Promise<string> {
  const now = Date.now();
  const id = chatId ?? newId();
  let answers: Answer[] = [];
  await db.transaction('rw', db.chats, db.turns, db.answers, async () => {
    const last = chatId ? (await turnsOf(chatId)).at(-1) : undefined;
    const turn: Turn = { id: newId(), chatId: id, prompt, createdAt: Math.max(now, (last?.createdAt ?? 0) + 1) };
    answers = lineup.map((m, i) => blankAnswer(id, turn.id, m, i));
    if (chatId) await db.chats.update(chatId, { updatedAt: now, lineup });
    else await db.chats.add({ id, title: prompt.replace(/\s+/g, ' ').slice(0, 60), createdAt: now, updatedAt: now, lineup });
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
  await db.transaction('rw', db.chats, db.turns, db.answers, async () => {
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
  await db.transaction('rw', db.turns, db.answers, async () => {
    const turn = await db.turns.get(answer.turnId);
    if (turn?.keptAnswerId === answer.id) await db.turns.update(turn.id, { keptAnswerId: fresh.id });
    await db.answers.delete(answer.id);
    await db.answers.add(fresh);
  });
  void run(fresh);
}

export function stop(answerId: string) {
  running.get(answerId)?.abort();
}

export async function deleteChat(chatId: string) {
  const answers = await db.answers.where('chatId').equals(chatId).toArray();
  answers.forEach((a) => stop(a.id));
  await db.transaction('rw', db.chats, db.turns, db.answers, async () => {
    await db.answers.where('chatId').equals(chatId).delete();
    await db.turns.where('chatId').equals(chatId).delete();
    await db.chats.delete(chatId);
  });
}

async function run(answer: Answer) {
  const controller = new AbortController();
  running.set(answer.id, controller);
  const started = Date.now();
  let text = '';
  let reasoning = '';
  let tokens: number | undefined;
  let cutOff = false;
  let failure: unknown;
  let painted = 0;
  let saved = started;
  setLive(answer.id, { text, reasoning });

  // update() does nothing if the chat was deleted meanwhile, so nothing comes back to life.
  const save = (patch: Partial<Answer>) => db.answers.update(answer.id, { text, reasoning, ...patch });

  try {
    const connection = connectionById(answer.model.connectionId);
    if (!connection) throw new Error(`Add your ${answer.model.provider} key in Keys to use this model.`);
    const [turns, answers] = await Promise.all([
      turnsOf(answer.chatId),
      db.answers.where('chatId').equals(answer.chatId).toArray(),
    ]);
    const result = streamText({
      model: languageModel(connection, answer.model.modelId),
      instructions: instructions.get().trim() || undefined,
      messages: buildHistory(turns, answers, answer.model, answer.turnId),
      abortSignal: controller.signal,
      // Ask OpenAI not to keep these conversations on its side.
      providerOptions: { openai: { store: false } },
      onError: () => {},
    });
    for await (const part of result.stream) {
      if (part.type === 'text-delta') text += part.text;
      else if (part.type === 'reasoning-delta') reasoning += part.text;
      else if (part.type === 'finish') {
        tokens = part.totalUsage.outputTokens;
        cutOff = part.finishReason === 'length';
      }
      else if (part.type === 'error') failure = part.error;
      const now = Date.now();
      if (now - painted > PAINT_MS) {
        painted = now;
        setLive(answer.id, { text, reasoning });
      }
      if (now - saved > SAVE_MS) {
        saved = now;
        await save({});
      }
    }
  } catch (error) {
    failure = error;
  }

  const ms = Date.now() - started;
  try {
    if (controller.signal.aborted) await save({ status: 'stopped', ms });
    else if (failure) await save({ status: 'error', error: explainError(failure, answer.model.provider), ms });
    else if (!text.trim()) await save({ status: 'error', error: 'The model finished without writing anything. Try again or pick another model.', ms });
    else await save({ status: 'done', tokens, cutOff, ms });
  } finally {
    running.delete(answer.id);
    setLive(answer.id, null);
  }
}
