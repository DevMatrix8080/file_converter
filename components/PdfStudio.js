'use client';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Combine, Crop, Download, FileImage, FileOutput, Hash, Images, LayoutGrid,
  Loader2, Minimize2, Package, RotateCcw, RotateCw, Split, Stamp, Trash2, X, AlertCircle, Check,
} from 'lucide-react';
import * as pdf from '@/lib/pdf';
import { download, fmtBytes, zip } from '@/lib/util';
import { Dropzone, NumberInput, Select, Field } from './ui';

const PDF = '.pdf,application/pdf';
const IMG = 'image/*';

const TOOLS = [
  { id: 'merge', icon: Combine, name: 'Unisci PDF', desc: 'Combina più PDF in uno solo, nell’ordine che vuoi.', multi: true, accept: PDF, cta: 'Unisci PDF' },
  { id: 'split', icon: Split, name: 'Dividi PDF', desc: 'Separa per intervalli o in una pagina per file.', accept: PDF, cta: 'Dividi PDF' },
  { id: 'remove', icon: Trash2, name: 'Elimina pagine', desc: 'Clicca le pagine da togliere dall’anteprima.', accept: PDF, editor: true, cta: 'Elimina pagine' },
  { id: 'extract', icon: FileOutput, name: 'Estrai pagine', desc: 'Tieni solo le pagine che scegli.', accept: PDF, editor: true, cta: 'Estrai pagine' },
  { id: 'organize', icon: LayoutGrid, name: 'Organizza PDF', desc: 'Riordina, ruota ed elimina pagine.', accept: PDF, editor: true, cta: 'Salva PDF' },
  { id: 'rotate', icon: RotateCw, name: 'Ruota PDF', desc: 'Ruota tutte le pagine o una per una.', accept: PDF, editor: true, cta: 'Salva PDF' },
  { id: 'compress', icon: Minimize2, name: 'Comprimi PDF', desc: 'Riduci il peso: ottimizza o rasterizza.', accept: PDF, cta: 'Comprimi PDF' },
  { id: 'img2pdf', icon: FileImage, name: 'Immagini in PDF', desc: 'JPG, PNG, WebP… in un unico PDF.', multi: true, accept: IMG, cta: 'Crea PDF' },
  { id: 'pdf2img', icon: Images, name: 'PDF in immagini', desc: 'Ogni pagina in JPG o PNG ad alta risoluzione.', accept: PDF, cta: 'Converti in immagini' },
  { id: 'numbers', icon: Hash, name: 'Numeri di pagina', desc: 'Aggiungi la numerazione dove vuoi.', accept: PDF, cta: 'Aggiungi numeri' },
  { id: 'watermark', icon: Stamp, name: 'Filigrana', desc: 'Testo diagonale su ogni pagina.', accept: PDF, cta: 'Applica filigrana' },
  { id: 'crop', icon: Crop, name: 'Ritaglia PDF', desc: 'Taglia i margini di tutte le pagine.', accept: PDF, cta: 'Ritaglia PDF' },
];

