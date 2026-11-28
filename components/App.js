'use client';
import { useState } from 'react';
import { ArrowDown, AudioLines, FileText, Image as ImageIcon, ShieldCheck } from 'lucide-react';
import Batch from './Batch';
import ImageStudio from './ImageStudio';
import PdfStudio from './PdfStudio';
import { MEDIA_MODES } from '@/lib/modes';

const TABS = [
  { id: 'image', label: 'Immagini', icon: ImageIcon },
  { id: 'pdf', label: 'PDF', icon: FileText },
  { id: 'media', label: 'Audio e video', icon: AudioLines },
];

// Static example of what a result looks like, bar = size after / before.
const SAMPLE = [
  ['foto-vacanza.png', '207,4 KB', '59,4 KB', 71, 29],
  ['relazione.pdf', '3,2 MB', '1,1 MB', 66, 34],
  ['intervista.mov → mp3', '148,0 MB', '6,8 MB', 95, 5],
];

const Mark = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="10" cy="10" r="5.5" /><path d="M10 1v18M1 10h18" />
  </svg>
);

export default function App() {
  const [tab, setTab] = useState('image');
  return (
    <>
      <header className="top">
        <a className="logo" href="/"><Mark /> Morpha</a>
        <span className="top-note"><ShieldCheck size={16} /> Elaborazione sul tuo computer</span>
      </header>

      <main>
        <section className="hero">
          <div>
            <h1>Cambia formato e peso a immagini, PDF, audio e video</h1>
            <p className="lead">Compressione stile TinyJPG, dati EXIF, HEIC e QR code, dodici strumenti per i PDF, audio e video con FFmpeg. Immagini e PDF non lasciano mai il browser.</p>
            <a className="btn primary" href="#strumenti"><ArrowDown size={18} /> Scegli un file</a>
          </div>
          <div className="cut-card" aria-label="Esempio di risultato">
            <div className="cut-head"><span>Esempio</span><span>prima → dopo</span></div>
            {SAMPLE.map(([name, from, to, pct, bar]) => (
              <div className="cut-row" key={name}>
                <div className="cut-line"><span>{name}</span><span><b>{from} → {to}</b><em>−{pct}%</em></span></div>
                <div className="cut-bars"><i style={{ width: `${bar}%` }} /></div>
              </div>
            ))}
          </div>
        </section>

        <div id="strumenti">
          <nav className="tabs" aria-label="Categorie">
            {TABS.map((t) => (
              <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id} onClick={() => setTab(t.id)}>
                <t.icon size={16} /> {t.label}
              </button>
            ))}
          </nav>

          {tab === 'image' && <ImageStudio />}
          {tab === 'pdf' && <PdfStudio />}
          {tab === 'media' && <Batch key="media" modes={MEDIA_MODES} endpoint="/api/media" />}
        </div>
      </main>

      <footer>Immagini e PDF restano nel browser. Solo audio e video passano dal server (FFmpeg).</footer>
    </>
  );
}
