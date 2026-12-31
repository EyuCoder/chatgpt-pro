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
  /** Built-in tools switched on for this chat. */
  tools?: ToolId[];
}

export type ToolId = 'search' | 'page' | 'code' | 'files' | 'image' | 'maps';

/** Something a tool did while answering. */
export interface ToolStep {
  id: string;
  tool: ToolId;
  /** The search, page address or code. */
  input?: string;
  output?: string;
  done: boolean;
}

export interface Source {
  title: string;
  url?: string;
  /** The answer refers to it, rather than only having looked at it. */
  cited?: boolean;
}

/** Details of a file. Its contents are in `blobs`, so lists stay light. */
export interface StoredFile {
  id: string;
  chatId: string;
  /** The turn it was sent with, the answer that made it, or neither for the chat's document library. */
  turnId?: string;
  answerId?: string;
  role: 'input' | 'output' | 'library';
  name: string;
  mediaType: string;
  size: number;
}

/** A search store on a provider's side, holding copies of the chat's library. */
export interface RemoteIndex {
  id: string;
  chatId: string;
  connectionId: string;
  storeId?: string;
  /** Our file id to the provider's. */
  files: Record<string, string>;
  /** Waiting to be deleted from the provider. */
  doomed?: 1;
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
  steps?: ToolStep[];
  sources?: Source[];
  /** Google requires its search suggestions to be shown with a searched answer. */
  suggestions?: string;
  /** Tools that were on but this model couldn't use, and why. */
  notes?: string[];
  ms?: number;
}

export const db = new Dexie('omnichat') as Dexie & {
  chats: EntityTable<Chat, 'id'>;
  turns: EntityTable<Turn, 'id'>;
  answers: EntityTable<Answer, 'id'>;
  files: EntityTable<StoredFile, 'id'>;
  blobs: EntityTable<{ id: string; data: ArrayBuffer }, 'id'>;
  indexes: EntityTable<RemoteIndex, 'id'>;
};

db.version(1).stores({
  chats: 'id, updatedAt',
  turns: 'id, chatId, [chatId+createdAt]',
  answers: 'id, chatId, turnId',
});

db.version(2).stores({
  files: 'id, chatId, turnId, answerId',
  blobs: 'id',
  indexes: 'id, chatId, connectionId, doomed',
});

export const newId = () => crypto.randomUUID();
export const modelKey = (m: Pick<ModelRef, 'connectionId' | 'modelId'>) => `${m.connectionId}/${m.modelId}`;