export default function PdfStudio() {
  const [tool, setTool] = useState(null);
  if (tool) return <Workspace key={tool.id} tool={tool} onBack={() => setTool(null)} />;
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

const DEFAULTS = {
  split: { mode: 'ranges', ranges: '' },
  compress: { level: 'medium' },
  img2pdf: { size: 'a4', margin: 20 },
  pdf2img: { format: 'jpg', scale: 3 },
  numbers: { pos: 'bottom-center', start: 1, style: 'n', size: 11 },
  watermark: { text: 'RISERVATO', size: 80, opacity: 0.18, color: '#ff2d55', angle: 45 },
  crop: { top: 10, right: 10, bottom: 10, left: 10 },
};

function Workspace({ tool, onBack }) {
  const [files, setFiles] = useState([]);
  const [pages, setPages] = useState([]); // editor tools: [{index, thumb, rot, sel}]
  const [o, setO] = useState(DEFAULTS[tool.id] ?? {});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [total, setTotal] = useState(0);
  const [rangeText, setRangeText] = useState('');
  const set = (k) => (v) => setO((p) => ({ ...p, [k]: v }));
  const file = files[0];

  // load thumbnails (editor) or just the page count (split)
  useEffect(() => {
    if (!file || !(tool.editor || tool.id === 'split')) return;
    let dead = false;
    setPages([]);
    setTotal(0);
    setError('');
    (tool.editor
      ? pdf.thumbnails(file,
          (n) => !dead && (setTotal(n), setPages(Array.from({ length: n }, (_, index) => ({ index, thumb: null, rot: 0, sel: false })))),
          (i, thumb) => !dead && setPages((p) => p.map((x) => (x.index === i ? { ...x, thumb } : x))),
          () => dead)
      : pdf.pageCount(file).then((n) => !dead && setTotal(n))
    ).catch((e) => !dead && setError(friendly(e)));
    return () => { dead = true; };
  }, [file, tool]);

  const reset = () => { setResults(null); setError(''); };
  const addFiles = (list) => { reset(); setFiles((f) => (tool.multi ? [...f, ...list] : list)); };
  const move = (i, d) => setFiles((f) => { const c = [...f]; [c[i], c[i + d]] = [c[i + d], c[i]]; return c; });
  const editPage = (i, patch) => setPages((p) => p.map((x, k) => (k === i ? { ...x, ...(typeof patch === 'function' ? patch(x) : patch) } : x)));
  const movePage = (i, d) => setPages((p) => { const c = [...p]; [c[i], c[i + d]] = [c[i + d], c[i]]; return c; });

  function applyRange() {
    try {
      const idx = new Set(pdf.parseRanges(rangeText, total).flat());
      setPages((p) => p.map((x) => ({ ...x, sel: idx.has(x.index) })));
      setError('');
    } catch (e) { setError(e.message); }
  }

  const needs = tool.editor ? file && pages.length : tool.multi ? files.length > (tool.id === 'merge' ? 1 : 0) : file;

  async function run() {
    setBusy(true); reset(); setProgress(null);
    try {
      const outPages = (keep) => pages.filter(keep).map(({ index, rot }) => ({ index, rot }));
      const jobs = {
        merge: () => pdf.merge(files),
        split: () => pdf.split(file, o.mode, o.ranges),
        remove: () => pdf.buildFromPages(file, outPages((p) => !p.sel), 'ridotto'),
        extract: () => pdf.buildFromPages(file, outPages((p) => p.sel), 'estratto'),
        organize: () => pdf.buildFromPages(file, outPages((p) => !p.sel), 'organizzato'),
        rotate: () => pdf.buildFromPages(file, outPages((p) => !p.sel), 'ruotato'),
        compress: () => pdf.compress(file, o.level),
        img2pdf: () => pdf.imagesToPdf(files, { size: o.size, margin: +o.margin || 0 }),
        pdf2img: () => pdf.pdfToImages(file, { format: o.format, scale: +o.scale }, setProgress),
        numbers: () => pdf.pageNumbers(file, { pos: o.pos, start: +o.start || 1, style: o.style, size: +o.size || 11 }),
        watermark: () => { if (!o.text.trim()) throw new Error('Scrivi il testo della filigrana'); return pdf.watermark(file, { ...o, size: +o.size, opacity: +o.opacity, angle: +o.angle }); },
        crop: () => pdf.crop(file, { top: +o.top || 0, right: +o.right || 0, bottom: +o.bottom || 0, left: +o.left || 0 }),
      };
      setResults(await jobs[tool.id]());
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false); setProgress(null);
    }
  }

  const inSize = files.reduce((s, f) => s + f.size, 0);
  const rotateAll = (d) => setPages((p) => p.map((x) => ({ ...x, rot: (x.rot + d + 360) % 360 })));

  return (
    <div className="panel">
      <button className="back" onClick={onBack}><ArrowLeft size={16} /> Tutti gli strumenti</button>
      <h2 className="tool-title"><tool.icon size={20} strokeWidth={1.5} /> {tool.name}</h2>
      <p className="mode-hint">{tool.desc}</p>

      {(tool.multi || !file) && (
        <Dropzone accept={tool.accept} multiple={!!tool.multi} onFiles={addFiles} icon={tool.icon}
          title={tool.multi ? (files.length ? 'Aggiungi altri file' : 'Trascina qui i file') : 'Trascina qui il PDF'} hint="oppure clicca per sceglierli dal computer" />
      )}

      {files.length > 0 && (
        <ul className="files">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="file idle">
              <div className="thumb">{f.type.startsWith('image/') ? <ImgPreview file={f} /> : <span className="ext">PDF</span>}</div>
              <div className="meta"><span className="name" title={f.name}>{f.name}</span><span className="sub">{fmtBytes(f.size)}{tool.id === 'split' && total ? ` · ${total} pagine` : ''}</span></div>
              <div className="row-actions">
                {tool.multi && <>
                  <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Sposta su"><ArrowUp size={16} /></button>
                  <button className="icon-btn" disabled={i === files.length - 1} onClick={() => move(i, 1)} aria-label="Sposta giù"><ArrowDown size={16} /></button>
                </>}
                <button className="icon-btn" onClick={() => { setFiles(files.filter((_, k) => k !== i)); setPages([]); reset(); }} aria-label={`Rimuovi ${f.name}`}><X size={16} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {tool.editor && file && (
        <>
          <div className="editor-bar">
            {(tool.id === 'remove' || tool.id === 'extract') && (
              <>
                <input aria-label="Pagine" placeholder={`Pagine, es. 1-3, 7, 10-${total || 'N'}`} value={rangeText} onChange={(e) => setRangeText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && applyRange()} />
                <button className="btn small" onClick={applyRange}>Seleziona</button>
                <button className="btn small ghost" onClick={() => setPages((p) => p.map((x) => ({ ...x, sel: !x.sel })))}>Inverti</button>
              </>
            )}
            {(tool.id === 'rotate' || tool.id === 'organize') && (
              <>
                <button className="btn small" onClick={() => rotateAll(-90)}><RotateCcw size={15} /> Tutte −90°</button>
                <button className="btn small" onClick={() => rotateAll(90)}><RotateCw size={15} /> Tutte +90°</button>
              </>
            )}
            <span className="count">{pages.filter((p) => p.sel).length} {tool.id === 'extract' ? 'da tenere' : 'da eliminare'} · {total} totali</span>
          </div>
          <div className="pages">
            {pages.map((p, i) => (
              <div key={p.index} className={`page ${p.sel ? (tool.id === 'extract' ? 'keep' : 'drop-page') : ''}`}>
                <button className="page-face" onClick={() => tool.id !== 'rotate' && editPage(i, { sel: !p.sel })} aria-pressed={p.sel} aria-label={`Pagina ${p.index + 1}`}>
                  {p.thumb ? <img src={p.thumb} alt="" style={{ transform: `rotate(${p.rot}deg) scale(${p.rot % 180 ? 0.72 : 1})` }} /> : <Loader2 className="spin" size={20} />}
                  {p.sel && <span className="mark">{tool.id === 'extract' ? <Check size={14} /> : <X size={14} />}</span>}
                </button>
                <div className="page-bar">
                  <span>{p.index + 1}</span>
                  {(tool.id === 'organize' || tool.id === 'rotate') && <button className="icon-btn" onClick={() => editPage(i, (x) => ({ rot: (x.rot + 90) % 360 }))} aria-label="Ruota pagina"><RotateCw size={14} /></button>}
                  {tool.id === 'organize' && <>
                    <button className="icon-btn" disabled={i === 0} onClick={() => movePage(i, -1)} aria-label="Sposta a sinistra"><ArrowLeft size={14} /></button>
                    <button className="icon-btn" disabled={i === pages.length - 1} onClick={() => movePage(i, 1)} aria-label="Sposta a destra"><ArrowRight size={14} /></button>
                    <button className="icon-btn" onClick={() => editPage(i, { sel: !p.sel })} aria-label="Elimina pagina"><Trash2 size={14} /></button>
                  </>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {file && <Options id={tool.id} o={o} set={set} total={total} />}

      {error && <p className="alert" role="alert"><AlertCircle size={16} /> {error}</p>}

      <div className="actions">
        <button className="btn primary" disabled={busy || !needs} onClick={run}>
          {busy ? <Loader2 className="spin" size={18} /> : <ArrowRight size={18} />} {busy && progress != null ? `${Math.round(progress * 100)}%` : tool.cta}
        </button>
      </div>

      {results && (
        <div className="result">
          <h3>Risultato</h3>
          <ul className="files">
            {results.slice(0, 50).map((r) => (
              <li key={r.name} className="file done">
                <div className="thumb"><span className="ext">{r.name.split('.').pop().toUpperCase()}</span></div>
                <div className="meta"><span className="name">{r.name}</span>
                  <span className="sub">{fmtBytes(r.blob.size)}
                    {results.length === 1 && tool.id === 'compress' && <em className={`pill ${r.blob.size <= inSize ? 'good' : 'bad'}`}>{r.blob.size <= inSize ? '−' : '+'}{Math.abs(Math.round((1 - r.blob.size / inSize) * 100))}%</em>}
                  </span>{r.note && <span className="sub">{r.note}</span>}</div>
                <button className="btn small" onClick={() => download(r.blob, r.name)}><Download size={15} /> Scarica</button>
              </li>
            ))}
          </ul>
          {results.length > 50 && <p className="mode-hint">Mostrati i primi 50 file: lo ZIP li contiene tutti.</p>}
          {results.length > 1 && (
            <button className="btn primary" onClick={async () => download(await zip(results), `${tool.id}.zip`)}><Package size={18} /> Scarica tutto (ZIP)</button>
          )}
        </div>
      )}
    </div>
  );
}

function ImgPreview({ file }) {
  const [src, setSrc] = useState('');
  useEffect(() => { const u = URL.createObjectURL(file); setSrc(u); return () => URL.revokeObjectURL(u); }, [file]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" /> : null;
}

const friendly = (e) =>
  /encrypt/i.test(e.message) ? 'PDF protetto da password: non supportato.' : /Invalid PDF|No PDF header|bad XRef/i.test(e.message) ? 'Il file non è un PDF valido.' : e.message || String(e);

function Options({ id, o, set, total }) {
  const num = (k, label, extra) => <NumberInput key={k} label={label} value={o[k]} onChange={set(k)} {...extra} />;
  switch (id) {
    case 'split':
      return (
        <div className="fields">
          <Select label="Come dividere" value={o.mode} onChange={set('mode')} options={[['ranges', 'Per intervalli'], ['every', 'Una pagina per file']]} />
          {o.mode === 'ranges' && (
            <Field label={`Intervalli (separati da virgola)${total ? ` · ${total} pagine` : ''}`} wide>
              {(i) => <input id={i} placeholder="1-3, 4-6, 7-" value={o.ranges} onChange={(e) => set('ranges')(e.target.value)} />}
            </Field>
          )}
        </div>
      );
    case 'compress':
      return (
        <div className="fields">
          <Select label="Livello" value={o.level} onChange={set('level')} options={[
            ['light', 'Leggero · senza perdita, il testo resta selezionabile'],
            ['medium', 'Medio · pagine come JPG a 144 dpi (testo non selezionabile)'],
            ['strong', 'Forte · pagine come JPG a 86 dpi (testo non selezionabile)'],
          ]} />
        </div>
      );
    case 'img2pdf':
      return (
        <div className="fields">
          <Select label="Formato pagina" value={o.size} onChange={set('size')} options={[['a4', 'A4 (orientamento automatico)'], ['fit', 'Come l’immagine']]} />
          {o.size === 'a4' && num('margin', 'Margine (pt)', { min: 0, max: 100 })}
        </div>
      );
    case 'pdf2img':
      return (
        <div className="fields">
          <Select label="Formato" value={o.format} onChange={set('format')} options={[['jpg', 'JPG (qualità 95)'], ['png', 'PNG (senza perdita)']]} />
          <Select label="Risoluzione" value={o.scale} onChange={set('scale')} options={[[2, 'Standard · 144 dpi'], [3, 'Alta · 216 dpi'], [4, 'Massima · 288 dpi']]} />
        </div>
      );
    case 'numbers':
      return (
        <div className="fields">
          <Select label="Posizione" value={o.pos} onChange={set('pos')} options={[['bottom-center', 'In basso al centro'], ['bottom-right', 'In basso a destra'], ['bottom-left', 'In basso a sinistra'], ['top-center', 'In alto al centro'], ['top-right', 'In alto a destra'], ['top-left', 'In alto a sinistra']]} />
          <Select label="Stile" value={o.style} onChange={set('style')} options={[['n', '1'], ['of', '1 / 10'], ['page', 'Pagina 1 di 10']]} />
          {num('start', 'Inizia da', { min: 1 })}
          {num('size', 'Dimensione (pt)', { min: 6, max: 40 })}
        </div>
      );
    case 'watermark':
      return (
        <div className="fields">
          <Field label="Testo" wide>{(i) => <input id={i} value={o.text} onChange={(e) => set('text')(e.target.value)} maxLength={60} />}</Field>
          {num('size', 'Dimensione (pt)', { min: 10, max: 300 })}
          {num('opacity', 'Opacità (0-1)', { min: 0.02, max: 1, step: 0.02 })}
          {num('angle', 'Rotazione (°)', { min: -180, max: 180 })}
          <Field label="Colore">{(i) => <input id={i} type="color" value={o.color} onChange={(e) => set('color')(e.target.value)} />}</Field>
        </div>
      );
    case 'crop':
      return (
        <div className="fields">
          {num('top', 'Sopra (mm)', { min: 0 })}{num('right', 'Destra (mm)', { min: 0 })}{num('bottom', 'Sotto (mm)', { min: 0 })}{num('left', 'Sinistra (mm)', { min: 0 })}
        </div>
      );
    default:
      return null;
  }
}
