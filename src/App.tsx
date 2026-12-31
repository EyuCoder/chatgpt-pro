import { useLiveQuery } from 'dexie-react-hooks';
import { Menu } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './components/Icon';
import { Composer } from './components/Composer';
import { Keys } from './components/Keys';
import { MAX_MODELS, ModelPicker } from './components/ModelPicker';
import { Sidebar } from './components/Sidebar';
import { TurnView } from './components/TurnView';
import { Button, IconButton, Modal, Toasts } from './components/ui';
import { toast } from '@ui-sdk/react/toast';
import { connections, reloadConnections } from './lib/connections';
import { db, type ModelRef, type ToolId } from './lib/db';
import { send, stop, turnsOf } from './lib/engine';
import { deleteFiles, prepareFile, storeFiles, type NewFile } from './lib/files';
import { dropIndexes } from './lib/library';
import { useAnyLive } from './lib/live';
import { LOCAL_SERVERS, PRESETS } from './lib/presets';
import { createStore, readJSON } from './lib/store';

const LINEUP_KEY = 'omnichat.lineup';
/** The last lineup used, so a new chat starts with it. */
const lastLineup = createStore<ModelRef[]>(readJSON(localStorage, LINEUP_KEY, []));

/** Lineups changed in this tab. Shown at once, without waiting for the database. */
const changedLineups = createStore<Record<string, ModelRef[]>>({});

/** The same for tools, so two quick clicks both count. */
const changedTools = createStore<Record<string, ToolId[]>>({});

const chatFromHash = () => location.hash.slice(1) || null;

const STARTERS = [
  'Explain recursion with a short Python example',
  'Plan a three-day trip to Addis Ababa',
  'What are the strongest arguments for and against a four-day week?',
];

