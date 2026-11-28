// Limiti condivisi tra client (controllo prima dell'upload) e server (controllo reale).
export const MB = 1024 * 1024;

export const MAX_BYTES = { image: 25 * MB, audio: 100 * MB, video: 500 * MB };
export const MAX_SECONDS = 10 * 60; // durata massima di audio/video elaborata
export const FFMPEG_TIMEOUT_MS = 5 * 60_000;

// Quale limite vale per questa richiesta (endpoint + campi inviati).
export function limitKind(endpoint, fields = {}) {
  if (endpoint.endsWith('/image')) return 'image';
  return fields.kind === 'audio' ? 'audio' : 'video'; // frames = video
}

export function sizeError(kind, size) {
  const max = MAX_BYTES[kind];
  if (size <= max) return null;
  return `File troppo grande (${Math.round(size / MB)} MB): il limite è ${Math.round(max / MB)} MB`;
}
