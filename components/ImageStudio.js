'use client';
import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Download, EyeOff, FileImage, Loader2, Minimize2, Package, Play, QrCode, Trash2, X } from 'lucide-react';
import { compressImage, convertHeic, stripMetadata } from '@/lib/image';
import { download, fmtBytes, zip } from '@/lib/util';
import { Dropzone, Field, NumberInput, Select } from './ui';

const TOOLS = [
  {
    id: 'compress', icon: Minimize2, name: 'Comprimi immagini',
    desc: 'Qualità da TinyJPG: MozJPEG per i JPG, quantizzazione imagequant per i PNG. File molto più leggeri, differenza invisibile.',
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp', cta: 'Comprimi',
    run: (f, o) => compressImage(f, { level: o.level, maxWidth: +o.maxWidth || 0 }),
    defaults: { level: 'balanced', maxWidth: '' },
  },
  {
    id: 'exif', icon: EyeOff, name: 'Rimuovi dati EXIF',
    desc: 'Toglie posizione GPS, modello del telefono, date e altri metadati. Pixel identici e nessun limite di dimensione.',
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp', cta: 'Rimuovi metadati',
    run: (f) => stripMetadata(f), defaults: {},
  },
  {
    id: 'heic', icon: FileImage, name: 'Da HEIC a JPG/PNG',
    desc: 'Converte le foto di iPhone (HEIC/HEIF) in un formato che si apre ovunque.',
    accept: '.heic,.heif,image/heic,image/heif', cta: 'Converti',
    run: (f, o) => convertHeic(f, { format: o.format, quality: +o.quality || 92 }),
    defaults: { format: 'jpeg', quality: 92 },
  },
  { id: 'qr', icon: QrCode, name: 'Generatore QR code', desc: 'Crea il QR code di un sito o di un testo, in PNG o SVG.', qr: true },
];

export default function ImageStudio() {
  const [tool, setTool] = useState(null);
  if (tool) return tool.qr ? <Qr onBack={() => setTool(null)} /> : <Workspace key={tool.id} tool={tool} onBack={() => setTool(null)} />;
  return (
    <div className="tools">
      {TOOLS.map((t) => (
        <button key={t.id} className="tool" onClick={() => setTool(t)}>
          <span className="tool-icon"><t.icon size={20} strokeWidth={1.5} /></span>
          <strong>{t.name}</strong>
          <small>{t.desc}</small>
        </button>
      ))}
    </div>
  );
}

let nextId = 0;

function Workspace({ tool, onBack }) {
  const [items, setItems] = useState([]);
  const [o, setO] = useState(tool.defaults);
  const [running, setRunning] = useState(false);
  const set = (k) => (v) => setO((x) => ({ ...x, [k]: v }));
  const patch = (id, p) => setItems((all) => all.map((i) => (i.id === id ? { ...i, ...p } : i)));

  const add = (files) => setItems((all) => [...all, ...files.map((file) => ({ id: ++nextId, file, status: 'idle' }))]);

  async function runAll() {
    setRunning(true);
    for (const item of items) {
      if (item.status === 'done') continue;
      patch(item.id, { status: 'run', error: null });
      try {
        const r = await tool.run(item.file, o);
        patch(item.id, { status: 'done', results: Array.isArray(r) ? r : [r] });
      } catch (e) {
        patch(item.id, { status: 'error', error: e?.message || String(e) });
      }
    }
    setRunning(false);
  }

  const done = items.filter((i) => i.status === 'done');
  const all = done.flatMap((i) => i.results);
  const pending = items.length - done.length;

  return (
    <div className="panel">
      <button className="back" onClick={onBack}><ArrowLeft size={16} /> Tutti gli strumenti</button>
      <h2 className="tool-title"><tool.icon size={20} strokeWidth={1.5} /> {tool.name}</h2>
      <p className="mode-hint">{tool.desc}</p>

      {tool.id === 'compress' && (
        <div className="fields">
          <Select label="Livello" value={o.level} onChange={set('level')} options={[['light', 'Leggero (qualità alta)'], ['balanced', 'Bilanciato (consigliato)'], ['strong', 'Forte (file più piccoli)']]} />
          <NumberInput label="Larghezza massima (px)" min={0} placeholder="Originale" value={o.maxWidth} onChange={set('maxWidth')} />
        </div>
      )}
      {tool.id === 'heic' && (
        <div className="fields">
          <Select label="Formato di uscita" value={o.format} onChange={set('format')} options={[['jpeg', 'JPG'], ['png', 'PNG']]} />
          {o.format === 'jpeg' && <NumberInput label="Qualità JPG (1-100)" min={1} max={100} value={o.quality} onChange={set('quality')} />}
        </div>
      )}

      <Dropzone accept={tool.accept} onFiles={add} icon={tool.icon} title="Trascina qui le immagini" hint="oppure clicca per sceglierle dal computer" />

      {items.length > 0 && (
        <>
          <ul className="files">
            {items.map((i) => (
              <li key={i.id} className={`file ${i.status}`}>
                <div className="thumb"><span className="ext">{i.file.name.split('.').pop().toUpperCase().slice(0, 4)}</span></div>
                <div className="meta">
                  <span className="name" title={i.file.name}>{i.file.name}</span>
                  <span className="sub">
                    {fmtBytes(i.file.size)}
                    {i.status === 'done' && i.results.length === 1 && (
                      <>
                        {' → '}<b>{fmtBytes(i.results[0].blob.size)}</b>
                        {tool.id === 'compress' && (
                          <em className={`pill ${i.results[0].blob.size <= i.file.size ? 'good' : 'bad'}`}>
                            {i.results[0].blob.size <= i.file.size ? '−' : '+'}{Math.abs(Math.round((1 - i.results[0].blob.size / i.file.size) * 100))}%
                          </em>
                        )}
                      </>
                    )}
                    {i.status === 'error' && <span className="err"> · <AlertCircle size={13} /> {i.error}</span>}
                  </span>
                  {i.status === 'done' && i.results[0].note && <span className="sub">{i.results[0].note}</span>}
                </div>
                <div className="row-actions">
                  {i.status === 'run' && <Loader2 className="spin" size={18} />}
                  {i.status === 'done' && i.results.map((r) => (
                    <button key={r.name} className="btn small" onClick={() => download(r.blob, r.name)} aria-label={`Scarica ${r.name}`}><Download size={15} /> {i.results.length > 1 ? r.name : r.name.split('.').pop()}</button>
                  ))}
                  {i.status !== 'run' && <button className="icon-btn" onClick={() => setItems((a) => a.filter((x) => x.id !== i.id))} aria-label={`Rimuovi ${i.file.name}`}><X size={16} /></button>}
                </div>
              </li>
            ))}
          </ul>
          <div className="actions">
            {pending > 0 && (
              <button className="btn primary" disabled={running} onClick={runAll}>
                {running ? <Loader2 className="spin" size={18} /> : <Play size={18} />} {tool.cta} {pending > 1 ? `(${pending})` : ''}
              </button>
            )}
            {all.length > 1 && (
              <button className="btn" onClick={async () => download(await zip(all), `${tool.id}.zip`)}><Package size={18} /> Scarica tutto (ZIP)</button>
            )}
            <button className="btn ghost" disabled={running} onClick={() => setItems([])}><Trash2 size={16} /> Svuota</button>
          </div>
        </>
      )}
    </div>
  );
}

