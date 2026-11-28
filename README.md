# Morpha

Convertitore di file con Next.js 16 + React 19.

- **Immagini** (`/api/image`, sharp): converti in PNG/JPG/WebP/AVIF/TIFF/GIF alla massima qualità; comprimi stile TinyJPG (MozJPEG, quantizzazione PNG). Accetta anche HEIC.
- **PDF** (nel browser, pdf-lib + pdf.js): unisci, dividi, elimina/estrai pagine, organizza, ruota, comprimi, immagini→PDF, PDF→JPG/PNG, numeri di pagina, filigrana, ritaglia.
- **Audio & Video** (`/api/media`, FFmpeg): converti audio (MP3, M4A, AAC, OGG, Opus, FLAC, WAV, AIFF, WMA), estrai audio da video, converti video (MP4, WebM, MOV, MKV, GIF).

## Avvio

```bash
npm install     # scarica anche il binario FFmpeg (scripts/setup.mjs)
npm run dev     # http://localhost:3000
```

Produzione: `npm run build && npm start`. Serve un host Node (non serverless): i file passano dal server.

## Limiti (server)

Definiti in `lib/limits.js`: immagini 25 MB, audio 100 MB, video 500 MB, durata max 10 min, timeout ffmpeg 5 min.
Solo in produzione: rate limit per IP (`RATE_LIMIT_PER_HOUR`, default 60) e max `MAX_CONCURRENT_JOBS` (default 2) ffmpeg in parallelo.
L'estrazione fotogrammi salva sul Desktop solo in locale; online restituisce solo lo ZIP.

## Limiti noti

- Upload bufferizzato in RAM: per video enormi servirebbe lo streaming su disco.
- PDF: niente protezione/sblocco con password, OCR, né conversione Word/Excel/PowerPoint↔PDF (servono motori esterni come LibreOffice).
- "Comprimi PDF" livelli Medio/Forte trasformano le pagine in JPG: il testo non è più selezionabile.
