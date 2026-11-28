import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

const bytesOf = async (f) => new Uint8Array(await f.arrayBuffer());
const load = async (f) => PDFDocument.load(await bytesOf(f));
const blobOf = (bytes) => new Blob([bytes], { type: 'application/pdf' });
const base = (f) => f.name.replace(/\.[^.]+$/, '');

let pdfjsLib;
async function pdfjs() {
  if (!pdfjsLib) {
    pdfjsLib = await import('pdfjs-dist'); // dynamic: top-level import breaks SSR (DOMMatrix)
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
  return pdfjsLib;
}

export async function openPdf(file) {
  const lib = await pdfjs();
  return lib.getDocument({ data: await bytesOf(file) }).promise;
}

async function renderPage(doc, n, scale) {
  const page = await doc.getPage(n);
  const viewport = page.getViewport({ scale });
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(viewport.width), height: Math.ceil(viewport.height) });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  return { canvas, width: viewport.width / scale, height: viewport.height / scale };
}

const toBlob = (canvas, type, q) => new Promise((r) => canvas.toBlob(r, type, q));

// Thumbnails for the page editor: calls onThumb(index, dataUrl) as each one is ready.
export async function thumbnails(file, onCount, onThumb, isCancelled) {
  const doc = await openPdf(file);
  onCount(doc.numPages);
  for (let i = 1; i <= doc.numPages; i++) {
    if (isCancelled()) break;
    const first = await doc.getPage(i);
    const { canvas } = await renderPage(doc, i, 220 / first.getViewport({ scale: 1 }).width);
    onThumb(i - 1, canvas.toDataURL('image/jpeg', 0.7));
  }
  return doc.numPages;
}

export async function pageCount(file) {
  return (await load(file)).getPageCount();
}

/* ---------- operations: each returns [{name, blob}] ---------- */

export async function merge(files) {
  const out = await PDFDocument.create();
  for (const f of files) {
    const src = await load(f);
    (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
  }
  return [{ name: 'unito.pdf', blob: blobOf(await out.save()) }];
}

// "1-3, 5, 8-" -> [[0,1,2],[4],[7..last]]. Throws on bad input.
export function parseRanges(text, total) {
  const groups = text.split(',').map((s) => s.trim()).filter(Boolean).map((part) => {
    const m = part.match(/^(\d*)\s*-\s*(\d*)$/) || part.match(/^(\d+)$/);
    if (!m) throw new Error(`Intervallo non valido: "${part}"`);
    const a = parseInt(m[1]) || 1;
    const b = m.length === 2 ? a : parseInt(m[2]) || total;
    if (a < 1 || b > total || a > b) throw new Error(`Intervallo fuori dal documento (1-${total}): "${part}"`);
    return Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i);
  });
  if (!groups.length) throw new Error('Inserisci almeno un intervallo');
  return groups;
}

// pages: [{index, rot}] in output order
export async function buildFromPages(file, pages, suffix) {
  if (!pages.length) throw new Error('Nessuna pagina selezionata');
  const src = await load(file);
  const out = await PDFDocument.create();
  const copies = await out.copyPages(src, pages.map((p) => p.index));
  copies.forEach((page, i) => {
    if (pages[i].rot) page.setRotation(degrees((page.getRotation().angle + pages[i].rot) % 360));
    out.addPage(page);
  });
  return [{ name: `${base(file)}-${suffix}.pdf`, blob: blobOf(await out.save()) }];
}

export async function split(file, mode, rangeText) {
  const src = await load(file);
  const groups = mode === 'every' ? src.getPageIndices().map((i) => [i]) : parseRanges(rangeText, src.getPageCount());
  const out = [];
  for (const [n, idx] of groups.entries()) {
    const doc = await PDFDocument.create();
    (await doc.copyPages(src, idx)).forEach((p) => doc.addPage(p));
    out.push({ name: `${base(file)}-${n + 1}.pdf`, blob: blobOf(await doc.save()) });
  }
  return out;
}

const COMPRESS = { light: null, medium: { scale: 2, q: 0.72 }, strong: { scale: 1.2, q: 0.5 } };

