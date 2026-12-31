import { createStore, readJSON } from './store';
import { connections, type Connection } from './connections';
import { HttpError } from './errors';

export interface ModelInfo {
  id: string;
  name: string;
  context?: number;
}

type Raw = Record<string, any>;

const NOT_CHAT = /embed|tts|whisper|dall-e|image|audio|realtime|moderation|transcribe|sora|babbage|davinci|instruct|imagen|veo|lyria|aqa|rerank/i;

/** Reads each provider's own list format and keeps only models that can chat. */
export function parseModels(connection: Pick<Connection, 'kind' | 'presetId'>, body: any): ModelInfo[] {
  const rows: Raw[] = Array.isArray(body) ? body : (body?.data ?? body?.models ?? []);
  let models: ModelInfo[];
  if (connection.kind === 'google') {
    models = rows
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => ({ id: String(m.name).replace(/^models\//, ''), name: m.displayName ?? m.name, context: m.inputTokenLimit }))
      .filter((m) => !NOT_CHAT.test(m.id));
  } else if (connection.kind === 'anthropic') {
    models = rows.map((m) => ({ id: m.id, name: m.display_name ?? m.id, context: m.max_input_tokens }));
  } else {
    models = rows
      .filter((m) => {
        if (m.architecture?.output_modalities) return m.architecture.output_modalities.includes('text');
        if (m.capabilities && 'completion_chat' in m.capabilities) return m.capabilities.completion_chat;
        if (connection.presetId === 'together' && m.type) return m.type === 'chat';
        // A custom server's names are its own, so don't guess from them.
        return connection.presetId === 'custom' || !NOT_CHAT.test(m.id);
      })
      .map((m) => ({ id: m.id, name: m.display_name ?? (connection.presetId === 'mistral' ? m.id : m.name) ?? m.id, context: m.context_length ?? m.context_window }));
  }
  const unique = new Map(models.filter((m) => m.id).map((m) => [m.id, m]));
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function authHeaders(c: Connection): Record<string, string> {
  if (!c.apiKey) return {};
  if (c.kind === 'google') return { 'x-goog-api-key': c.apiKey };
  if (c.kind === 'anthropic') {
    return {
      'x-api-key': c.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    };
  }
  return { authorization: `Bearer ${c.apiKey}` };
}

async function getJSON(c: Connection, path: string) {
  const res = await fetch(c.baseURL + path, { headers: authHeaders(c), signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const message = body?.error?.message ?? body?.message ?? res.statusText;
    // Google and xAI answer 400, not 401, for a bad key.
    const badKey = res.status === 400 && /api.?key/i.test(JSON.stringify(body));
    throw new HttpError(badKey ? 401 : res.status, String(message));
  }
  return res.json();
}

/** Fetches the live list. It also proves that the key works. */
export async function fetchModels(c: Connection): Promise<ModelInfo[]> {
  // OpenRouter's model list is public, so it says nothing about the key.
  if (c.presetId === 'openrouter') await getJSON(c, '/key');
  const query = c.kind === 'anthropic' ? '?limit=1000' : c.kind === 'google' ? '?pageSize=1000' : '';
  return parseModels(c, await getJSON(c, `/models${query}`));
}

interface CachedList {
  models: ModelInfo[];
  fetchedAt: number;
}
const KEY = 'omnichat.models';
const DAY = 86_400_000;

export const modelLists = createStore<Record<string, CachedList>>(
  typeof localStorage === 'undefined' ? {} : readJSON(localStorage, KEY, {}),
);

export function cacheModels(connectionId: string, models: ModelInfo[]) {
  const next = { ...modelLists.get(), [connectionId]: { models, fetchedAt: Date.now() } };
  modelLists.set(next);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Only a cache: the list still works until the page reloads.
  }
}

/** Refreshes lists older than a day. Failures keep the old list. */
export async function refreshStaleModels() {
  const stale = connections.get().filter((c) => Date.now() - (modelLists.get()[c.id]?.fetchedAt ?? 0) > DAY);
  await Promise.allSettled(stale.map(async (c) => cacheModels(c.id, await fetchModels(c))));
}