export function App() {
  const [chatId, setChatId] = useState(chatFromHash);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<NewFile[]>([]);
  /** Tools and documents chosen before a chat exists. */
  const [draft, setDraft] = useState<{ tools: ToolId[]; library: NewFile[] }>({ tools: [], library: [] });
  const [dragging, setDragging] = useState(false);
  const [picking, setPicking] = useState(false);
  const [keys, setKeys] = useState<{ open: boolean; start?: string }>({ open: false });
  const [menu, setMenu] = useState(false);
  const connected = connections.use();
  const fallback = lastLineup.use();
  const changed = changedLineups.use();
  const toolChanges = changedTools.use();

  useEffect(() => {
    const onHash = () => setChatId(chatFromHash());
    const onStorage = (e: StorageEvent) => e.key?.startsWith('omnichat.connections') && reloadConnections();
    addEventListener('hashchange', onHash);
    addEventListener('storage', onStorage);
    return () => {
      removeEventListener('hashchange', onHash);
      removeEventListener('storage', onStorage);
    };
  }, []);

  const data = useLiveQuery(async () => {
    if (!chatId) return null;
    const [chat, turns, answers, files] = await Promise.all([
      db.chats.get(chatId), turnsOf(chatId), db.answers.where('chatId').equals(chatId).toArray(), db.files.where('chatId').equals(chatId).toArray(),
    ]);
    return { chatId, chat, turns, files, answers: answers.sort((a, b) => a.order - b.order) };
  }, [chatId]);
  // While switching chats, the query briefly still holds the previous one.
  const current = data?.chatId === chatId ? data : null;

  const available = (list: ModelRef[]) => list.filter((m) => connected.some((c) => c.id === m.connectionId)).slice(0, MAX_MODELS);
  const saved = current?.chat?.lineup.length ? current.chat.lineup : fallback;
  const lineup = available((chatId && changed[chatId]) || saved);

  const setLineup = (next: ModelRef[]) => {
    lastLineup.set(next);
    localStorage.setItem(LINEUP_KEY, JSON.stringify(next));
    if (chatId) {
      changedLineups.set({ ...changedLineups.get(), [chatId]: next });
      void db.chats.update(chatId, { lineup: next });
    }
  };

  const existing = current?.chat ? chatId : null;
  const tools = existing ? (toolChanges[existing] ?? current?.chat?.tools ?? []) : draft.tools;
  const library = existing ? (current?.files.filter((f) => f.role === 'library') ?? []) : draft.library;

  const setTools = (next: ToolId[]) => {
    if (existing) {
      changedTools.set({ ...changedTools.get(), [existing]: next });
      void db.chats.update(existing, { tools: next });
    } else setDraft({ ...draft, tools: next });
  };

  /** Gets files ready one by one, so one bad file doesn't lose the rest. */
  const prepareAll = async (list: File[]) => {
    const ready: NewFile[] = [];
    for (const file of list) {
      try {
        ready.push(await prepareFile(file));
      } catch (error) {
        toast.error((error as Error).message, { duration: 10_000 });
      }
    }
    return ready;
  };
  const attach = async (list: File[]) => {
    const ready = await prepareAll(list);
    setFiles((now) => [...now, ...ready]);
  };
  const addLibrary = async (list: File[]) => {
    const ready = (await prepareAll(list)).filter((f) => {
      if (!f.mediaType.startsWith('image/')) return true;
      toast.error(`${f.name} is a picture. Document search needs PDFs or text files.`, { duration: 10_000 });
      return false;
    });
    if (existing) await db.transaction('rw', db.files, db.blobs, () => storeFiles(ready, { chatId: existing, role: 'library' }));
    else setDraft((now) => ({ ...now, library: [...now.library, ...ready] }));
  };
  const removeLibrary = async (id: string) => {
    if (!existing) return setDraft({ ...draft, library: draft.library.filter((f) => f.id !== id) });
    await deleteFiles([id]);
    // The provider's copy goes too. The remaining documents are copied again when next needed.
    await dropIndexes({ chatId: existing });
  };

  const open = (id: string | null) => {
    location.hash = id ?? '';
    setChatId(id);
    setMenu(false);
    setFiles([]);
    setDraft({ tools: [], library: [] });
  };

  const answerIds = current?.answers.map((a) => a.id) ?? [];
  const busy = useAnyLive(answerIds);

  const submit = async (prompt = text) => {
    try {
      const id = await send(existing, prompt.trim(), lineup, { files, ...draft });
      setText('');
      setFiles([]);
      if (id !== chatId) open(id);
    } catch (error) {
      toast.error("Couldn't save your message in this browser", { description: (error as Error).message, duration: 10_000 });
    }
  };

  // Follow new text only while the reader is already at the bottom.
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const turnCount = current?.turns.length ?? 0;
  useEffect(() => {
    follow.current = true;
    const el = scroller.current!;
    const toEnd = () => {
      if (follow.current) el.scrollTop = el.scrollHeight;
    };
    toEnd();
    const observer = new ResizeObserver(toEnd);
    observer.observe(content.current!);
    return () => observer.disconnect();
  }, [chatId, turnCount]);

  return (
    <div
      className="flex h-dvh"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(false);
        void attach([...e.dataTransfer.files]);
      }}>
      {dragging && <div className="pointer-events-none fixed inset-3 z-30 grid place-items-center rounded-2xl border-2 border-dashed border-action bg-page/80 text-xl font-semibold">Drop files to attach them</div>}
      <Sidebar chatId={chatId} open={menu} onOpen={open} onClose={() => setMenu(false)} onKeys={() => { setMenu(false); setKeys({ open: true }); }} />
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 px-3 py-2 md:hidden">
          <IconButton side="bottom" label="Open menu" onClick={() => setMenu(true)}><Menu size={20} /></IconButton>
          <span className="truncate font-medium">{current?.chat?.title ?? 'New chat'}</span>
        </header>
        <div
          ref={scroller}
          className="flex-1 overflow-y-auto px-3 py-6 md:px-6"
          onScroll={(e) => {
            const el = e.currentTarget;
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          }}>
          <div ref={content} className="space-y-10">
            {current?.turns.map((t, i) => (
              <TurnView key={t.id} turn={t} answers={current.answers.filter((a) => a.turnId === t.id)} files={current.files} lineup={lineup} isLast={i === current.turns.length - 1} />
            ))}
            {!chatId && (connected.length ? <Ready onPrompt={setText} /> : <Welcome onConnect={(start) => setKeys({ open: true, start })} />)}
            {current && !current.chat && <p className="text-center text-muted">This chat isn't on this device. Start a new one below.</p>}
          </div>
        </div>
        <Composer
          text={text}
          setText={setText}
          lineup={lineup}
          setLineup={setLineup}
          busy={busy}
          files={files}
          onAttach={(list) => void attach(list)}
          onDetach={(id) => setFiles(files.filter((f) => f.id !== id))}
          tools={tools}
          setTools={setTools}
          library={library}
          onAddLibrary={(list) => void addLibrary(list)}
          onRemoveLibrary={(id) => void removeLibrary(id)}
          onSend={() => void submit()}
          onStop={() => answerIds.forEach(stop)}
          onPick={() => (connected.length ? setPicking(true) : setKeys({ open: true }))}
        />
      </main>
      <Modal title="Choose models" open={picking} onClose={() => setPicking(false)}>
        <ModelPicker lineup={lineup} onChange={setLineup} onClose={() => setPicking(false)} onAddKey={() => { setPicking(false); setKeys({ open: true }); }} />
      </Modal>
      <Modal title="Keys and settings" open={keys.open} onClose={() => { setKeys({ ...keys, open: false }); if (!lineup.length && connections.get().length) setPicking(true); }}>
        <Keys start={keys.start} />
      </Modal>
      <Toasts />
    </div>
  );
}

