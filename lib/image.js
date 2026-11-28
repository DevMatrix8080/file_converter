// Strumenti immagine che girano interamente nel browser (nessun upload, nessun limite del server).

const base = (name) => name.replace(/\.[^.]+$/, '');
const kind = (file) => {
  const n = file.name.toLowerCase();
  if (file.type === 'image/jpeg' || /\.jpe?g$/.test(n)) return 'jpeg';
  if (file.type === 'image/png' || n.endsWith('.png')) return 'png';
  if (file.type === 'image/webp' || n.endsWith('.webp')) return 'webp';
  return null;
};

// Decodifica in ImageData; il browser applica già l'orientamento EXIF.
async function toImageData(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const data = ctx.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  return data;
}

// ---------- Compressione (stile TinyJPG / TinyPNG) ----------
// MozJPEG per i JPG, libimagequant (pngquant) + oxipng per i PNG: gli stessi motori dei servizi tipo TinyPNG.
const JPEG_Q = { light: 85, balanced: 75, strong: 60 };
const PNG_COLORS = { light: 256, balanced: 256, strong: 128 };
const PNG_QUALITY = { light: { min: 80, target: 95 }, balanced: { min: 65, target: 85 }, strong: { min: 45, target: 70 } };

export async function compressImage(file, { level = 'balanced', maxWidth = 0 } = {}) {
  const k = kind(file);
  if (!k) throw new Error('Formato non supportato: usa JPG, PNG o WebP');
  let img = await toImageData(file);

  if (maxWidth && img.width > maxWidth) {
    const bmp = await createImageBitmap(img);
    const h = Math.round((img.height * maxWidth) / img.width);
    const c = new OffscreenCanvas(maxWidth, h);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, maxWidth, h);
    bmp.close();
    img = ctx.getImageData(0, 0, maxWidth, h);
  }

  let bytes, ext;
  if (k === 'jpeg') {
    const { encode } = await import('@jsquash/jpeg');
    bytes = await encode(img, { quality: JPEG_Q[level], progressive: true, optimize_coding: true });
    ext = 'jpg';
  } else if (k === 'png') {
    const { default: Quant } = await import('libimagequant-wasm');
    const q = new Quant();
    try {
      const r = await q.quantizeImageData(img, { maxColors: PNG_COLORS[level], quality: PNG_QUALITY[level], speed: 3, dithering: 1 });
      bytes = r.pngBytes;
    } finally {
      q.dispose();
    }
    try {
      const { optimise } = await import('@jsquash/oxipng');
      bytes = new Uint8Array(await optimise(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), { level: 3 }));
    } catch { /* oxipng è un di più: il PNG quantizzato resta valido */ }
    ext = 'png';
  } else {
    const { encode } = await import('@jsquash/webp');
    bytes = await encode(img, { quality: JPEG_Q[level] });
    ext = 'webp';
  }

  // Come TinyJPG: se non conviene, si tiene l'originale.
  if (!maxWidth && bytes.byteLength >= file.size) return { blob: file, name: file.name, note: 'Già ottimizzata: tenuto l’originale' };
  return { blob: new Blob([bytes], { type: `image/${k}` }), name: `${base(file.name)}.${ext}` };
}

// ---------- Rimozione EXIF / metadati, senza ricomprimere ----------
// Lavora sui byte del file: nessuna perdita di qualità e nessun limite di dimensione.

function jpegOrientation(d, start, end) {
  // d[start..end) = TIFF header dentro il segmento Exif
  const le = d[start] === 0x49;
  const u16 = (o) => (le ? d[o] | (d[o + 1] << 8) : (d[o] << 8) | d[o + 1]);
  const u32 = (o) => (le ? (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0 : ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0);
  if (u16(start + 2) !== 42) return 1;
  const ifd = start + u32(start + 4);
  if (ifd + 2 > end) return 1;
  const n = u16(ifd);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > end) break;
    if (u16(e) === 0x0112) return u16(e + 8) || 1;
  }
  return 1;
}

// Exif minimo con solo l'orientamento: la foto resta dritta, ma posizione GPS, fotocamera, date ecc. spariscono.
const orientationExif = (o) => new Uint8Array([
  0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
  0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
  0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, o, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00,
]);

