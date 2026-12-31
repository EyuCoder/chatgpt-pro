import { Pin, RotateCcw, Square } from 'lucide-react';
import { db, type Answer, type StoredFile } from '../lib/db';
import { retry, stop } from '../lib/engine';
import { useLive } from '../lib/live';
import { colorOf } from '../lib/presets';
import { Icon, modelIcon } from './Icon';
import { MadeFile } from './FileViews';
import { SearchSuggestions, Sources, ToolSteps } from './ToolSteps';
import { CopyButton } from './CopyButton';
import { Markdown } from './Markdown';
import { Button, Disclosure, IconButton } from './ui';

export function AnswerCard({ answer, files, prompt, comparing, kept }: { answer: Answer; files: StoredFile[]; prompt: string; comparing: boolean; kept: boolean }) {
  const live = useLive(answer.id);
  const { text, reasoning, steps = [], sources = [], suggestions, notes = [] } = live ?? answer;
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
          <Disclosure label={live && !text ? <span className="writing">Thinking…</span> : 'Thinking'} className="text-sm text-muted" panelClass="pt-2 text-sm text-muted">
            <p className="max-h-80 overflow-y-auto border-l-2 border-line pl-3 whitespace-pre-wrap">{reasoning}</p>
          </Disclosure>
        )}
        {steps.length > 0 && <ToolSteps steps={steps} />}
        {text && <Markdown text={text} />}
        {files.map((f) => <MadeFile key={f.id} file={f} prompt={prompt} />)}
        {live && !text && !reasoning && !steps.length && <p className="writing text-muted">{live.waiting ?? `Waiting for ${answer.model.name}…`}</p>}
        {!live && suggestions && <SearchSuggestions html={suggestions} />}
        {!live && sources.length > 0 && <Sources sources={sources} />}
        {notes.length > 0 && <ul className="text-sm text-muted">{notes.map((n) => <li key={n}>{n}.</li>)}</ul>}
        {!live && answer.status === 'error' && <p role="alert" className="text-danger">{answer.error}</p>}
        {!live && answer.status === 'stopped' && <p className="text-sm text-muted">You stopped this answer.</p>}
        {!live && answer.cutOff && <p className="text-sm text-muted">This answer reached the model's length limit. Ask it to continue for the rest.</p>}
        {interrupted && <p className="text-sm text-muted">This answer was cut off when the page closed. Try it again to finish.</p>}
      </div>

      <footer className="mt-3 -ml-2 flex flex-wrap items-center">
        {live ? (
          <Button aria-label={`Stop ${answer.model.name}`} onClick={() => stop(answer.id)}><Square size={13} /> Stop</Button>
        ) : (
          <>
            {text && <CopyButton text={() => text} label={`Copy the answer from ${answer.model.name}`} />}
            <IconButton label={`Ask ${answer.model.name} again`} onClick={() => retry(answer)}><RotateCcw size={15} /></IconButton>
            {comparing && (text || files.length > 0) && (
              <Button
                aria-label={`${kept ? 'Building' : 'Build'} on this answer from ${answer.model.name}`}
                aria-pressed={kept}
                title="Every model will build on this answer from here"
                className={kept ? 'bg-action text-action-ink hover:bg-action hover:text-action-ink' : ''}
                onClick={() => void db.turns.update(answer.turnId, { keptAnswerId: kept ? undefined : answer.id })}>
                <Pin size={14} /> {kept ? 'Building on this' : 'Build on this'}
              </Button>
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
