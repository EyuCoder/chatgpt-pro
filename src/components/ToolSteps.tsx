import { BookOpen, Code, FileSearch, Globe, ImageIcon, MapPin, type LucideIcon } from 'lucide-react';
import type { Source, ToolId, ToolStep } from '../lib/db';
import { Disclosure } from './ui';

export const TOOL_ICONS: Record<ToolId, LucideIcon> = {
  search: Globe, page: BookOpen, code: Code, files: FileSearch, image: ImageIcon, maps: MapPin,
};

const DOING: Record<ToolId, [string, string]> = {
  search: ['Searching the web', 'Searched the web'],
  page: ['Reading a page', 'Read a page'],
  code: ['Running code', 'Ran code'],
  files: ['Searching your documents', 'Searched your documents'],
  image: ['Creating an image', 'Created an image'],
  maps: ['Looking at Google Maps', 'Looked at Google Maps'],
};

export function ToolSteps({ steps }: { steps: ToolStep[] }) {
  return (
    <ul className="space-y-1 text-sm text-muted">
      {steps.map((s) => {
        const Icon = TOOL_ICONS[s.tool];
        const title = DOING[s.tool][s.done ? 1 : 0];
        const label = (
          <span className={`inline-flex min-w-0 items-center gap-2 ${s.done ? '' : 'writing'}`}>
            <Icon size={15} className="shrink-0" />
            <span className="truncate">{title}{s.tool !== 'code' && s.input ? `: ${s.input}` : ''}</span>
          </span>
        );
        if (s.tool !== 'code' || !(s.input || s.output)) return <li key={s.id} className="flex">{label}</li>;
        return (
          <li key={s.id}>
            <Disclosure label={label} panelClass="space-y-2 pt-2 text-ink">
                {s.input && <pre className="max-h-72 overflow-auto rounded-lg bg-code p-3 text-sm">{s.input}</pre>}
                {s.output && <pre aria-label="Result" className="max-h-72 overflow-auto rounded-lg border border-line p-3 text-sm">{s.output}</pre>}
            </Disclosure>
          </li>
        );
      })}
    </ul>
  );
}

const isMaps = (s: Source) => !!s.url && /^https:\/\/(maps\.google\.|(www\.)?google\.[a-z.]+\/maps)/.test(s.url);
const safe = (url?: string) => (url && /^https?:\/\//.test(url) ? url : undefined);

export function Sources({ sources }: { sources: Source[] }) {
  const numbered = sources.map((s, i) => ({ ...s, n: i + 1 }));
  const cited = numbered.filter((s) => s.cited);
  const main = cited.length ? cited : numbered;
  const rest = cited.length ? numbered.filter((s) => !s.cited) : [];
  const item = (s: (typeof numbered)[number]) => (
    <li key={s.n} className="flex gap-2">
      <span className="shrink-0 text-muted">{s.n}.</span>
      <span className="min-w-0 truncate">
        {safe(s.url) ? <a className="underline underline-offset-2" href={safe(s.url)} target="_blank" rel="noreferrer noopener">{s.title}</a> : s.title}
        {/* Google's rules: this name, unchanged and untranslated, beside every Maps source. */}
        {isMaps(s) && <span translate="no" className="ml-2 whitespace-nowrap text-muted">Google Maps</span>}
      </span>
    </li>
  );
  return (
    <section className="border-t border-line pt-2 text-sm">
      <h4 className="mb-1 font-medium">Sources</h4>
      <ol className="space-y-0.5">{main.map(item)}</ol>
      {rest.length > 0 && (
        <Disclosure label={`${rest.length} more looked at`} className="mt-1 text-muted" panelClass="pt-1 text-muted">
          <ol className="space-y-0.5">{rest.map(item)}</ol>
        </Disclosure>
      )}
    </section>
  );
}

/** Google's own markup, shown unchanged as its terms ask, in a frame that can't run scripts or touch the page. */
export function SearchSuggestions({ html }: { html: string }) {
  return (
    <iframe title="Google search suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox" className="h-14 w-full" style={{ colorScheme: 'normal' }}
      srcDoc={`<base target="_blank"><style>body{margin:0}</style>${html}`} />
  );
}
