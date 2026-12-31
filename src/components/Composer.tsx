import { ArrowUp, Plus, Square, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { modelKey, type ModelRef } from '../lib/db';
import { modelLists, retirementLabel } from '../lib/models';
import { Icon, modelIcon } from './Icon';

export function Composer({ text, setText, lineup, setLineup, busy, onSend, onStop, onPick }: {
  text: string;
  setText: (v: string) => void;
  lineup: ModelRef[];
  setLineup: (next: ModelRef[]) => void;
  busy: boolean;
  onSend: () => void;
  onStop: () => void;
  onPick: () => void;
}) {
  const lists = modelLists.use();
  const leaving = lineup.flatMap((m) => {
    const info = lists[m.connectionId]?.models.find((x) => x.id === m.modelId);
    const label = info && retirementLabel(info);
    return label ? [`${m.name}: ${label[0].toLowerCase()}${label.slice(1)}.${info.replacement ? ` ${m.provider} suggests ${info.replacement}.` : ''}`] : [];
  });
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);

  const ready = !!text.trim() && lineup.length > 0 && !busy;

  return (
    <form className="mx-auto w-full max-w-3xl px-3 pb-4" onSubmit={(e) => { e.preventDefault(); if (ready) onSend(); }}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {lineup.map((m) => (
          <span key={modelKey(m)} title={`${m.modelId} from ${m.provider}`} className="flex max-w-full items-center gap-2 rounded-md bg-surface py-1 pr-1 pl-2 text-sm">
            <Icon name={modelIcon(m)} size={15} />
            <span className="truncate">{m.name}</span>
            <button type="button" className="rounded p-0.5 text-muted hover:text-ink" aria-label={`Remove ${m.name}`} onClick={() => setLineup(lineup.filter((x) => modelKey(x) !== modelKey(m)))}><X size={14} /></button>
          </span>
        ))}
        <button type="button" className="btn-quiet" onClick={onPick}><Plus size={15} /> {lineup.length ? 'Add or change models' : 'Choose models'}</button>
      </div>
      {leaving.length > 0 && (
        <div role="status" className="mb-2 flex gap-2 rounded-lg bg-warn px-3 py-2 text-sm text-warn-ink">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          <div>{leaving.map((line) => <p key={line}>{line}</p>)}</div>
        </div>
      )}
      <div className="flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 focus-within:border-muted">
        <textarea
          ref={ref}
          rows={1}
          autoFocus
          aria-label="Message"
          placeholder={lineup.length > 1 ? `Ask ${lineup.length} models at once` : lineup.length ? `Ask ${lineup[0].name}` : 'Choose a model to start'}
          className="max-h-60 flex-1 resize-none bg-transparent px-2 py-1.5 outline-none placeholder:text-muted"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            if (ready) onSend();
          }}
        />
        {busy ? (
          <button type="button" className="btn-main size-9 !p-0" aria-label="Stop all answers" title="Stop all answers" onClick={onStop}><Square size={15} fill="currentColor" /></button>
        ) : (
          <button className="btn-main size-9 !p-0" aria-label="Send" disabled={!ready}><ArrowUp size={19} strokeWidth={2.5} /></button>
        )}
      </div>
    </form>
  );
}
