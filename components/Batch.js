'use client';
import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Download, Film, Loader2, Music, Package, Play, Trash2, X } from 'lucide-react';
import { fmtBytes, download, upload, zip } from '@/lib/util';
import { limitKind, sizeError } from '@/lib/limits';
import { Dropzone, NumberInput, Select, Seg } from './ui';

let nextId = 0;

// Generic "drop files, pick options, convert on the server" panel.
// modes: [{id, label, hint, accept, send, preview, icon, fields:[{key,label,options|number,default}]}]
export default function Batch({ modes, endpoint }) {
  const [modeId, setModeId] = useState(modes[0].id);
  const [values, setValues] = useState({});
  const [items, setItems] = useState([]);
  const [running, setRunning] = useState(false);
  const urls = useRef(new Map());
  const mode = modes.find((m) => m.id === modeId);
  const get = (f) => values[`${modeId}:${f.key}`] ?? f.default ?? '';

  useEffect(() => () => urls.current.forEach(URL.revokeObjectURL), []);

  const patch = (id, p) => setItems((all) => all.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const add = (files) =>
    setItems((all) => [
      ...all,
      ...files.map((file) => {
        const id = ++nextId;
        if (mode.preview === 'image') urls.current.set(id, URL.createObjectURL(file));
        return { id, file, status: 'idle' };
      }),
    ]);
  const remove = (id) => {
    URL.revokeObjectURL(urls.current.get(id));
    urls.current.delete(id);
    setItems((all) => all.filter((i) => i.id !== id));
  };
  const clear = () => items.forEach((i) => remove(i.id));
  const switchMode = (id) => {
    setModeId(id);
    setItems((all) => all.map(({ id, file }) => ({ id, file, status: 'idle' })));
  };

  async function convert(item) {
    patch(item.id, { status: 'run', progress: 0, error: null });
    const fields = Object.fromEntries(mode.fields.map((f) => [f.key, get(f)]));
    const tooBig = sizeError(limitKind(endpoint, mode.send), item.file.size);
    if (tooBig) return patch(item.id, { status: 'error', error: tooBig });
    try {
      const result = await upload(endpoint, { file: item.file, ...mode.send, ...fields }, (progress) => patch(item.id, { progress }));
      patch(item.id, { status: 'done', result });
    } catch (e) {
      patch(item.id, { status: 'error', error: e.message });
    }
  }

  async function convertAll() {
    setRunning(true);
    for (const item of items) if (item.status !== 'done') await convert(item);
    setRunning(false);
  }

  const done = items.filter((i) => i.status === 'done');
  const pending = items.length - done.length;
  const Icon = mode.icon;

  return (
    <div className="panel">
      <Seg label="Modalità" value={modeId} onChange={switchMode} options={modes.map((m) => [m.id, m.label, undefined, m.icon])} />
      <p className="mode-hint">{mode.hint}</p>

      <div className="fields">
        {mode.fields.map((f) =>
          f.options ? (
            <Select key={f.key} label={f.label} value={get(f)} onChange={(v) => setValues({ ...values, [`${modeId}:${f.key}`]: v })} options={f.options} />
          ) : (
            <NumberInput key={f.key} label={f.label} min={0} placeholder={f.placeholder} value={get(f)} onChange={(v) => setValues({ ...values, [`${modeId}:${f.key}`]: v })} />
          ),
        )}
      </div>

      <Dropzone accept={mode.accept} onFiles={add} icon={Icon} title={mode.drop} hint="Trascina qui i file oppure clicca per sceglierli" />

      {items.length > 0 && (
        <>
          <ul className="files">
            {items.map((i) => (
              <li key={i.id} className={`file ${i.status}`}>
                <div className="thumb">
                  {urls.current.get(i.id) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urls.current.get(i.id)} alt="" onError={(e) => (e.currentTarget.style.display = 'none')} />
                  ) : mode.icon === Film ? <Film size={22} /> : <Music size={22} />}
                </div>
                <div className="meta">
                  <span className="name" title={i.file.name}>{i.file.name}</span>
                  <span className="sub">
                    {fmtBytes(i.file.size)}
                    {i.status === 'run' && (i.progress < 1 ? ` · caricamento ${Math.round(i.progress * 100)}%` : ' · elaborazione…')}
                    {i.status === 'done' && (
                      <> → <b>{fmtBytes(i.result.blob.size)}</b>
                        <em className={`pill ${i.result.blob.size <= i.file.size ? 'good' : 'bad'}`}>
                          {i.result.blob.size <= i.file.size ? '−' : '+'}{Math.abs(Math.round((1 - i.result.blob.size / i.file.size) * 100))}%
                        </em>
                      </>
                    )}
                    {i.status === 'error' && <span className="err"> · <AlertCircle size={13} /> {i.error}</span>}
                  </span>
                  {i.status === 'run' && <div className={`bar ${i.progress >= 1 ? 'busy' : ''}`}><i style={{ width: `${(i.progress ?? 0) * 100}%` }} /></div>}
                </div>
                <div className="row-actions">
                  {i.status === 'run' && <Loader2 className="spin" size={18} />}
                  {i.status === 'done' && (
                    <button className="btn small" onClick={() => download(i.result.blob, i.result.name)} aria-label={`Scarica ${i.result.name}`}><Download size={15} /> {i.result.name.split('.').pop()}</button>
                  )}
                  {i.status !== 'run' && <button className="icon-btn" onClick={() => remove(i.id)} aria-label={`Rimuovi ${i.file.name}`}><X size={16} /></button>}
                </div>
              </li>
            ))}
          </ul>
          <div className="actions">
            <button className="btn primary" disabled={running || !pending} onClick={convertAll}>
              {running ? <Loader2 className="spin" size={18} /> : <Play size={18} />} {mode.cta} {pending > 1 ? `(${pending})` : ''}
            </button>
            {done.length > 1 && (
              <button className="btn" onClick={async () => download(await zip(done.map((i) => ({ name: i.result.name, blob: i.result.blob }))), 'morpha.zip')}>
                <Package size={18} /> Scarica tutto (ZIP)
              </button>
            )}
            <button className="btn ghost" disabled={running} onClick={clear}><Trash2 size={16} /> Svuota</button>
          </div>
        </>
      )}
    </div>
  );
}
