import { Check, ChevronRight } from 'lucide-react';
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { connections, type Connection } from '../lib/connections';
import { modelKey, type ModelRef } from '../lib/db';
import { isRetired, makerOf, modelLists, retirementLabel, type ModelInfo } from '../lib/models';
import { Dialog } from './Dialog';
import { connectionIcon, Icon } from './Icon';

export const MAX_MODELS = 4;
/** Longest list drawn at once, to keep typing in the search smooth. */
const SHOWN = 150;

const toRef = (c: Connection, id: string, name: string): ModelRef => ({
  connectionId: c.id, presetId: c.presetId, provider: c.name, modelId: id, name,
});

interface Maker {
  id: string;
  name: string;
  models: ModelInfo[];
}

/** OpenRouter carries hundreds of models, so they are grouped again by who made them. */
function byMaker(models: ModelInfo[]): Maker[] {
  const makers = new Map<string, Maker>();
  for (const m of models) {
    const id = makerOf(m.id);
    const [prefix, rest] = m.name.split(/:\s+(.*)/s);
    const maker = makers.get(id) ?? { id, name: id, models: [] };
    if (rest) maker.name = prefix;
    maker.models.push(rest ? { ...m, name: rest } : m);
    makers.set(id, maker);
  }
  return [...makers.values()].sort((a, b) => a.name.localeCompare(b.name));
}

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
  const searching = !!search.trim();
  /** Sections the user opened or closed by hand. Starts over when a search starts or ends. */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const picked = new Set(lineup.map(modelKey));
  const full = lineup.length >= MAX_MODELS;
  const typed = query.trim();

  const groups = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return list.map((c) => {
      const all = lists[c.id]?.models ?? [];
      const usable = all.filter((m) => !isRetired(m));
      return {
        connection: c,
        retired: all.length - usable.length,
        models: usable.filter((m) => {
          const text = `${m.name} ${m.id} ${c.name}`.toLowerCase();
          return words.every((w) => text.includes(w));
        }),
      };
    });
  }, [list, lists, search]);

  const toggle = (ref: ModelRef) =>
    onChange(picked.has(modelKey(ref)) ? lineup.filter((m) => modelKey(m) !== modelKey(ref)) : [...lineup, ref]);

  const isOpen = (key: string, byDefault: boolean) => toggled[key] ?? (searching || byDefault);
  const flip = (key: string, byDefault: boolean) => setToggled({ ...toggled, [key]: !isOpen(key, byDefault) });

  const rows = (c: Connection, models: ModelInfo[]) => (
    <>
      {models.slice(0, SHOWN).map((m) => {
        const ref = toRef(c, m.id, m.name);
        const on = picked.has(modelKey(ref));
        const label = retirementLabel(m);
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
            <span className="ml-auto flex shrink-0 flex-col items-end gap-0.5 text-xs text-muted">
              {label && <span title={m.replacement && `Suggested instead: ${m.replacement}`} className="rounded bg-warn px-1.5 py-0.5 font-medium text-warn-ink">{label}</span>}
              {m.context ? <span>{formatContext(m.context)} context</span> : null}
            </span>
          </button>
        );
      })}
      {models.length > SHOWN && <p className="px-2 py-1 text-sm text-muted">Showing {SHOWN} of {models.length}. Search to find the rest.</p>}
    </>
  );

  const pickedIn = (c: Connection, maker?: string) =>
    lineup.filter((m) => m.connectionId === c.id && (!maker || makerOf(m.modelId) === maker)).length;

  const visible = groups.filter((g) => !searching || g.models.length);

  return (
    <Dialog title="Choose models" onClose={onClose}>
      <div className="px-5 pb-3">
        <input className="field" type="search" autoFocus data-autofocus placeholder="Search all models" aria-label="Search models" value={query}
          onChange={(e) => { if (!e.target.value.trim() !== !typed) setToggled({}); setQuery(e.target.value); }} />
        <p className="mt-2 text-sm text-muted">
          Pick one to chat, or up to {MAX_MODELS} to compare their answers side by side. {lineup.length} picked.
        </p>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {visible.map(({ connection: c, models, retired }) => {
          const alone = list.length === 1;
          const open = isOpen(c.id, alone);
          return (
            <Section key={c.id} icon={connectionIcon(c)} name={c.name} count={models.length} picked={pickedIn(c)} open={open} onToggle={() => flip(c.id, alone)}>
              {c.presetId === 'openrouter'
                ? byMaker(models).map((maker) => {
                    const key = `${c.id}/${maker.id}`;
                    return (
                      <Section key={key} nested icon={maker.id} name={maker.name} count={maker.models.length} picked={pickedIn(c, maker.id)} open={isOpen(key, false)} onToggle={() => flip(key, false)}>
                        {rows(c, maker.models)}
                      </Section>
                    );
                  })
                : rows(c, models)}
              {!models.length && <p className="px-2 py-1 text-sm text-muted">No models listed. Type a model's exact name above to use it.</p>}
              {retired > 0 && !searching && <p className="px-2 py-1 text-sm text-muted">{retired} retired {retired === 1 ? 'model is' : 'models are'} hidden.</p>}
            </Section>
          );
        })}
        {searching && !visible.length && <p className="px-2 py-2 text-muted">No model matches “{typed}”.</p>}
        {typed && (
          <div className="mt-2 border-t border-line pt-2">
            {list.filter((c) => !lists[c.id]?.models.some((m) => m.id === typed)).map((c) => (
              <button key={c.id} disabled={full} className="w-full rounded-lg px-2 py-1.5 text-left text-sm text-muted hover:bg-hover disabled:opacity-40"
                onClick={() => { toggle(toRef(c, typed, typed)); setToggled({}); setQuery(''); }}>
                Use the exact name “{typed}” with {c.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <footer className="flex items-center justify-between border-t border-line px-5 py-3">
        <button className="btn-quiet" onClick={onAddKey}>Add another provider</button>
        <button className="btn-main" onClick={onClose}>Done</button>
      </footer>
    </Dialog>
  );
}

function Section({ icon, name, count, picked, open, nested, onToggle, children }: {
  icon: string;
  name: string;
  count: number;
  picked: number;
  open: boolean;
  nested?: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const Heading = nested ? 'h4' : 'h3';
  return (
    <section>
      <Heading>
        <button aria-expanded={open} onClick={onToggle} className={`flex w-full items-center gap-2.5 rounded-lg px-2 text-left hover:bg-hover ${nested ? 'py-1.5' : 'py-2.5 font-semibold'}`}>
          <ChevronRight size={16} className={`shrink-0 text-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} />
          <Icon name={icon} />
          <span className="truncate">{name}</span>
          <span className="text-sm font-normal text-muted">{count}</span>
          {picked > 0 && <span className="ml-auto shrink-0 text-sm font-medium">{picked} picked</span>}
        </button>
      </Heading>
      {open && <div className="mb-2 ml-4 border-l border-line pl-2">{children}</div>}
    </section>
  );
}

const formatContext = (n: number) => (n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}K`);
