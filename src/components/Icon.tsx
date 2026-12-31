import { Server } from 'lucide-react';
import { connectionById } from '../lib/connections';
import type { ModelRef } from '../lib/db';
import { makerOf } from '../lib/models';

// Bundled at build time from src/icons, so the markup is ours and nothing is fetched.
const files = import.meta.glob<string>('../icons/*.svg', { query: '?raw', import: 'default', eager: true });
const ICONS = Object.fromEntries(
  Object.entries(files).map(([path, svg]) => [path.split('/').pop()!.replace('.svg', ''), svg.replace(/<title>.*?<\/title>/, '')]),
);

/** OpenRouter's maker names that differ from our icon names. */
const ALIASES: Record<string, string> = {
  'x-ai': 'xai', mistralai: 'mistral', 'meta-llama': 'meta', moonshotai: 'moonshot', 'z-ai': 'zai',
};

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const svg = ICONS[ALIASES[name] ?? name];
  if (!svg) return <Server size={size} className="shrink-0 text-muted" aria-hidden />;
  return <span aria-hidden className="grid shrink-0 place-items-center" style={{ fontSize: size, width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Recognises common local servers by their usual port or the name the user gave. */
export function connectionIcon(c?: { presetId: string; name: string; baseURL?: string }): string {
  if (!c) return 'custom';
  if (c.presetId !== 'custom') return c.presetId;
  if (/ollama/i.test(c.name) || c.baseURL?.includes(':11434')) return 'ollama';
  if (/lm ?studio/i.test(c.name) || c.baseURL?.includes(':1234/')) return 'lmstudio';
  return 'custom';
}

/** A model reached through OpenRouter shows its maker, which says more than the route. */
export function modelIcon(m: ModelRef): string {
  if (m.presetId === 'openrouter') {
    const maker = makerOf(m.modelId);
    return ICONS[ALIASES[maker] ?? maker] ? maker : 'openrouter';
  }
  return connectionIcon(connectionById(m.connectionId) ?? { presetId: m.presetId, name: m.provider });
}
