import { Plus, Wrench } from 'lucide-react';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import type { ModelRef, ToolId } from '../lib/db';
import { planTools, providersOf, toolName, TOOLS } from '../lib/tools';
import { FileChip } from './FileViews';
import { TOOL_ICONS } from './ToolSteps';
import { FileButton, Switch } from './ui';

export interface LibraryFile {
  id: string;
  name: string;
  mediaType: string;
}

export function ToolsPanel({ tools, setTools, lineup, library, onAdd, onRemove }: {
  tools: ToolId[];
  setTools: (next: ToolId[]) => void;
  lineup: ModelRef[];
  library: LibraryFile[];
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger className={`btn-quiet h-9 ${tools.length ? '!text-ink' : ''}`} aria-description={tools.length ? `On: ${tools.map(toolName).join(', ')}` : undefined}>
        {tools.length ? tools.map((id) => { const Icon = TOOL_ICONS[id]; return <Icon key={id} size={17} aria-hidden />; }) : <Wrench size={17} aria-hidden />}
        <span className="max-sm:sr-only">Tools</span>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" sideOffset={12} collisionPadding={12}
        className="popin max-h-(--available-height) w-[min(30rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-line bg-surface p-2 text-ink shadow-xl">
        <PopoverTitle className="px-2 pt-1 pb-1.5 font-semibold">Tools for this chat</PopoverTitle>
        <ul>
          {TOOLS.map((t) => {
            const Icon = TOOL_ICONS[t.id];
            const on = tools.includes(t.id);
            const usable = lineup.some((m) => planTools(m, [t.id]).use.length);
            return (
              <li key={t.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-hover">
                  <Icon size={17} className="shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span id={`tool-${t.id}`} className="block font-medium">{t.name}</span>
                    <span id={`tool-${t.id}-about`} className="block text-sm text-muted">
                      {usable || !lineup.length ? `${t.detail}. ${providersOf(t.id)}.` : `Needs a model from ${providersOf(t.id).replace(/, ([^,]*)$/, ' or $1')}.`}
                    </span>
                  </span>
                  <Switch aria-labelledby={`tool-${t.id}`} aria-describedby={`tool-${t.id}-about`} checked={on} onChange={(next) => setTools(next ? [...tools, t.id] : tools.filter((x) => x !== t.id))} />
                </label>
                {t.id === 'files' && on && (
                  <div className="mb-2 ml-10 space-y-2 pr-2">
                    <div className="flex flex-wrap gap-2">
                      {library.map((f) => <FileChip key={f.id} file={f} onRemove={() => onRemove(f.id)} />)}
                      <FileButton label="Add documents" onFiles={onAdd}><Plus size={15} /> Add documents</FileButton>
                    </div>
                    <p className="text-sm text-muted">
                      When you send a message, these are copied to OpenAI or Google, whichever you're asking, and kept there until you remove them or delete the chat.
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="px-2 pt-1 pb-1 text-sm text-muted">Providers may charge extra when a model uses a tool.</p>
      </PopoverContent>
    </Popover>
  );
}
