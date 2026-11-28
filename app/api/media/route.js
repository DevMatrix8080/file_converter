import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { bad, checkFile, createQueue, fileResponse, guard, safeBase } from '@/lib/server';
import { FFMPEG_TIMEOUT_MS, MAX_SECONDS } from '@/lib/limits';
import { default as JSZip } from 'jszip';

export const runtime = 'nodejs';

const queue = createQueue(Number(process.env.MAX_CONCURRENT_JOBS) || 2);

const BITRATES = new Set(['320k', '256k', '192k', '128k', '96k']);

// format -> [mime, codec args]. No bitrate chosen = best quality of that codec.
const AUDIO = {
  mp3: ['audio/mpeg', (b) => ['-c:a', 'libmp3lame', ...(b ? ['-b:a', b] : ['-q:a', '0'])]],
  m4a: ['audio/mp4', (b) => ['-c:a', 'aac', '-b:a', b || '320k', '-movflags', '+faststart']],
  aac: ['audio/aac', (b) => ['-c:a', 'aac', '-b:a', b || '320k']],
  ogg: ['audio/ogg', (b) => ['-c:a', 'libvorbis', ...(b ? ['-b:a', b] : ['-q:a', '10'])]],
  opus: ['audio/ogg', (b) => ['-c:a', 'libopus', '-b:a', b || '256k']],
  flac: ['audio/flac', () => ['-c:a', 'flac']],
  wav: ['audio/wav', () => ['-c:a', 'pcm_s16le']],
  aiff: ['audio/aiff', () => ['-c:a', 'pcm_s16be']],
  wma: ['audio/x-ms-wma', (b) => ['-c:a', 'wmav2', '-b:a', b || '320k']],
};
const CRF = { max: 16, high: 20, light: 26 };
const H264 = (crf) => ['-c:v', 'libx264', '-crf', crf, '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k'];
const VIDEO = {
  mp4: ['video/mp4', (crf) => [...H264(crf), '-movflags', '+faststart']],
  mov: ['video/quicktime', H264],
  mkv: ['video/x-matroska', H264],
  webm: ['video/webm', (crf) => ['-c:v', 'libvpx-vp9', '-crf', String(+crf + 12), '-b:v', '0', '-row-mt', '1', '-c:a', 'libopus', '-b:a', '192k']],
  gif: ['image/gif', () => ['-an']],
};

function run(args, cwd) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath, args, { cwd, windowsHide: true }); // no shell: args stay args
    let err = '';
    p.stderr.on('data', (d) => (err = (err + d).slice(-2000)));
    const t = setTimeout(() => p.kill('SIGKILL'), FFMPEG_TIMEOUT_MS);
    p.on('error', reject);
    p.on('close', (code) => {
      clearTimeout(t);
      code === 0 ? resolve() : reject(new Error(err.trim().split('\n').pop() || `ffmpeg exit ${code}`));
    });
  });
}

// Solo in locale: su un server pubblico non si scrive sul disco del server.
const DESKTOP_EXPORT = path.join(os.homedir(), 'Desktop', 'fileconverter_frame_Export');

async function extractFrames(form, file) {
  const every = Math.max(1, Number(form.get('every')) || 1);
  const base = safeBase(file.name);
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'morpha-frames-'));
  const local = process.env.NODE_ENV !== 'production';
  const outDir = local ? path.join(DESKTOP_EXPORT, `${base}_${Date.now()}`) : path.join(tmp, 'frames');
  try {
    await fs.mkdir(outDir, { recursive: true });
    const inPath = path.join(tmp, 'in');
    await fs.writeFile(inPath, Buffer.from(await file.arrayBuffer()));

    // 1 fotogramma ogni `every` secondi, JPG qualità alta
    await run([
      '-hide_banner', '-y', '-i', inPath,
      '-t', String(MAX_SECONDS),
      '-vf', `fps=1/${every}`,
      '-qscale:v', '2',
      path.join(outDir, 'frame_%03d.jpg'),
    ], tmp);

    const files = (await fs.readdir(outDir)).filter(f => f.endsWith('.jpg')).sort();
    const z = new JSZip();
    for (const f of files) {
      z.file(f, await fs.readFile(path.join(outDir, f)));
    }
    const zip = await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });

    return fileResponse(Buffer.from(zip), `${base}_frames.zip`, 'application/zip', {
      'X-Frame-Count': String(files.length),
      ...(local ? { 'X-Export-Dir': outDir } : {}),
    });
  } catch (e) {
    return bad(`Estrazione frame fallita: ${e.message}`, 422);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

export async function POST(req) {
  const blocked = guard(req, 'video'); // il tetto più alto; quello preciso (audio/video) dopo
  if (blocked) return blocked;
  const form = await req.formData();
  const file = form.get('file');
  const mode = form.get('mode');
  if (!(file instanceof File)) return bad('File mancante');
  const kind = form.get('kind') === 'video' ? 'video' : 'audio';
  const tooBig = checkFile(mode === 'frames' ? 'video' : kind, file);
  if (tooBig) return tooBig;
  if (mode === 'frames') return queue(() => extractFrames(form, file));
  const format = String(form.get('format'));
  const table = kind === 'video' ? VIDEO : AUDIO;
  if (!(file instanceof File)) return bad('File mancante');
  if (!Object.hasOwn(table, format)) return bad('Formato non supportato');

  const bitrate = BITRATES.has(form.get('bitrate')) ? form.get('bitrate') : '';
  const height = ['1080', '720', '480'].includes(form.get('height')) ? form.get('height') : '';
  const crf = String(CRF[form.get('quality')] ?? CRF.high);
  const [mime, codec] = table[format];

  const args = ['-hide_banner', '-y', '-i', 'in', '-map_metadata', '0'];
  if (kind === 'audio') args.push('-vn'); // drop the video stream: this is what extracts audio from video
  args.push(...codec(kind === 'video' ? crf : bitrate));
  if (kind === 'video') {
    const scale = height ? `scale=-2:${height}` : '';
    if (format === 'gif') {
      const chain = [scale, 'fps=15', 'split[a][b];[a]palettegen[p];[b][p]paletteuse'].filter(Boolean);
      args.push('-vf', chain.join(','));
    } else if (scale) args.push('-vf', scale);
  }
  args.push('-t', String(MAX_SECONDS), `out.${format}`);

  // shortcut: formData() buffers the whole upload in RAM. Fine for a local tool, stream to disk for huge files.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'morpha-'));
  try {
    await fs.writeFile(path.join(dir, 'in'), Buffer.from(await file.arrayBuffer()));
    await queue(() => run(args, dir));
    const out = await fs.readFile(path.join(dir, `out.${format}`));
    return fileResponse(out, `${safeBase(file.name)}.${format}`, mime, { 'X-Original-Size': String(file.size) });
  } catch (e) {
    return bad(`Conversione fallita: ${e.message}`, 422);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
