import { Download, FileText, X } from 'lucide-react';
import { isImage, useFileURL } from '../lib/files';
import { IconButton } from './ui';

type Shown = { id: string; name: string; mediaType: string; data?: ArrayBuffer };

/** A small tile for a file the user attached. */
export function FileChip({ file, onRemove }: { file: Shown; onRemove?: () => void }) {
  const url = useFileURL(file);
  return (
    <span className="flex max-w-60 items-center gap-2 rounded-lg border border-line bg-surface p-1 pr-2 text-sm">
      {isImage(file) ? (
        url ? <img src={url} alt="" className="size-9 rounded object-cover" /> : <span className="size-9 rounded bg-hover" />
      ) : (
        <span className="grid size-9 place-items-center rounded bg-hover text-muted"><FileText size={17} /></span>
      )}
      <span className="truncate">{file.name}</span>
      {onRemove && (
        <IconButton look="bare" className="rounded p-0.5 text-muted hover:text-ink" label={`Remove ${file.name}`} onClick={onRemove}><X size={14} /></IconButton>
      )}
    </span>
  );
}

/** Something a model made: a picture to look at, or a file to download. */
export function MadeFile({ file, prompt }: { file: Shown; prompt: string }) {
  const url = useFileURL(file);
  if (!url) return <div className="h-40 rounded-lg bg-hover" />;
  if (!isImage(file)) {
    return (
      <a href={url} download={file.name} className="flex w-fit max-w-full items-center gap-2 rounded-lg border border-line px-3 py-2 hover:bg-hover">
        <Download size={16} className="shrink-0" /> <span className="truncate">{file.name}</span>
      </a>
    );
  }
  return (
    <figure className="w-fit">
      <img src={url} alt={`Made by the model for: ${prompt.slice(0, 120)}`} className="max-h-[32rem] rounded-lg" />
      <figcaption>
        <a href={url} download={file.name} className="btn-quiet mt-1 -ml-2"><Download size={14} /> Download</a>
      </figcaption>
    </figure>
  );
}
