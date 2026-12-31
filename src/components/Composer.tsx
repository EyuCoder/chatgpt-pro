import { ArrowUp, Paperclip, Plus, Square, TriangleAlert, X } from 'lucide-react';
import { modelKey, type ModelRef, type ToolId } from '../lib/db';
import { isImage, type NewFile } from '../lib/files';
import { modelLists, retirementLabel } from '../lib/models';
import { planTools } from '../lib/tools';
import { FileChip } from './FileViews';
import { Icon, modelIcon } from './Icon';
import { ToolsPanel, type LibraryFile } from './ToolsPanel';
import { Button, FileButton, IconButton, Textarea } from './ui';

export function Composer({ text, setText, lineup, setLineup, busy, files, onAttach, onDetach, tools, setTools, library, onAddLibrary, onRemoveLibrary, onSend, onStop, onPick }: {
  text: string;
  setText: (v: string) => void;
  lineup: ModelRef[];
  setLineup: (next: ModelRef[]) => void;
  busy: boolean;
  files: NewFile[];
  onAttach: (files: File[]) => void;
  onDetach: (id: string) => void;
  tools: ToolId[];
  setTools: (next: ToolId[]) => void;
  library: LibraryFile[];
  onAddLibrary: (files: File[]) => void;
  onRemoveLibrary: (id: string) => void;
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
  const blind = files.some(isImage) ? lineup.filter((m) => lists[m.connectionId]?.models.find((x) => x.id === m.modelId)?.can?.image === false) : [];
  const warnings = [
    ...leaving,
    ...(blind.length ? [`${blind.map((m) => m.name).join(', ')} can't see pictures, so only your text will be sent there.`] : []),
    // One line per model, for tools that are on but won't be used.
    ...lineup.flatMap((m) => {
      const { notes } = planTools(m, tools);
      return notes.length && lineup.length + tools.length > 1 ? [`${m.name} won't use: ${notes.map((n) => n.split(':')[0]).join(', ')}.`] : notes.map((n) => `${n}.`);
    }),
    ...(tools.includes('files') && !library.length ? ['Add a document in Tools to search it.'] : []),
  ];
  const ready = (!!text.trim() || files.length > 0) && lineup.length > 0 && !busy;

  return (
    <form
      className="mx-auto w-full max-w-3xl px-3 pb-4"
      onSubmit={(e) => { e.preventDefault(); if (ready) onSend(); }}
      onPaste={(e) => {
        const pasted = [...e.clipboardData.files];
        // Word and Excel put a picture of copied text on the clipboard too. Text wins.
        if (!pasted.length || e.clipboardData.types.includes('text/plain')) return;
        e.preventDefault();
        onAttach(pasted);
      }}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {lineup.map((m) => (
          <span key={modelKey(m)} title={`${m.modelId} from ${m.provider}`} className="flex max-w-full items-center gap-2 rounded-md bg-surface py-1 pr-1 pl-2 text-sm">
            <Icon name={modelIcon(m)} size={15} />
            <span className="truncate">{m.name}</span>
            <IconButton look="bare" className="rounded p-0.5 text-muted hover:text-ink" label={`Remove ${m.name}`} onClick={() => setLineup(lineup.filter((x) => modelKey(x) !== modelKey(m)))}><X size={14} /></IconButton>
          </span>
        ))}
        <Button onClick={onPick}><Plus size={15} /> {lineup.length ? 'Add or change models' : 'Choose models'}</Button>
      </div>
      {warnings.length > 0 && (
        <div role="status" className="mb-2 flex gap-2 rounded-lg bg-warn px-3 py-2 text-sm text-warn-ink">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          <div>{warnings.map((line) => <p key={line}>{line}</p>)}</div>
        </div>
      )}
      {files.length > 0 && <div className="mb-2 flex flex-wrap gap-2">{files.map((f) => <FileChip key={f.id} file={f} onRemove={() => onDetach(f.id)} />)}</div>}
      <div className="flex items-end gap-1 rounded-2xl border border-line bg-surface p-2 focus-within:border-muted">
        <FileButton icon label="Attach pictures, PDFs or text files" onFiles={onAttach}><Paperclip size={18} /></FileButton>
        <ToolsPanel tools={tools} setTools={setTools} lineup={lineup} library={library} onAdd={onAddLibrary} onRemove={onRemoveLibrary} />
        <Textarea
          autoResize
          rows={1}
          autoFocus
          aria-label="Message"
          placeholder={lineup.length > 1 ? `Ask ${lineup.length} models at once` : lineup.length ? `Ask ${lineup[0].name}` : 'Choose a model to start'}
          className="max-h-60 min-w-0 flex-1 resize-none !border-0 !bg-transparent !px-2 !py-1.5 outline-none"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            if (ready) onSend();
          }}
        />
        {busy ? (
          <IconButton look="main" className="size-9 !p-0" label="Stop all answers" onClick={onStop}><Square size={15} fill="currentColor" /></IconButton>
        ) : (
          <IconButton type="submit" look="main" className="size-9 !p-0" label="Send" disabled={!ready}><ArrowUp size={19} strokeWidth={2.5} /></IconButton>
        )}
      </div>
    </form>
  );
}
