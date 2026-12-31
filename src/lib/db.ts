import Dexie, { type EntityTable } from 'dexie';

/** Points at one model on one of the user's connections. */
export interface ModelRef {
  connectionId: string;
  presetId: string;
  provider: string;
  modelId: string;
  name: string;
}

export interface Chat {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  /** The models that will answer the next message. */
  lineup: ModelRef[];
}

/** One user message. Its answers live in their own table. */
export interface Turn {
  id: string;
  chatId: string;
  createdAt: number;
  prompt: string;
  /** The answer every model should build on from here, if the user picked one. */
  keptAnswerId?: string;
}

export interface Answer {
  id: string;
  chatId: string;
  turnId: string;
  order: number;
  model: ModelRef;
  status: 'streaming' | 'done' | 'stopped' | 'error';
  text: string;
  reasoning: string;
  error?: string;
  tokens?: number;
  /** The model hit its length limit before finishing. */
  cutOff?: boolean;
  ms?: number;
}

export const db = new Dexie('omnichat') as Dexie & {
  chats: EntityTable<Chat, 'id'>;
  turns: EntityTable<Turn, 'id'>;
  answers: EntityTable<Answer, 'id'>;
};

db.version(1).stores({
  chats: 'id, updatedAt',
  turns: 'id, chatId, [chatId+createdAt]',
  answers: 'id, chatId, turnId',
});

export const newId = () => crypto.randomUUID();
export const modelKey = (m: Pick<ModelRef, 'connectionId' | 'modelId'>) => `${m.connectionId}/${m.modelId}`;
