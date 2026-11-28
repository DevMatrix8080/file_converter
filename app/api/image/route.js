import sharp from 'sharp';
import { bad, checkFile, fileResponse, guard, safeBase } from '@/lib/server';

export const runtime = 'nodejs';

const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', tiff: 'image/tiff', gif: 'image/gif' };
const EXT = { jpeg: 'jpg', tiff: 'tif' };
// compress level -> quality (TinyJPG-like: visually lossless at ~75)
const LEVEL = { light: 86, balanced: 75, strong: 60 };

async function decode(buf) {
  try {
    await sharp(buf).metadata();
    return buf;
  } catch {
    // sharp prebuilds cannot decode HEVC HEIC: fall back to libheif (wasm)
    const { default: heic } = await import('heic-decode');
    const { width, height, data } = await heic({ buffer: buf });
    return sharp(Buffer.from(data.buffer), { raw: { width, height, channels: 4 } }).png().toBuffer();
  }
}

export async function POST(req) {
  const blocked = guard(req, 'image');
  if (blocked) return blocked;
  const form = await req.formData();
  const file = form.get('file');
  const mode = form.get('mode') === 'compress' ? 'compress' : 'convert';
  const level = LEVEL[form.get('level')] ?? LEVEL.balanced;
  const maxWidth = Math.min(Math.max(parseInt(form.get('maxWidth')) || 0, 0), 20000);
  let format = String(form.get('format') || 'keep');
  if (!(file instanceof File)) return bad('File mancante');
  const tooBig = checkFile('image', file);
  if (tooBig) return tooBig;
  if (format !== 'keep' && !MIME[format]) return bad('Formato non supportato');

  let input;
  try {
    input = await decode(Buffer.from(await file.arrayBuffer()));
  } catch {
    return bad('Immagine non leggibile o formato non supportato', 415);
  }
  const meta = await sharp(input).metadata();
  if (format === 'keep') format = MIME[meta.format] ? meta.format : 'png';

  const animated = (meta.pages ?? 1) > 1 && (format === 'gif' || format === 'webp');
  let img = sharp(input, { animated }).rotate(); // apply EXIF orientation
  if (maxWidth) img = img.resize({ width: maxWidth, withoutEnlargement: true });
  if (mode === 'convert') img = img.keepIccProfile(); // keep colours exact

  const c = mode === 'convert';
  const opts = {
    jpeg: { quality: c ? 96 : level, mozjpeg: true, chromaSubsampling: c ? '4:4:4' : '4:2:0' },
    // convert: lossless PNG. compress: palette quantisation (libimagequant), like TinyPNG
    png: c ? { compressionLevel: 9, effort: 10 } : { palette: true, quality: level, effort: 10, compressionLevel: 9 },
    webp: c ? { quality: 97, effort: 6, smartSubsample: true } : { quality: level, effort: 6 },
    avif: c ? { quality: 90, effort: 5, chromaSubsampling: '4:4:4' } : { quality: Math.round(level * 0.75), effort: 5 },
    tiff: { compression: 'lzw' },
    gif: { effort: 10 },
  }[format];

  try {
    const out = await img.toFormat(format, opts).toBuffer();
    return fileResponse(out, `${safeBase(file.name)}.${EXT[format] ?? format}`, MIME[format], {
      'X-Original-Size': String(file.size),
    });
  } catch (e) {
    return bad(`Conversione fallita: ${e.message}`, 422);
  }
}
