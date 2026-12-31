import type { ModelMessage, UserModelMessage } from 'ai';
import { modelKey, type Answer, type ModelRef, type StoredFile, type Turn } from './db';
import { isImage, isPdf } from './files';
import type { ModelInfo } from './models';

export interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
  files?: StoredFile[];
}

/**
 * Builds the conversation as one model should see it. For each earlier turn:
 * the answer the user kept, else the model's own answer, else the first usable one.
 * That way a model added mid-chat still gets the full context.
 */
export function buildHistory(turns: Turn[], answers: Answer[], model: ModelRef, untilTurnId: string, files: StoredFile[] = []): HistoryMessage[] {
  const messages: HistoryMessage[] = [];
  /** Pictures a model made. Assistants can't send files, so they go with the next user message. */
  let made: StoredFile[] = [];
  const ask = (turn: Turn): HistoryMessage => {
    const attached = [...made, ...files.filter((f) => f.turnId === turn.id)];
    return { role: 'user', content: turn.prompt, ...(attached.length && { files: attached }) };
  };
  for (const turn of turns) {
    if (turn.id === untilTurnId) {
      messages.push(ask(turn));
      break;
    }
    const pictures = (a: Answer) => files.filter((f) => f.answerId === a.id && isImage(f));
    const usable = answers
      .filter((a) => a.turnId === turn.id && (a.text.trim() || pictures(a).length))
      .sort((a, b) => a.order - b.order);
    const answer =
      usable.find((a) => a.id === turn.keptAnswerId) ??
      usable.find((a) => modelKey(a.model) === modelKey(model)) ??
      usable[0];
    // A turn nobody answered is dropped, because some providers reject two user messages in a row.
    if (answer) {
      messages.push(ask(turn), { role: 'assistant', content: answer.text.trim() ? answer.text : 'Here is the image.' });
      made = pictures(answer);
    }
  }
  return messages;
}

interface Readers {
  read: (id: string) => Promise<ArrayBuffer | undefined>;
  pdfText: (data: ArrayBuffer) => Promise<string>;
}

/** Turns saved files into what this model accepts, and says so where it can't take one. */
export async function toModelMessages(history: HistoryMessage[], can: ModelInfo['can'], pdfByDefault: boolean, { read, pdfText }: Readers): Promise<ModelMessage[]> {
  return Promise.all(
    history.map(async (m): Promise<ModelMessage> => {
      if (m.role === 'assistant' || !m.files?.length) return { role: m.role, content: m.content };
      const parts: Exclude<UserModelMessage['content'], string> = [];
      const wrap = (name: string, body: string) => parts.push({ type: 'text', text: `<file name=${JSON.stringify(name)}>\n${body}\n</file>` });
      for (const f of m.files) {
        const data = await read(f.id);
        if (!data) wrap(f.name, '[This file is no longer available.]');
        else if (isImage(f)) {
          if (can?.image === false) wrap(f.name, "[A picture was attached, but you can't see pictures.]");
          else parts.push({ type: 'file', mediaType: f.mediaType, data: new Uint8Array(data) });
        } else if (isPdf(f)) {
          if (can?.pdf ?? pdfByDefault) parts.push({ type: 'file', mediaType: f.mediaType, data: new Uint8Array(data), filename: f.name });
          else wrap(f.name, (await pdfText(data)) || '[This PDF has no readable text. It may be a scan.]');
        } else wrap(f.name, new TextDecoder().decode(data));
      }
      if (m.content) parts.push({ type: 'text', text: m.content });
      return { role: 'user', content: parts };
    }),
  );
}
