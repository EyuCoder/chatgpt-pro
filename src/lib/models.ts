import { createStore, readJSON } from './store';
import { connections, type Connection } from './connections';
import { HttpError } from './errors';
import { RETIREMENTS } from './retirements';

export interface ModelInfo {
  id: string;
  name: string;
  context?: number;
  /** The provider has announced this model is going away. */
  deprecated?: boolean;
  /** YYYY-MM-DD, when it stops working. */
  retires?: string;
  replacement?: string;
  /** What the provider says it can do. Missing means it didn't say. */
  can?: { image?: boolean; pdf?: boolean; search?: boolean; page?: boolean; code?: boolean };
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
      .filter((m) => !NOT_CHAT.test(m.id) || makesImages(m.id));
  } else if (connection.kind === 'anthropic') {
    models = rows.map((m) => {
      const c = m.capabilities;
      return {
        id: m.id,
        name: m.display_name ?? m.id,
        context: m.max_input_tokens,
        can: c
          ? {
              image: c.image_input?.supported,
              pdf: c.pdf_input?.supported,
              search: c.server_tools?.web_search?.supported,
              page: c.server_tools?.web_fetch?.supported,
              code: c.server_tools?.code_execution?.supported,
            }
          : undefined,
      };
    });
  } else {
    models = rows
      .filter((m) => {
        // OpenRouter also lists batch-only versions, which can't answer a chat.
        if (Array.isArray(m.endpoints) && !m.endpoints.some((e) => String(e).endsWith('/chat/completions'))) return false;
        if (m.architecture?.output_modalities) return m.architecture.output_modalities.includes('text');
        if (m.capabilities && 'completion_chat' in m.capabilities) return m.capabilities.completion_chat;
        if (connection.presetId === 'together' && m.type) return m.type === 'chat';
        // A custom server's names are its own, so don't guess from them.
        return connection.presetId === 'custom' || !NOT_CHAT.test(m.id);
      })
      .map((m) => ({ id: m.id, name: m.display_name ?? (connection.presetId === 'mistral' ? m.id : m.name) ?? m.id, context: m.context_length ?? m.context_window, can: readInputs(m) }));
  }
  const notices = new Map(rows.map((m) => [String(m.id ?? m.name).replace(/^models\//, ''), readRetirement(connection.presetId, m)]));
  const unique = new Map(models.filter((m) => m.id).map((m) => [m.id, { ...m, ...notices.get(m.id) }]));
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** OpenRouter lists what each model accepts. */
function readInputs(m: Raw): ModelInfo['can'] {
  const inputs = m.architecture?.input_modalities;
  if (Array.isArray(inputs)) return { image: inputs.includes('image'), pdf: inputs.includes('file') };
  if (m.capabilities && 'vision' in m.capabilities) return { image: !!m.capabilities.vision };
  return undefined;
}

/** Gemini's image models chat too, and answer with pictures. */
export const makesImages = (id: string) => /^gemini.*(image|nano-banana)/.test(id);

export const modelInfo = (ref: { connectionId: string; modelId: string }) =>
  modelLists.get()[ref.connectionId]?.models.find((m) => m.id === ref.modelId);

/** Each provider reports shutdowns its own way; some only on a web page. */
function readRetirement(presetId: string, m: Raw): Pick<ModelInfo, 'deprecated' | 'retires' | 'replacement'> {
  const known = RETIREMENTS[presetId]?.[String(m.id ?? m.name).replace(/^models\//, '')];
  const date = m.shutdown_date ?? m.retires_at ?? m.deprecation ?? m.expiration_date ?? known?.retires;
  const deprecated = !!date || !!known || m.lifecycle === 'deprecated' || m.lifecycle === 'retired';
  if (!deprecated) return {};
  return {
    deprecated,
    retires: typeof date === 'string' ? date.slice(0, 10) : undefined,
    replacement: m.deprecation_replacement_model ?? known?.replacement,
  };
}

const today = () => new Date().toISOString().slice(0, 10);

/** True once the shutdown date has passed. Checked when shown, so a saved list doesn't go stale. */
export const isRetired = (m: ModelInfo, now = today()) => !!m.retires && m.retires < now;

export function retirementLabel(m: ModelInfo): string | null {
  if (!m.deprecated) return null;
  if (!m.retires) return 'Deprecated';
  const date = new Date(`${m.retires}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return isRetired(m) ? `Retired ${date}` : `Retires ${date}`;
}

/** "anthropic/claude-x" and "~anthropic/claude-latest" are both made by anthropic. */
export const makerOf = (id: string) => id.replace(/^~/, '').split('/')[0];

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
  const models = parseModels(c, await getJSON(c, `/models${query}`));
  return isOllama(c) ? addOllamaAbilities(c, models) : models;
}

export const isOllama = (c: { name: string; baseURL?: string }) => /ollama/i.test(c.name) || !!c.baseURL?.includes(':11434');

/** Ollama's own list says which models can see; its OpenAI-style one doesn't. */
async function addOllamaAbilities(c: Connection, models: ModelInfo[]) {
  try {
    const { models: tags } = await getJSON({ ...c, baseURL: new URL(c.baseURL).origin }, '/api/tags');
    const abilities = new Map<string, string[]>(tags.map((t: Raw) => [t.name, t.capabilities]));
    return models.map((m) => {
      const list = abilities.get(m.id);
      return Array.isArray(list) ? { ...m, can: { image: list.includes('vision') } } : m;
    });
  } catch {
    return models;
  }
}

interface CachedList {
  models: ModelInfo[];
  fetchedAt: number;
}
// The number changes when saved lists lack something new, so they are fetched again.
const KEY = 'omnichat.models.4';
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
