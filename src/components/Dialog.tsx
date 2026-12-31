import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

/** A native modal: the browser handles focus, Escape and the backdrop. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
    // Opening a modal moves focus to its first button, which undoes React's autoFocus.
    const field = el.querySelector<HTMLElement>('[data-autofocus]');
    field?.focus();
    field?.scrollIntoView({ block: 'center' });
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      className="m-auto max-h-[85dvh] w-[min(40rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl bg-surface text-ink">
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-center justify-between px-5 pt-4 pb-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="btn-quiet" aria-label="Close" onClick={() => ref.current?.close()}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