function stripJpeg(d) {
  if (d[0] !== 0xff || d[1] !== 0xd8) throw new Error('JPG non valido');
  const keep = [d.subarray(0, 2)];
  let orientation = 1;
  let p = 2;
  while (p + 4 <= d.length) {
    if (d[p] !== 0xff) throw new Error('JPG danneggiato');
    const m = d[p + 1];
    if (m === 0xff) { p++; continue; } // padding
    if (m === 0xda) { keep.push(d.subarray(p)); p = d.length; break; } // SOS: da qui solo dati immagine
    const len = (d[p + 2] << 8) | d[p + 3];
    const seg = d.subarray(p, p + 2 + len);
    const isExif = m === 0xe1 && d[p + 4] === 0x45 && d[p + 5] === 0x78 && d[p + 6] === 0x69 && d[p + 7] === 0x66;
    if (isExif) orientation = jpegOrientation(d, p + 10, p + 2 + len);
    // Si tolgono: APP1 (Exif, XMP), APP12/13 (IPTC, Photoshop), APP14-15, commenti. Restano JFIF, ICC (colori) e tabelle.
    const drop = m === 0xe1 || m === 0xec || m === 0xed || m === 0xee || m === 0xef || m === 0xfe;
    if (!drop) keep.push(seg);
    p += 2 + len;
  }
  if (orientation > 1 && orientation <= 8) keep.splice(1, 0, orientationExif(orientation));
  return keep;
}

const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
function stripPng(d) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!sig.every((b, i) => d[i] === b)) throw new Error('PNG non valido');
  const keep = [d.subarray(0, 8)];
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  let p = 8;
  while (p + 12 <= d.length) {
    const len = dv.getUint32(p);
    const type = String.fromCharCode(d[p + 4], d[p + 5], d[p + 6], d[p + 7]);
    if (!PNG_DROP.has(type)) keep.push(d.subarray(p, p + 12 + len));
    p += 12 + len;
  }
  return keep;
}

function stripWebp(d) {
  const tag = (o) => String.fromCharCode(d[o], d[o + 1], d[o + 2], d[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') throw new Error('WebP non valido');
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const chunks = [];
  let p = 12;
  while (p + 8 <= d.length) {
    const t = tag(p);
    const len = dv.getUint32(p + 4, true);
    const total = 8 + len + (len & 1);
    let chunk = d.slice(p, Math.min(p + total, d.length));
    if (t === 'EXIF' || t === 'XMP ') { p += total; continue; }
    if (t === 'VP8X') chunk[8] &= ~(0x08 | 0x04); // niente flag EXIF/XMP
    chunks.push(chunk);
    p += total;
  }
  const size = chunks.reduce((s, c) => s + c.length, 4);
  const head = new Uint8Array(12);
  head.set(d.subarray(0, 12));
  new DataView(head.buffer).setUint32(4, size, true);
  return [head, ...chunks];
}

export async function stripMetadata(file) {
  const k = kind(file);
  if (!k) throw new Error('Formato non supportato: usa JPG, PNG o WebP (per i HEIC convertili prima in JPG)');
  const d = new Uint8Array(await file.arrayBuffer());
  const parts = k === 'jpeg' ? stripJpeg(d) : k === 'png' ? stripPng(d) : stripWebp(d);
  const blob = new Blob(parts, { type: file.type || `image/${k}` });
  const removed = file.size - blob.size;
  const ext = k === 'jpeg' ? file.name.match(/\.[^.]+$/)?.[0] ?? '.jpg' : `.${k}`;
  return {
    blob,
    name: `${base(file.name)}_pulita${ext}`,
    note: removed > 0 ? `Rimossi ${removed} byte di metadati (GPS, fotocamera, date). Pixel identici, nessuna ricompressione.` : 'Nessun metadato trovato',
  };
}

// ---------- HEIC / HEIF → JPG o PNG ----------
export async function convertHeic(file, { format = 'jpeg', quality = 92 } = {}) {
  const { default: heic2any } = await import('heic2any'); // ~1 MB di wasm, caricato solo quando serve
  let out;
  try {
    out = await heic2any({ blob: file, toType: `image/${format}`, quality: quality / 100 });
  } catch (e) {
    // heic2any rifiuta con {code, message}, non con un Error
    throw new Error(/not supported|ERR_LIBHEIF/i.test(e?.message ?? '') ? 'File HEIC non valido o danneggiato' : e?.message || 'Conversione HEIC fallita');
  }
  const blobs = Array.isArray(out) ? out : [out];
  const ext = format === 'jpeg' ? 'jpg' : format;
  return blobs.map((blob, i) => ({ blob, name: `${base(file.name)}${blobs.length > 1 ? `_${i + 1}` : ''}.${ext}` }));
}
