import { Drawer, DrawerBackdrop, DrawerContent, DrawerTitle } from '@ui-sdk/react/drawer';
import { useLiveQuery } from 'dexie-react-hooks';
import { KeyRound, Moon, Plus, Sun, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { db, type Chat } from '../lib/db';
import { deleteChat } from '../lib/engine';
import { theme, toggleTheme } from '../lib/theme';
import { Button, Confirm, IconButton } from './ui';

interface Props {
  chatId: string | null;
  onOpen: (id: string | null) => void;
  onKeys: () => void;
}

export function Sidebar({ open, onClose, ...props }: Props & { open: boolean; onClose: () => void }) {
  return (
    <>
      <aside className="hidden w-64 shrink-0 bg-frame text-frame-ink md:block"><Contents {...props} /></aside>
      <Drawer side="left" open={open} onOpenChange={(next) => !next && onClose()}>
        <DrawerBackdrop className="bg-black/40" />
        <DrawerContent className="h-full w-72 bg-frame text-frame-ink">
          <DrawerTitle className="sr-only">Menu</DrawerTitle>
          <Contents {...props} />
        </DrawerContent>
      </Drawer>
    </>
  );
}

const ITEM = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-frame-hover';

function Contents({ chatId, onOpen, onKeys }: Props) {
  const chats = useLiveQuery(() => db.chats.orderBy('updatedAt').reverse().toArray(), []);
  const [doomed, setDoomed] = useState<Chat | null>(null);
  const [asking, setAsking] = useState(false);
  const mode = theme.use();

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
        <img src="/logo.svg" alt="" className="size-7" />
        <span className="text-lg font-semibold">OmniChat</span>
      </div>
      <Button look="bare" className="mx-3 mb-3 flex items-center gap-2 rounded-lg bg-frame-hover px-3 py-2 font-medium hover:brightness-110" onClick={() => onOpen(null)}>
        <Plus size={18} /> New chat
      </Button>
      <nav aria-label="Chats" className="flex-1 overflow-y-auto px-3">
        {chats?.length === 0 && <p className="px-3 text-sm text-frame-muted">Your chats will be saved here, on this device.</p>}
        {chats?.map((c) => (
          <div key={c.id} className={`group flex items-center rounded-lg hover:bg-frame-hover ${c.id === chatId ? 'bg-frame-hover' : ''}`}>
            <Button look="bare" aria-label={`Open ${c.title}`} aria-current={c.id === chatId ? 'page' : undefined} className="block min-w-0 flex-1 truncate px-3 py-2 text-left text-sm" onClick={() => onOpen(c.id)}>{c.title}</Button>
            <IconButton look="bare" side="right" label={`Delete ${c.title}`} className="mr-1 p-1.5 text-frame-muted hover:text-frame-ink md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" onClick={() => { setDoomed(c); setAsking(true); }}><Trash2 size={15} /></IconButton>
          </div>
        ))}
      </nav>
      <div className="space-y-0.5 p-3 text-sm">
        <Button look="bare" className={ITEM} onClick={onKeys}><KeyRound size={16} /> Keys and settings</Button>
        <Button look="bare" className={ITEM} onClick={toggleTheme}>
          {mode === 'dark' ? <Sun size={16} /> : <Moon size={16} />} {mode === 'dark' ? 'Light theme' : 'Dark theme'}
        </Button>
        <p className="flex gap-3 px-3 pt-2 text-frame-muted">
          <a className="hover:text-frame-ink" href="https://github.com/EyuCoder/chatgpt-pro" target="_blank" rel="noreferrer">GitHub</a>
          <a className="hover:text-frame-ink" href="https://www.buymeacoffee.com/eyuel" target="_blank" rel="noreferrer">Support this project</a>
        </p>
      </div>
      <Confirm
        open={asking}
        title="Delete this chat?"
        action="Delete forever"
        warning={`Deletes “${doomed?.title}” and its files`}
        onClose={() => setAsking(false)}
        onConfirm={async () => {
          if (!doomed) return;
          await deleteChat(doomed.id);
          if (doomed.id === chatId) onOpen(null);
        }}>
        “{doomed?.title}” and its files will be removed from this device. This can't be undone.
      </Confirm>
    </div>
  );
}
