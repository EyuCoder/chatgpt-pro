import { useLiveQuery } from 'dexie-react-hooks';
import { Menu } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './components/Icon';
import { Composer } from './components/Composer';
import { Keys } from './components/Keys';
import { MAX_MODELS, ModelPicker } from './components/ModelPicker';
import { Sidebar } from './components/Sidebar';
import { TurnView } from './components/TurnView';
import { connections, reloadConnections } from './lib/connections';
import { db, type ModelRef } from './lib/db';
import { send, stop, turnsOf } from './lib/engine';
import { useAnyLive } from './lib/live';
import { LOCAL_SERVERS, PRESETS } from './lib/presets';
import { createStore, readJSON } from './lib/store';

const LINEUP_KEY = 'omnichat.lineup';
/** The last lineup used, so a new chat starts with it. */
const lastLineup = createStore<ModelRef[]>(readJSON(localStorage, LINEUP_KEY, []));

/** Lineups changed in this tab. Shown at once, without waiting for the database. */
const changedLineups = createStore<Record<string, ModelRef[]>>({});

const chatFromHash = () => location.hash.slice(1) || null;

const STARTERS = [
  'Explain recursion with a short Python example',
  'Plan a three-day trip to Addis Ababa',
  'What are the strongest arguments for and against a four-day week?',
];

export function App() {
  const [chatId, setChatId] = useState(chatFromHash);
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  const [keys, setKeys] = useState<{ start?: string } | null>(null);
  const [menu, setMenu] = useState(false);
  const [problem, setProblem] = useState('');
  const connected = connections.use();
  const fallback = lastLineup.use();
  const changed = changedLineups.use();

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
    const [chat, turns, answers] = await Promise.all([db.chats.get(chatId), turnsOf(chatId), db.answers.where('chatId').equals(chatId).toArray()]);
    return { chatId, chat, turns, answers: answers.sort((a, b) => a.order - b.order) };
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

  const open = (id: string | null) => {
    location.hash = id ?? '';
    setChatId(id);
    setMenu(false);
    setProblem('');
  };

  const answerIds = current?.answers.map((a) => a.id) ?? [];
  const busy = useAnyLive(answerIds);

  const submit = async (prompt = text) => {
    setProblem('');
    try {
      const id = await send(current?.chat ? chatId : null, prompt.trim(), lineup);
      setText('');
      if (id !== chatId) open(id);
    } catch (error) {
      setProblem(`Couldn't save your message in this browser. ${(error as Error).message}`);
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
    <div className="flex h-dvh">
      <Sidebar chatId={chatId} open={menu} onOpen={open} onClose={() => setMenu(false)} onKeys={() => { setMenu(false); setKeys({}); }} />
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 px-3 py-2 md:hidden">
          <button className="btn-quiet" aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={20} /></button>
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
              <TurnView key={t.id} turn={t} answers={current.answers.filter((a) => a.turnId === t.id)} lineup={lineup} isLast={i === current.turns.length - 1} />
            ))}
            {!chatId && (connected.length ? <Ready onPrompt={setText} /> : <Welcome onConnect={(start) => setKeys({ start })} />)}
            {current && !current.chat && <p className="text-center text-muted">This chat isn't on this device. Start a new one below.</p>}
          </div>
        </div>
        {problem && <p role="alert" className="mx-auto max-w-3xl px-4 pb-2 text-danger">{problem}</p>}
        <Composer
          text={text}
          setText={setText}
          lineup={lineup}
          setLineup={setLineup}
          busy={busy}
          onSend={() => void submit()}
          onStop={() => answerIds.forEach(stop)}
          onPick={() => (connected.length ? setPicking(true) : setKeys({}))}
        />
      </main>
      {picking && <ModelPicker lineup={lineup} onChange={setLineup} onClose={() => setPicking(false)} onAddKey={() => { setPicking(false); setKeys({}); }} />}
      {keys && <Keys start={keys.start} onClose={() => { setKeys(null); if (!lineup.length && connections.get().length) setPicking(true); }} />}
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
    <button className="flex w-full items-center gap-3 rounded-r-lg border-l-4 bg-surface px-4 py-3 text-left hover:bg-hover" style={{ borderColor: color }} onClick={onClick}>
      <Icon name={id} size={20} />
      <span className="font-semibold">{name}</span>
      <span className="ml-auto text-sm text-muted">{note}</span>
    </button>
  );
}

function Ready({ onPrompt }: { onPrompt: (text: string) => void }) {
  return (
    <section className="mx-auto max-w-3xl pt-[12vh]">
      <h1 className="text-4xl leading-tight font-semibold tracking-tight">What do you want to ask?</h1>
      <ul className="mt-6 space-y-1">
        {STARTERS.map((s) => (
          <li key={s}><button className="-ml-3 rounded-lg px-3 py-2 text-left text-lg text-muted hover:bg-hover hover:text-ink" onClick={() => onPrompt(s)}>{s}</button></li>
        ))}
      </ul>
    </section>
  );
}
