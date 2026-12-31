import { ExternalLink } from 'lucide-react';
import { useState, type ComponentProps, type FormEvent } from 'react';
import { connections, fromPreset, normalizeBaseURL, removeConnection, saveConnection, type Connection } from '../lib/connections';
import { newId } from '../lib/db';
import { explainError } from '../lib/errors';
import { instructions, saveInstructions } from '../lib/instructions';
import { cacheModels, fetchModels, isRetired, modelLists } from '../lib/models';
import { LOCAL_SERVERS, PRESETS, presetById, type Preset } from '../lib/presets';
import { Dialog } from './Dialog';
import { connectionIcon, Icon } from './Icon';

export function Keys({ start, onClose }: { start?: string; onClose: () => void }) {
  const list = connections.use();
  const [editing, setEditing] = useState<string | undefined>(start);
  const [note, setNote] = useState(instructions.get());
  const unused = PRESETS.filter((p) => !list.some((c) => c.id === p.id));

  return (
    <Dialog title="Keys and settings" onClose={onClose}>
      <div className="space-y-6 overflow-y-auto px-5 pb-6">
        <p className="text-sm text-muted">
          Keys stay in this browser and go only to the provider they belong to. OmniChat has no server. On a shared
          computer, turn off “Remember”. Setting a spending limit with each provider is a good idea.
        </p>

        {list.length > 0 && (
          <section>
            <h3 className="mb-2 font-semibold">Connected</h3>
            <ul className="divide-y divide-line">
              {list.map((c) => (
                <Connected key={c.id} connection={c} editing={editing === c.id} setEditing={setEditing} />
              ))}
            </ul>
          </section>
        )}

        <section>
          <h3 className="mb-2 font-semibold">Add a provider</h3>
          <ul className="divide-y divide-line">
            {unused.map((p) => (
              <li key={p.id} className="py-1">
                <Row icon={p.id} name={p.name} detail={p.note} onClick={() => setEditing(editing === p.id ? undefined : p.id)} />
                {editing === p.id && <KeyForm preset={p} onDone={() => setEditing(undefined)} />}
              </li>
            ))}
            {LOCAL_SERVERS.filter((s) => !list.some((c) => c.baseURL === s.baseURL)).map((s) => (
              <li key={s.id} className="py-1">
                <Row icon={s.id} name={s.name} detail={s.note} onClick={() => setEditing(editing === s.id ? undefined : s.id)} />
                {editing === s.id && <CustomForm start={s} onDone={() => setEditing(undefined)} />}
              </li>
            ))}
            <li className="py-1">
              <Row icon="custom" name="Custom endpoint" detail="Any OpenAI-compatible server" onClick={() => setEditing(editing === 'custom' ? undefined : 'custom')} />
              {editing === 'custom' && <CustomForm onDone={() => setEditing(undefined)} />}
            </li>
          </ul>
        </section>

        <section>
          <label className="font-semibold" htmlFor="instructions">Instructions for every model</label>
          <p className="mb-2 text-sm text-muted">Sent with each message. Leave empty to use each model as it comes.</p>
          <textarea id="instructions" className="field min-h-24" value={note} placeholder="For example: Keep answers short and use metric units." onChange={(e) => { setNote(e.target.value); saveInstructions(e.target.value); }} />
        </section>
      </div>
    </Dialog>
  );
}

function Row({ icon, name, detail, onClick }: { icon: string; name: string; detail?: string; onClick: () => void }) {
  return (
    <button className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-hover" onClick={onClick}>
      <Icon name={icon} />
      <span className="font-medium">{name}</span>
      <span className="ml-auto text-right text-sm text-muted">{detail}</span>
    </button>
  );
}

function Connected({ connection: c, editing, setEditing }: { connection: Connection; editing: boolean; setEditing: (id?: string) => void }) {
  const count = modelLists.use()[c.id]?.models.filter((m) => !isRetired(m)).length ?? 0;
  const [status, setStatus] = useState('');
  const preset = presetById(c.presetId);

  const refresh = async () => {
    setStatus('Refreshing…');
    try {
      const models = await fetchModels(c);
      cacheModels(c.id, models);
      setStatus('');
    } catch (error) {
      setStatus(explainError(error, c.name));
    }
  };

  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2">
        <Icon name={connectionIcon(c)} />
        <span className="font-medium">{c.name}</span>
        <span className="text-sm text-muted">
          {count === 1 ? '1 model' : `${count} models`}{!c.remember && ', until this tab closes'}
        </span>
        <span className="ml-auto flex">
          <button className="btn-quiet" onClick={refresh}>Refresh</button>
          <button className="btn-quiet" onClick={() => setEditing(editing ? undefined : c.id)}>Change</button>
          <button className="btn-quiet hover:text-danger" onClick={() => removeConnection(c.id)}>Remove</button>
        </span>
      </div>
      {status && <p role="status" className="px-2 pt-1 text-sm text-muted">{status}</p>}
      {editing && (preset
        ? <KeyForm preset={preset} remember={c.remember} onDone={() => setEditing(undefined)} />
        : <CustomForm existing={c} onDone={() => setEditing(undefined)} />)}
    </li>
  );
}

