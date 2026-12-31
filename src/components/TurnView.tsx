import { Pencil } from 'lucide-react';
import { useState } from 'react';
import type { Answer, ModelRef, Turn } from '../lib/db';
import { editTurn } from '../lib/engine';
import { AnswerCard } from './AnswerCard';

export function TurnView({ turn, answers, lineup, isLast }: { turn: Turn; answers: Answer[]; lineup: ModelRef[]; isLast: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const comparing = answers.length > 1;

  return (
    <section className={`mx-auto w-full ${comparing ? 'max-w-[100rem]' : 'max-w-3xl'}`}>
      <div className={`mb-3 max-w-3xl ${comparing ? '' : 'mx-auto'}`}>
        {draft === null ? (
          <div className="group flex items-start gap-2">
            <p className="min-w-0 flex-1 text-lg font-medium whitespace-pre-wrap [overflow-wrap:anywhere]">{turn.prompt}</p>
            <button className="btn-quiet md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" aria-label="Edit message" title="Edit message" onClick={() => setDraft(turn.prompt)}><Pencil size={15} /></button>
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void editTurn(turn, draft.trim(), lineup); setDraft(null); }}>
            <textarea className="field min-h-24" aria-label="Edit message" autoFocus onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
              <p className="mr-auto text-sm text-muted">{isLast ? 'The current answers will be replaced.' : 'Everything after this message will be removed.'}</p>
              <button type="button" className="btn-quiet" onClick={() => setDraft(null)}>Cancel</button>
              <button className="btn-main" disabled={!draft.trim() || !lineup.length}>Ask again</button>
            </div>
          </form>
        )}
      </div>
      <div className={comparing ? 'grid snap-x auto-cols-[85%] md:auto-cols-[minmax(14.5rem,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2' : ''}>
        {answers.map((a) => <AnswerCard key={a.id} answer={a} comparing={comparing} kept={turn.keptAnswerId === a.id} />)}
      </div>
    </section>
  );
}