function Welcome({ onConnect }: { onConnect: (presetId: string) => void }) {
  return (
    <section className="mx-auto max-w-3xl pt-[8vh]">
      <h1 className="max-w-xl text-4xl leading-tight font-semibold tracking-tight">Ask every AI model the same question.</h1>
      <p className="mt-4 max-w-xl text-lg text-muted">Add a key from any provider to start. It stays in this browser and is sent only to that provider.</p>
      <ul className="mt-8 grid gap-2 sm:grid-cols-2">
        {PRESETS.map((p) => (
          <li key={p.id}><Provider id={p.id} color={p.color} name={p.name} note={p.note} onClick={() => onConnect(p.id)} /></li>
        ))}
        {LOCAL_SERVERS.map((s) => (
          <li key={s.id}><Provider id={s.id} color="#a58b3c" name={s.name} note={s.note} onClick={() => onConnect(s.id)} /></li>
        ))}
        <li><Provider id="custom" color="#a58b3c" name="Custom endpoint" note="Any compatible server" onClick={() => onConnect('custom')} /></li>
      </ul>
    </section>
  );
}

function Provider({ id, color, name, note, onClick }: { id: string; color: string; name: string; note?: string; onClick: () => void }) {
  return (
    <Button look="bare" className="flex w-full items-center gap-3 rounded-r-lg border-l-4 bg-surface px-4 py-3 text-left hover:bg-hover" style={{ borderColor: color }} onClick={onClick}>
      <Icon name={id} size={20} />
      <span className="font-semibold">{name}</span>
      <span className="ml-auto text-sm text-muted">{note}</span>
    </Button>
  );
}

function Ready({ onPrompt }: { onPrompt: (text: string) => void }) {
  return (
    <section className="mx-auto max-w-3xl pt-[12vh]">
      <h1 className="text-4xl leading-tight font-semibold tracking-tight">What do you want to ask?</h1>
      <ul className="mt-6 space-y-1">
        {STARTERS.map((s) => (
          <li key={s}><Button look="bare" className="-ml-3 rounded-lg px-3 py-2 text-left text-lg text-muted hover:bg-hover hover:text-ink" onClick={() => onPrompt(s)}>{s}</Button></li>
        ))}
      </ul>
    </section>
  );
}