function Remember({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 accent-[var(--frame)]" checked={value} onChange={(e) => onChange(e.target.checked)} />
      Remember on this device
    </label>
  );
}

/**
 * Masks a key without type="password", which makes browsers offer to save it as a login
 * (and sync it to the user's account). The data attributes tell password managers to skip it.
 */
function SecretInput(props: ComponentProps<'input'>) {
  return (
    <input
      {...props}
      type="text"
      className="field secret"
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="none"
      spellCheck={false}
      data-1p-ignore
      data-lpignore="true"
      data-bwignore
    />
  );
}

function KeyForm({ preset, remember: initial = true, onDone }: { preset: Preset; remember?: boolean; onDone: () => void }) {
  const [key, setKey] = useState('');
  const [remember, setRemember] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const connection = fromPreset(preset.id, key, remember);
    try {
      const models = await fetchModels(connection);
      saveConnection(connection);
      cacheModels(connection.id, models);
      onDone();
    } catch (err) {
      setError(explainError(err, preset.name));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 px-2 pt-2 pb-3">
      <SecretInput autoFocus data-autofocus aria-label={`${preset.name} key`} placeholder={`Paste your ${preset.name} key`} value={key} onChange={(e) => setKey(e.target.value)} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Remember value={remember} onChange={setRemember} />
        <a className="inline-flex items-center gap-1 text-sm underline underline-offset-2" href={preset.keyUrl} target="_blank" rel="noreferrer">
          Get a key <ExternalLink size={13} />
        </a>
        <button className="btn-main ml-auto" disabled={!key.trim() || busy}>{busy ? 'Checking…' : 'Save key'}</button>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </form>
  );
}

function CustomForm({ existing, start, onDone }: { existing?: Connection; start?: { name: string; baseURL: string }; onDone: () => void }) {
  const [name, setName] = useState(existing?.name ?? start?.name ?? '');
  const [url, setUrl] = useState(existing?.baseURL ?? start?.baseURL ?? '');
  const [key, setKey] = useState('');
  const [remember, setRemember] = useState(existing?.remember ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unlisted, setUnlisted] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    let connection: Connection;
    try {
      const baseURL = normalizeBaseURL(url);
      // Never carry a saved key over to a different address.
      const kept = existing && existing.baseURL === baseURL ? existing.apiKey : '';
      connection = { id: existing?.id ?? `custom-${newId()}`, presetId: 'custom', name: name.trim(), kind: 'compatible', baseURL, apiKey: key.trim() || kept, remember };
    } catch (err) {
      setError((err as Error).message);
      return;
    }
    setBusy(true);
    try {
      cacheModels(connection.id, await fetchModels(connection));
    } catch (err) {
      if (!unlisted) {
        setError(`${explainError(err, connection.name)} If this server doesn't list its models, save it anyway and type a model name when you pick one.`);
        setUnlisted(true);
        setBusy(false);
        return;
      }
      cacheModels(connection.id, []);
    }
    saveConnection(connection);
    onDone();
  };

  return (
    <form onSubmit={submit} className="space-y-3 px-2 pt-2 pb-3">
      <input className="field" aria-label="Name" placeholder="Name, such as Ollama" value={name} onChange={(e) => setName(e.target.value)} autoFocus data-autofocus />
      <input className="field" aria-label="Address" placeholder="http://localhost:11434/v1" inputMode="url" value={url} onChange={(e) => { setUrl(e.target.value); setUnlisted(false); }} />
      <SecretInput aria-label="Key" placeholder={existing?.apiKey ? 'Leave empty to keep the saved key' : 'Key, if it needs one'} value={key} onChange={(e) => setKey(e.target.value)} />
      {/* Ollama already allows pages served from this computer. */}
      {!['localhost', '127.0.0.1'].includes(location.hostname) && (
        <p className="text-sm text-muted">The server must allow requests from this site. For Ollama, set OLLAMA_ORIGINS to {location.origin} and restart it.</p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Remember value={remember} onChange={setRemember} />
        <button className="btn-main ml-auto" disabled={!name.trim() || !url.trim() || busy}>{busy ? 'Checking…' : unlisted ? 'Save anyway' : 'Save endpoint'}</button>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </form>
  );
}