export async function compress(file, level) {
  const cfg = COMPRESS[level];
  const out = await PDFDocument.create();
  if (!cfg) {
    // lossless: rewrite with object streams, text stays selectable
    const src = await load(file);
    (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
  } else {
    // lossy: rasterise every page to JPEG (text is no longer selectable)
    const doc = await openPdf(file);
    for (let i = 1; i <= doc.numPages; i++) {
      const { canvas, width, height } = await renderPage(doc, i, cfg.scale);
      const jpg = await out.embedJpg(new Uint8Array(await (await toBlob(canvas, 'image/jpeg', cfg.q)).arrayBuffer()));
      out.addPage([width, height]).drawImage(jpg, { x: 0, y: 0, width, height });
    }
  }
  const blob = blobOf(await out.save({ useObjectStreams: true }));
  // text-only PDFs grow when rasterised: never hand back something bigger
  if (blob.size >= file.size) return [{ name: `${base(file)}-compresso.pdf`, blob: file, note: 'Il PDF è già ottimizzato: restituito l’originale, nessun peso in più.' }];
  return [{ name: `${base(file)}-compresso.pdf`, blob }];
}

export async function imagesToPdf(files, { size, margin }) {
  const out = await PDFDocument.create();
  for (const f of files) {
    const bmp = await createImageBitmap(f); // applies EXIF orientation
    const canvas = Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
    canvas.getContext('2d').drawImage(bmp, 0, 0);
    const png = /png|webp|gif|svg/.test(f.type);
    const data = new Uint8Array(await (await toBlob(canvas, png ? 'image/png' : 'image/jpeg', 0.95)).arrayBuffer());
    const img = png ? await out.embedPng(data) : await out.embedJpg(data);
    let w = bmp.width * 0.75, h = bmp.height * 0.75, x = 0, y = 0;
    let pw = w, ph = h;
    if (size === 'a4') {
      [pw, ph] = bmp.width > bmp.height ? [841.89, 595.28] : [595.28, 841.89];
      const k = Math.min((pw - 2 * margin) / w, (ph - 2 * margin) / h, 1e6);
      [w, h] = [w * k, h * k];
      [x, y] = [(pw - w) / 2, (ph - h) / 2];
    }
    out.addPage([pw, ph]).drawImage(img, { x, y, width: w, height: h });
    bmp.close();
  }
  return [{ name: 'immagini.pdf', blob: blobOf(await out.save()) }];
}

export async function pdfToImages(file, { format, scale }, onProgress) {
  const doc = await openPdf(file);
  const jpg = format === 'jpg';
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const { canvas } = await renderPage(doc, i, scale);
    out.push({ name: `${base(file)}-${String(i).padStart(3, '0')}.${format}`, blob: await toBlob(canvas, jpg ? 'image/jpeg' : 'image/png', 0.95) });
    onProgress?.(i / doc.numPages);
  }
  return out;
}

export async function pageNumbers(file, { pos, start, style, size }) {
  const doc = await load(file);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const total = doc.getPageCount();
  doc.getPages().forEach((page, i) => {
    const n = i + start;
    const text = style === 'of' ? `${n} / ${total + start - 1}` : style === 'page' ? `Pagina ${n} di ${total + start - 1}` : `${n}`;
    const w = font.widthOfTextAtSize(text, size);
    const { width, height } = page.getSize();
    const [v, h] = pos.split('-');
    const x = h === 'left' ? 36 : h === 'right' ? width - 36 - w : (width - w) / 2;
    const y = v === 'top' ? height - 36 : 28;
    page.drawText(text, { x, y, size, font, color: rgb(0.1, 0.1, 0.1) });
  });
  return [{ name: `${base(file)}-numerato.pdf`, blob: blobOf(await doc.save()) }];
}

export async function watermark(file, { text, size, opacity, color, angle }) {
  const doc = await load(file);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  let w;
  try { w = font.widthOfTextAtSize(text, size); }
  catch { throw new Error('Il testo contiene caratteri non supportati (usa lettere latine, numeri, punteggiatura)'); }
  const t = (angle * Math.PI) / 180;
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    // text origin so that the text centre lands on the page centre
    const x = width / 2 - (w / 2) * Math.cos(t) + size * 0.35 * Math.sin(t);
    const y = height / 2 - (w / 2) * Math.sin(t) - size * 0.35 * Math.cos(t);
    page.drawText(text, { x, y, size, font, color: rgb(r, g, b), opacity, rotate: degrees(angle) });
  }
  return [{ name: `${base(file)}-filigrana.pdf`, blob: blobOf(await doc.save()) }];
}

const MM = 72 / 25.4;
export async function crop(file, { top, right, bottom, left }) {
  const doc = await load(file);
  for (const page of doc.getPages()) {
    const { x, y, width, height } = page.getMediaBox();
    const box = [x + left * MM, y + bottom * MM, width - (left + right) * MM, height - (top + bottom) * MM];
    if (box[2] <= 0 || box[3] <= 0) throw new Error('Margini troppo grandi per la pagina');
    page.setMediaBox(...box);
    page.setCropBox(...box);
  }
  return [{ name: `${base(file)}-ritagliato.pdf`, blob: blobOf(await doc.save()) }];
}
