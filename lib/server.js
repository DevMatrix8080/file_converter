import path from 'node:path';

// Strip anything that is not safe inside a Content-Disposition filename.
export function safeBase(name) {
  const base = path.parse(String(name || 'file')).name.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 100);
  return base || 'file';
}

export function fileResponse(buf, filename, type, extra = {}) {
  return new Response(buf, {
    headers: {
      'Content-Type': type,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'X-Filename': encodeURIComponent(filename),
      'Cache-Control': 'no-store',
      ...extra,
    },
  });
}

export const bad = (msg, status = 400) => Response.json({ error: msg }, { status });

import { MAX_BYTES, MB, sizeError } from './limits.js';

const PROD = process.env.NODE_ENV === 'production';
const RATE_MAX = Number(process.env.RATE_LIMIT_PER_HOUR) || 60; // richieste/ora per IP
const hits = new Map(); // ip -> timestamps

function clientIp(req) {
  return (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';
}

// Controlli da fare PRIMA di leggere il body: rate limit per IP e dimensione dichiarata.
// Restituisce una Response di errore, oppure null se si può procedere.
export function guard(req, kind) {
  if (PROD) {
    const ip = clientIp(req);
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < 3_600_000);
    if (recent.length >= RATE_MAX) return bad('Troppe richieste: riprova tra un po\'', 429);
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 3_600_000)) hits.delete(k);
  }
  const len = Number(req.headers.get('content-length'));
  // +1 MB di margine per i campi del form oltre al file
  if (len && len > MAX_BYTES[kind] + MB) return bad(sizeError(kind, len), 413);
  return null;
}

// Controllo sulla dimensione reale del file (l'header si può falsificare).
export const checkFile = (kind, file) => {
  const e = sizeError(kind, file.size);
  return e ? bad(e, 413) : null;
};

// Al massimo `max` lavori ffmpeg alla volta; gli altri aspettano in coda.
export function createQueue(max) {
  let active = 0;
  const waiting = [];
  const next = () => { active--; waiting.shift()?.(); };
  return async (job) => {
    if (active >= max) await new Promise((r) => waiting.push(r));
    active++;
    try { return await job(); } finally { next(); }
  };
}
