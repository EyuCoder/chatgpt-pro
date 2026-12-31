import { modelKey, type Answer, type ModelRef, type Turn } from './db';

export interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Builds the conversation as one model should see it. For each earlier turn:
 * the answer the user kept, else the model's own answer, else the first usable one.
 * That way a model added mid-chat still gets the full context.
 */
export function buildHistory(turns: Turn[], answers: Answer[], model: ModelRef, untilTurnId: string): HistoryMessage[] {
  const messages: HistoryMessage[] = [];
  for (const turn of turns) {
    if (turn.id === untilTurnId) {
      messages.push({ role: 'user', content: turn.prompt });
      break;
    }
    const usable = answers
      .filter((a) => a.turnId === turn.id && a.text.trim())
      .sort((a, b) => a.order - b.order);
    const answer =
      usable.find((a) => a.id === turn.keptAnswerId) ??
      usable.find((a) => modelKey(a.model) === modelKey(model)) ??
      usable[0];
    // A turn nobody answered is dropped, because some providers reject two user messages in a row.
    if (answer) messages.push({ role: 'user', content: turn.prompt }, { role: 'assistant', content: answer.text });
  }
  return messages;
}
