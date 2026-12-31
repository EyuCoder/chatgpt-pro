import { connectionById, type Connection } from './connections';
import { db, type RemoteIndex, type StoredFile } from './db';
import { HttpError } from './errors';
import { readFile } from './files';
import { authHeaders } from './models';

/**
 * Document search runs on the provider's side, so it needs a copy of the files there.
 * Copies are made the first time a model needs them, and deleted along with the chat,
 * the document or the key.
 */

const WAIT_MS = 1500;
const MAX_WAIT_MS = 180_000;

async function call(c: Connection, method: string, url: string, body?: BodyInit | object, signal?: AbortSignal) {
  const raw = body instanceof FormData || body instanceof Blob;
  const res = await fetch(url, {
    method,
    headers: { ...authHeaders(c), ...(body && !raw && { 'content-type': 'application/json' }), ...(body instanceof Blob && { 'content-type': body.type }) },
    body: raw ? body : body && JSON.stringify(body),
    signal,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new HttpError(res.status, json?.error?.message ?? res.statusText);
  return json;
}

const pause = (signal: AbortSignal) =>
  new Promise<void>((done, fail) => {
    const timer = setTimeout(done, WAIT_MS);
    signal.addEventListener('abort', () => (clearTimeout(timer), fail(signal.reason)), { once: true });
  });

async function until(check: () => Promise<boolean>, signal: AbortSignal) {
  const started = Date.now();
  while (!(await check())) {
    if (Date.now() - started > MAX_WAIT_MS) throw new Error('The provider is still reading your documents. Try again in a minute.');
    await pause(signal);
  }
}

interface Remote {
  create(c: Connection, signal: AbortSignal): Promise<string>;
  exists(c: Connection, storeId: string, signal: AbortSignal): Promise<boolean>;
  add(c: Connection, storeId: string, file: StoredFile, data: ArrayBuffer, signal: AbortSignal): Promise<string>;
  destroy(c: Connection, index: RemoteIndex): Promise<void>;
}

const ignoreMissing = (error: unknown) => {
  if (!(error instanceof HttpError && (error.statusCode === 404 || error.statusCode === 403))) throw error;
};

const openaiStore: Remote = {
  // Removes itself after a week unused, in case this browser never gets to.
  create: async (c, signal) =>
    (await call(c, 'POST', `${c.baseURL}/vector_stores`, { name: 'OmniChat documents', expires_after: { anchor: 'last_active_at', days: 7 } }, signal)).id,
  exists: async (c, id, signal) => {
    try {
      return (await call(c, 'GET', `${c.baseURL}/vector_stores/${id}`, undefined, signal)).status !== 'expired';
    } catch (error) {
      ignoreMissing(error);
      return false;
    }
  },
  add: async (c, storeId, file, data, signal) => {
    const form = new FormData();
    form.append('purpose', 'assistants');
    form.append('file', new Blob([data], { type: file.mediaType }), searchName(file));
    const { id } = await call(c, 'POST', `${c.baseURL}/files`, form, signal);
    try {
      await call(c, 'POST', `${c.baseURL}/vector_stores/${storeId}/files`, { file_id: id }, signal);
      await until(async () => {
        const { status, last_error } = await call(c, 'GET', `${c.baseURL}/vector_stores/${storeId}/files/${id}`, undefined, signal);
        if (status === 'failed' || status === 'cancelled') throw new Error(`OpenAI couldn't read ${file.name}. ${last_error?.message ?? ''}`.trim());
        return status === 'completed';
      }, signal);
    } catch (error) {
      // Stopped or failed: don't leave the user's file behind.
      await call(c, 'DELETE', `${c.baseURL}/files/${id}`).catch(() => {});
      throw error;
    }
    return id;
  },
  destroy: async (c, { storeId, files }) => {
    for (const id of Object.values(files)) await call(c, 'DELETE', `${c.baseURL}/files/${id}`).catch(ignoreMissing);
    if (storeId) await call(c, 'DELETE', `${c.baseURL}/vector_stores/${storeId}`).catch(ignoreMissing);
  },
};

const googleStore: Remote = {
  create: async (c, signal) => (await call(c, 'POST', `${c.baseURL}/fileSearchStores`, { displayName: 'OmniChat documents' }, signal)).name,
  exists: async (c, name, signal) => {
    try {
      await call(c, 'GET', `${c.baseURL}/${name}`, undefined, signal);
      return true;
    } catch (error) {
      ignoreMissing(error);
      return false;
    }
  },
  add: async (c, storeId, file, data, signal) => {
    // Google's resumable upload hides a header that browsers need, so send it all in one request.
    const mark = `omnichat-${crypto.randomUUID()}`;
    const meta = JSON.stringify({ file: { displayName: file.name } });
    const body = new Blob(
      [`--${mark}\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${meta}\r\n--${mark}\r\nContent-Type: ${file.mediaType}\r\n\r\n`, data, `\r\n--${mark}--`],
      { type: `multipart/related; boundary=${mark}` },
    );
    const upload = c.baseURL.replace('/v1beta', '/upload/v1beta');
    const { file: remote } = await call(c, 'POST', `${upload}/files?uploadType=multipart`, body, signal);
    let state = remote.state;
    await until(async () => {
      if (state === 'FAILED') throw new Error(`Google couldn't read ${file.name}.`);
      if (state !== 'PROCESSING') return true;
      state = (await call(c, 'GET', `${c.baseURL}/${remote.name}`, undefined, signal)).state;
      return false;
    }, signal);
    let job = await call(c, 'POST', `${c.baseURL}/${storeId}:importFile`, { fileName: remote.name }, signal);
    await until(async () => {
      if (job.error) throw new Error(`Google couldn't read ${file.name}. ${job.error.message ?? ''}`.trim());
      if (job.done) return true;
      job = await call(c, 'GET', `${c.baseURL}/${job.name}`, undefined, signal);
      return false;
    }, signal);
    // The store has its own copy now. Google removes this one within 48 hours even if this fails.
    await call(c, 'DELETE', `${c.baseURL}/${remote.name}`).catch(() => {});
    return remote.name;
  },
  destroy: async (c, { storeId }) => {
    if (storeId) await call(c, 'DELETE', `${c.baseURL}/${storeId}?force=true`).catch(ignoreMissing);
  },
};

const remoteFor = (c: Connection) => (c.kind === 'google' ? googleStore : openaiStore);

/** OpenAI goes by the file ending, and turns away ones it doesn't know, such as .csv. */
const OPENAI_ENDINGS = /\.(c|cpp|cs|css|docx?|go|html|java|js|json|md|pdf|php|pptx|py|rb|sh|tex|ts|txt)$/i;
export const searchName = (f: { name: string }) => (OPENAI_ENDINGS.test(f.name) ? f.name : `${f.name}.txt`);

const building = new Map<string, Promise<string>>();

/** Makes sure the provider has every document in this chat's library, and returns its store. */
export function ensureIndex(c: Connection, chatId: string, signal: AbortSignal): Promise<string> {
  const id = `${chatId}/${c.id}`;
  // Two models from one provider share a single upload.
  const previous = building.get(id) ?? Promise.resolve('');
  const job = previous.catch(() => '').then(() => build(id, c, chatId, signal));
  building.set(id, job);
  void job.catch(() => {}).then(() => building.get(id) === job && building.delete(id));
  return job;
}

async function build(id: string, c: Connection, chatId: string, signal: AbortSignal): Promise<string> {
  const remote = remoteFor(c);
  const files = (await db.files.where('chatId').equals(chatId).toArray()).filter((f) => f.role === 'library');
  let index = await db.indexes.get(id);
  if (index?.storeId && !(await remote.exists(c, index.storeId, signal))) index = undefined;
  if (!index?.storeId) {
    index = { id, chatId, connectionId: c.id, storeId: await remote.create(c, signal), files: {} };
    await db.indexes.put(index);
  }
  for (const f of files) {
    if (index.files[f.id]) continue;
    const data = await readFile(f.id);
    if (!data) continue;
    index.files[f.id] = await remote.add(c, index.storeId!, f, data, signal);
    if (!(await db.indexes.update(id, { files: index.files }))) {
      // The chat or document was deleted while uploading, so remove what was just sent.
      await remote.destroy(c, index);
      throw new Error('The documents changed while they were being read. Try again.');
    }
  }
  return index.storeId!;
}

/** Marks provider copies for deletion, then deletes them. Whatever fails is tried again next time. */
export async function dropIndexes(where: { chatId: string } | { connectionId: string }) {
  const found = await db.indexes.where(where).toArray();
  for (const index of found) {
    await db.transaction('rw', db.indexes, async () => {
      await db.indexes.delete(index.id);
      // A new id, so the chat can start a fresh store while this one is going away.
      await db.indexes.put({ ...index, id: `doomed/${index.storeId}`, doomed: 1 });
    });
  }
  await sweepIndexes();
}

export async function sweepIndexes() {
  for (const index of await db.indexes.where('doomed').equals(1).toArray()) {
    const c = connectionById(index.connectionId);
    if (!c) continue;
    try {
      await remoteFor(c).destroy(c, index);
      await db.indexes.delete(index.id);
    } catch (error) {
      console.warn('Could not delete documents from the provider yet', error);
    }
  }
}
