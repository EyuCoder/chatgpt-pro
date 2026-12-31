import { createStore, readJSON } from './store';
import { presetById, type ProviderKind } from './presets';

/** A provider the user has set up, with their own key. */
export interface Connection {
  id: string;
  presetId: string;
  name: string;
  kind: ProviderKind;
  baseURL: string;
  apiKey: string;
  /** false keeps the key in sessionStorage, so it goes when the tab closes. */
  remember: boolean;
}

const KEY = 'omnichat.connections';

const load = (): Connection[] => {
  if (typeof localStorage === 'undefined') return [];
  return [
    ...readJSON<Connection[]>(localStorage, KEY, []),
    ...readJSON<Connection[]>(sessionStorage, KEY, []),
  ];
};

export const connections = createStore<Connection[]>(load());

function persist(list: Connection[]) {
  localStorage.setItem(KEY, JSON.stringify(list.filter((c) => c.remember)));
  sessionStorage.setItem(KEY, JSON.stringify(list.filter((c) => !c.remember)));
  connections.set(list);
}

export function saveConnection(connection: Connection) {
  // Re-read first so a key saved in another tab isn't overwritten.
  const others = load().filter((c) => c.id !== connection.id);
  persist([...others, connection]);
}

export const removeConnection = (id: string) => persist(load().filter((c) => c.id !== id));

export const reloadConnections = () => connections.set(load());

export const connectionById = (id: string) => connections.get().find((c) => c.id === id);

export function fromPreset(presetId: string, apiKey: string, remember: boolean): Connection {
  const p = presetById(presetId);
  if (!p) throw new Error(`Unknown provider: ${presetId}`);
  return { id: p.id, presetId: p.id, name: p.name, kind: p.kind, baseURL: p.baseURL, apiKey: apiKey.trim(), remember };
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** Returns a cleaned URL, or throws with a message the user can act on. */
export function normalizeBaseURL(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error('Enter a full address, such as http://localhost:11434/v1');
  }
  const local = LOCAL_HOSTS.includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error('Use https, so your key and messages are encrypted. Plain http only works for this computer.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Remove any login, ? or # part from the address.');
  }
  return url.toString().replace(/\/+$/, '');
}
