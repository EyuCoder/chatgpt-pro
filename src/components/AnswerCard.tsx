import { Pin, RotateCcw, Square } from 'lucide-react';
import { db, type Answer } from '../lib/db';
import { retry, stop } from '../lib/engine';
import { useLive } from '../lib/live';
import { colorOf } from '../lib/presets';
import { Icon, modelIcon } from './Icon';
import { CopyButton } from './CopyButton';
import { Markdown } from './Markdown';

export function AnswerCard({ answer, comparing, kept }: { answer: Answer; comparing: boolean; kept: boolean }) {
  const live = useLive(answer.id);
  const { text, reasoning } = live ?? answer;
  // Saved as streaming but not running here: the page was closed mid-answer.
  const interrupted = !live && answer.status === 'streaming';

  return (
    <article
      aria-busy={!!live}
      aria-label={`${answer.model.name} answer`}
      className={`flex min-w-0 snap-start flex-col border-t-4 bg-surface ${comparing ? 'rounded-b-xl px-4 pt-3 pb-2' : 'rounded-b-xl px-5 pt-3 pb-2'}`}
      style={{ borderColor: colorOf(answer.model.presetId) }}>
      <header className="mb-2 flex items-center gap-2">
        <Icon name={modelIcon(answer.model)} />
        <h3 className="truncate font-semibold">{answer.model.name}</h3>
        <span className="truncate text-sm text-muted">{answer.model.provider}</span>
      </header>

      <div className="flex-1 space-y-3">
        {reasoning && (
          <details className="text-sm text-muted">
            <summary>{live && !text ? <span className="writing">Thinking…</span> : 'Show thinking'}</summary>
            <p className="mt-2 max-h-80 overflow-y-auto border-l-2 border-line pl-3 whitespace-pre-wrap">{reasoning}</p>
          </details>
        )}
        {text && <Markdown text={text} />}
        {live && !text && !reasoning && <p className="writing text-muted">Waiting for {answer.model.name}…</p>}
        {!live && answer.status === 'error' && <p role="alert" className="text-danger">{answer.error}</p>}
        {!live && answer.status === 'stopped' && <p className="text-sm text-muted">You stopped this answer.</p>}
        {!live && answer.cutOff && <p className="text-sm text-muted">This answer reached the model's length limit. Ask it to continue for the rest.</p>}
        {interrupted && <p className="text-sm text-muted">This answer was cut off when the page closed. Try it again to finish.</p>}
      </div>

      <footer className="mt-3 -ml-2 flex flex-wrap items-center">
        {live ? (
          <button className="btn-quiet" onClick={() => stop(answer.id)}><Square size={13} /> Stop</button>
        ) : (
          <>
            {text && <CopyButton text={() => text} label="Copy answer" />}
            <button className="btn-quiet" title="Try again" aria-label="Try again" onClick={() => void retry(answer)}><RotateCcw size={15} /></button>
            {comparing && text && (
              <button
                aria-pressed={kept}
                title="Every model will build on this answer from here"
                className={`btn-quiet ${kept ? 'bg-action text-action-ink hover:bg-action hover:text-action-ink' : ''}`}
                onClick={() => void db.turns.update(answer.turnId, { keptAnswerId: kept ? undefined : answer.id })}>
                <Pin size={14} /> {kept ? 'Building on this' : 'Build on this'}
              </button>
            )}
            {answer.status === 'done' && answer.ms !== undefined && (
              <span className="ml-auto pl-2 text-xs text-muted">
                {(answer.ms / 1000).toFixed(1)}s{answer.tokens ? `, ${answer.tokens.toLocaleString()} tokens` : ''}
              </span>
            )}
          </>
        )}
      </footer>
    </article>
  );
}
