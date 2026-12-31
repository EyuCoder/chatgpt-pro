import { Check } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { connections, type Connection } from '../lib/connections';
import { modelKey, type ModelRef } from '../lib/db';
import { modelLists } from '../lib/models';
import { colorOf } from '../lib/presets';
import { Dialog } from './Dialog';

export const MAX_MODELS = 4;
const SHOWN = 150;

const toRef = (c: Connection, id: string, name: string): ModelRef => ({
  connectionId: c.id, presetId: c.presetId, provider: c.name, modelId: id, name,
});

export function ModelPicker({ lineup, onChange, onClose, onAddKey }: {
  lineup: ModelRef[];
  onChange: (next: ModelRef[]) => void;
  onClose: () => void;
  onAddKey: () => void;
}) {
  const list = connections.use();
  const lists = modelLists.use();
  const [query, setQuery] = useState('');
  const search = useDeferredValue(query);
  const picked = new Set(lineup.map(modelKey));
  const full = lineup.length >= MAX_MODELS;

  const groups = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return list.map((c) => ({
      connection: c,
      models: (lists[c.id]?.models ?? []).filter((m) => {
        const text = `${m.name} ${m.id} ${c.name}`.toLowerCase();
        return words.every((w) => text.includes(w));
      }),
    }));
  }, [list, lists, search]);

  const toggle = (ref: ModelRef) =>
    onChange(picked.has(modelKey(ref)) ? lineup.filter((m) => modelKey(m) !== modelKey(ref)) : [...lineup, ref]);

  const typed = query.trim();

  return (
    <Dialog title="Choose models" onClose={onClose}>
      <div className="px-5 pb-3">
        <input className="field" type="search" autoFocus data-autofocus placeholder="Search models" aria-label="Search models" value={query} onChange={(e) => setQuery(e.target.value)} />
        <p className="mt-2 text-sm text-muted">
          Pick one to chat, or up to {MAX_MODELS} to compare their answers side by side. {lineup.length} picked.
        </p>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {groups.map(({ connection: c, models }) => (
          <section key={c.id} className="mb-4">
            <h3 className="flex items-center gap-2 px-2 py-1 font-semibold">
              <span className="h-4 w-1.5 rounded-full" style={{ background: colorOf(c.presetId) }} />
              {c.name}
              <span className="text-sm font-normal text-muted">{models.length}</span>
            </h3>
            {models.slice(0, SHOWN).map((m) => {
              const ref = toRef(c, m.id, m.name);
              const on = picked.has(modelKey(ref));
              return (
                <button key={m.id} aria-pressed={on} disabled={full && !on} onClick={() => toggle(ref)}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-hover disabled:opacity-40">
                  <span className={`grid size-5 shrink-0 place-items-center rounded border ${on ? 'border-action bg-action text-action-ink' : 'border-line'}`}>
                    {on && <Check size={14} strokeWidth={3} />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate">{m.name}</span>
                    {m.name !== m.id && <span className="block truncate text-xs text-muted">{m.id}</span>}
                  </span>
                  {m.context ? <span className="ml-auto shrink-0 text-xs text-muted">{formatContext(m.context)} context</span> : null}
                </button>
              );
            })}
            {models.length > SHOWN && <p className="px-2 py-1 text-sm text-muted">Showing {SHOWN} of {models.length}. Search to find the rest.</p>}
            {typed && !models.some((m) => m.id === typed) && (
              <button disabled={full} className="w-full rounded-lg px-2 py-1.5 text-left text-sm text-muted hover:bg-hover disabled:opacity-40"
                onClick={() => { toggle(toRef(c, typed, typed)); setQuery(''); }}>
                Use “{typed}” from {c.name}
              </button>
            )}
          </section>
        ))}
      </div>
      <footer className="flex items-center justify-between border-t border-line px-5 py-3">
        <button className="btn-quiet" onClick={onAddKey}>Add another provider</button>
        <button className="btn-main" onClick={onClose}>Done</button>
      </footer>
    </Dialog>
  );
}

const formatContext = (n: number) => (n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}K`);