// ---------- QR code ----------
const withScheme = (t) => (/^[a-z][a-z0-9+.-]*:/i.test(t) || !/^[\w-]+(\.[\w-]+)+(\/|$|\?)/.test(t) ? t : `https://${t}`);

function Qr({ onBack }) {
  const [text, setText] = useState('');
  const [size, setSize] = useState(512);
  const [ec, setEc] = useState('M');
  const [fg, setFg] = useState('#000000');
  const [bg, setBg] = useState('#ffffff');
  const [error, setError] = useState('');
  const canvas = useRef(null);
  const value = withScheme(text.trim());

  useEffect(() => {
    if (!value || !canvas.current) return;
    let live = true;
    import('qrcode').then(({ default: QR }) =>
      QR.toCanvas(canvas.current, value, { width: Math.min(Math.max(+size || 512, 128), 2048), margin: 2, errorCorrectionLevel: ec, color: { dark: fg, light: bg } }),
    ).then(() => live && setError('')).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [value, size, ec, fg, bg]);

  const png = () => canvas.current.toBlob((b) => download(b, 'qrcode.png'), 'image/png');
  const svg = async () => {
    const { default: QR } = await import('qrcode');
    const s = await QR.toString(value, { type: 'svg', margin: 2, errorCorrectionLevel: ec, color: { dark: fg, light: bg } });
    download(new Blob([s], { type: 'image/svg+xml' }), 'qrcode.svg');
  };

  return (
    <div className="panel">
      <button className="back" onClick={onBack}><ArrowLeft size={16} /> Tutti gli strumenti</button>
      <h2 className="tool-title"><QrCode size={20} strokeWidth={1.5} /> Generatore QR code</h2>
      <p className="mode-hint">Scrivi l’indirizzo del sito (o qualsiasi testo). Il QR si crea subito, nel tuo browser.</p>

      <div className="fields">
        <Field label="Indirizzo o testo" wide>
          {(id) => <input id={id} placeholder="https://esempio.it" value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
        <NumberInput label="Dimensione PNG (px)" min={128} max={2048} value={size} onChange={setSize} />
        <Select label="Correzione errori" value={ec} onChange={setEc} options={[['L', 'Bassa (QR più semplice)'], ['M', 'Media'], ['Q', 'Alta'], ['H', 'Massima (con logo sopra)']]} />
        <Field label="Colore">{(id) => <input id={id} type="color" value={fg} onChange={(e) => setFg(e.target.value)} />}</Field>
        <Field label="Sfondo">{(id) => <input id={id} type="color" value={bg} onChange={(e) => setBg(e.target.value)} />}</Field>
      </div>

      {error && <p className="alert" role="alert"><AlertCircle size={16} /> {error}</p>}
      {value ? (
        <div className="qr-box">
          <canvas ref={canvas} aria-label="QR code" />
          <div className="actions">
            <button className="btn primary" onClick={png}><Download size={18} /> Scarica PNG</button>
            <button className="btn" onClick={svg}><Download size={18} /> Scarica SVG</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
