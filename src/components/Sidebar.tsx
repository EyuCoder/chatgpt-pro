import { useLiveQuery } from 'dexie-react-hooks';
import { KeyRound, Moon, Plus, Sun, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { db } from '../lib/db';
import { deleteChat } from '../lib/engine';
import { theme, toggleTheme } from '../lib/theme';

export function Sidebar({ chatId, open, onOpen, onClose, onKeys }: {
  chatId: string | null;
  open: boolean;
  onOpen: (id: string | null) => void;
  onClose: () => void;
  onKeys: () => void;
}) {
  const chats = useLiveQuery(() => db.chats.orderBy('updatedAt').reverse().toArray(), []);
  const [confirming, setConfirming] = useState<string | null>(null);
  const mode = theme.use();

  return (
    <>
      {open && <div className="fixed inset-0 z-10 bg-black/40 md:hidden" onClick={onClose} />}
      <aside className={`${open ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-20 w-72 flex-col bg-frame text-frame-ink md:static md:flex md:w-64 md:shrink-0`}>
        <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
          <img src="/logo.svg" alt="" className="size-7" />
          <span className="text-lg font-semibold">OmniChat</span>
          <button className="ml-auto p-1 md:hidden" aria-label="Close menu" onClick={onClose}><X size={20} /></button>
        </div>
        <button className="mx-3 mb-3 flex items-center gap-2 rounded-lg bg-frame-hover px-3 py-2 font-medium hover:brightness-110" onClick={() => onOpen(null)}>
          <Plus size={18} /> New chat
        </button>
        <nav aria-label="Chats" className="flex-1 overflow-y-auto px-3">
          {chats?.length === 0 && <p className="px-3 text-sm text-frame-muted">Your chats will be saved here, on this device.</p>}
          {chats?.map((c) => (
            <div key={c.id} className={`group flex items-center rounded-lg hover:bg-frame-hover ${c.id === chatId ? 'bg-frame-hover' : ''}`}>
              {confirming === c.id ? (
                <div className="flex w-full items-center gap-1 px-3 py-1.5 text-sm">
                  <span className="mr-auto">Delete this chat?</span>
                  <button className="rounded px-2 py-1 font-semibold text-action" onClick={async () => { await deleteChat(c.id); setConfirming(null); if (c.id === chatId) onOpen(null); }}>Delete</button>
                  <button className="rounded px-2 py-1" onClick={() => setConfirming(null)}>Keep</button>
                </div>
              ) : (
                <>
                  <button aria-current={c.id === chatId ? 'page' : undefined} className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm" onClick={() => onOpen(c.id)}>{c.title}</button>
                  <button aria-label={`Delete ${c.title}`} className="mr-1 p-1.5 text-frame-muted hover:text-frame-ink md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" onClick={() => setConfirming(c.id)}><Trash2 size={15} /></button>
                </>
              )}
            </div>
          ))}
        </nav>
        <div className="space-y-0.5 p-3 text-sm">
          <button className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 hover:bg-frame-hover" onClick={onKeys}><KeyRound size={16} /> Keys and settings</button>
          <button className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 hover:bg-frame-hover" onClick={toggleTheme}>
            {mode === 'dark' ? <Sun size={16} /> : <Moon size={16} />} {mode === 'dark' ? 'Light theme' : 'Dark theme'}
          </button>
          <p className="flex gap-3 px-3 pt-2 text-frame-muted">
            <a className="hover:text-frame-ink" href="https://github.com/EyuCoder/chatgpt-pro" target="_blank" rel="noreferrer">GitHub</a>
            <a className="hover:text-frame-ink" href="https://www.buymeacoffee.com/eyuel" target="_blank" rel="noreferrer">Support this project</a>
          </p>
        </div>
      </aside>
    </>
  );
}
