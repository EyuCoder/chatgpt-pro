import { Pencil } from 'lucide-react';
import { useState } from 'react';
import type { Answer, ModelRef, StoredFile, Turn } from '../lib/db';
import { editTurn } from '../lib/engine';
import { AnswerCard } from './AnswerCard';
import { FileChip } from './FileViews';
import { Button, IconButton, Textarea } from './ui';

export function TurnView({ turn, answers, files, lineup, isLast }: { turn: Turn; answers: Answer[]; files: StoredFile[]; lineup: ModelRef[]; isLast: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const comparing = answers.length > 1;
  const attached = files.filter((f) => f.turnId === turn.id);

  return (
    <section className={`mx-auto w-full ${comparing ? 'max-w-[100rem]' : 'max-w-3xl'}`}>
      <div className={`mb-3 max-w-3xl ${comparing ? '' : 'mx-auto'}`}>
        {attached.length > 0 && <div className="mb-2 flex flex-wrap gap-2">{attached.map((f) => <FileChip key={f.id} file={f} />)}</div>}
        {draft === null ? (
          <div className="group flex items-start gap-2">
            <p className="min-w-0 flex-1 text-lg font-medium whitespace-pre-wrap [overflow-wrap:anywhere]">{turn.prompt}</p>
            <IconButton label="Edit message" className="md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" onClick={() => setDraft(turn.prompt)}><Pencil size={15} /></IconButton>
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void editTurn(turn, draft.trim(), lineup); setDraft(null); }}>
            <Textarea autoResize className="max-h-[50dvh] min-h-24" aria-label="Edit message" autoFocus onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
              <p className="mr-auto text-sm text-muted">{isLast ? 'The current answers will be replaced.' : 'Everything after this message will be removed.'}</p>
              <Button onClick={() => setDraft(null)}>Cancel</Button>
              <Button type="submit" look="main" disabled={!(draft.trim() || attached.length) || !lineup.length}>Ask again</Button>
            </div>
          </form>
        )}
      </div>
      <div className={comparing ? 'grid snap-x auto-cols-[85%] md:auto-cols-[minmax(14.5rem,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2' : ''}>
        {answers.map((a) => <AnswerCard key={a.id} answer={a} files={files.filter((f) => f.answerId === a.id)} prompt={turn.prompt} comparing={comparing} kept={turn.keptAnswerId === a.id} />)}
      </div>
    </section>
  );
}
