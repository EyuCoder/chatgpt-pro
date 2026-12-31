import { cacheModels, fetchModels } from './models';
import { connectionById, fromPreset, saveConnection } from './connections';
import { db, newId, type Answer, type Turn } from './db';

interface OldMessage {
  text?: string;
  ai?: boolean;
  createdAt?: number;
  selected?: string;
}

/** Brings over the key and the single chat saved by ChatGPT-Pro 2.x. */
export async function migrateLegacy() {
  const key = localStorage.getItem('api-key');
  if (key) {
    if (!connectionById('openai')) {
      const connection = fromPreset('openai', key, true);
      saveConnection(connection);
      fetchModels(connection).then((m) => cacheModels('openai', m), () => {});
    }
    localStorage.removeItem('api-key');
  }

  const raw = localStorage.getItem('messages');
  if (!raw) return;
  let old: OldMessage[];
  try {
    old = JSON.parse(raw);
  } catch {
    return;
  }
  if (!Array.isArray(old)) return;
  const { turns, answers } = convertLegacy(old, 'legacy-chat');
  await db.transaction('rw', db.chats, db.turns, db.answers, async () => {
    if (!turns.length || (await db.chats.get('legacy-chat'))) return;
    const last = turns[turns.length - 1].createdAt;
    await db.chats.add({ id: 'legacy-chat', title: turns[0].prompt.slice(0, 60), createdAt: turns[0].createdAt, updatedAt: last, lineup: [] });
    await db.turns.bulkAdd(turns);
    await db.answers.bulkAdd(answers);
  });
  // Removed only after the copy is safely stored.
  localStorage.removeItem('messages');
}

export function convertLegacy(old: OldMessage[], chatId: string) {
  const turns: Turn[] = [];
  const answers: Answer[] = [];
  for (const m of old) {
    if (!m?.text) continue;
    if (!m.ai) {
      const previous = turns[turns.length - 1]?.createdAt ?? 0;
      turns.push({ id: newId(), chatId, createdAt: Math.max(m.createdAt ?? Date.now(), previous + 1), prompt: m.text });
      continue;
    }
    const turn = turns[turns.length - 1];
    if (!turn) continue;
    const image = m.selected === 'DALL·E';
    answers.push({
      id: newId(),
      chatId,
      turnId: turn.id,
      order: answers.filter((a) => a.turnId === turn.id).length,
      model: { connectionId: 'openai', presetId: 'openai', provider: 'OpenAI', modelId: 'legacy', name: image ? 'DALL·E' : 'ChatGPT' },
      status: 'done',
      text: image ? `[Generated image](${m.text}) (this link has probably expired)` : m.text,
      reasoning: '',
    });
  }
  return { turns, answers };
}
