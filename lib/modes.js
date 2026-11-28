import { AudioLines, Film, ImageDown, Minimize2 } from 'lucide-react';

const resize = { key: 'maxWidth', label: 'Larghezza massima (px)', placeholder: 'Originale', default: '' };
const IMG_ACCEPT = 'image/*,.heic,.heif';

export const IMAGE_MODES = [
  {
    id: 'convert',
    label: 'Converti',
    icon: ImageDown,
    hint: 'Conversione alla massima qualità: PNG senza perdita, JPG 96 con colori pieni, ICC mantenuto. Accetta anche HEIC.',
    accept: IMG_ACCEPT,
    preview: 'image',
    send: { mode: 'convert' },
    drop: 'Immagini da convertire',
    cta: 'Converti',
    fields: [
      { key: 'format', label: 'Formato di uscita', default: 'png', options: [['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP'], ['avif', 'AVIF'], ['tiff', 'TIFF'], ['gif', 'GIF']] },
      resize,
    ],
  },
  {
    id: 'compress',
    label: 'Comprimi (stile TinyJPG)',
    icon: Minimize2,
    hint: 'Compressione intelligente con MozJPEG e quantizzazione PNG: file molto più leggeri, differenza invisibile a occhio.',
    accept: IMG_ACCEPT,
    preview: 'image',
    send: { mode: 'compress' },
    drop: 'Immagini da comprimere',
    cta: 'Comprimi',
    fields: [
      { key: 'level', label: 'Livello', default: 'balanced', options: [['light', 'Leggero (qualità 86)'], ['balanced', 'Bilanciato (qualità 75)'], ['strong', 'Forte (qualità 60)']] },
      { key: 'format', label: 'Formato', default: 'keep', options: [['keep', 'Mantieni originale'], ['jpeg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP'], ['avif', 'AVIF']] },
      resize,
    ],
  },
];

const BITRATE = { key: 'bitrate', label: 'Qualità audio', default: '', options: [['', 'Massima'], ['320k', '320 kbps'], ['256k', '256 kbps'], ['192k', '192 kbps'], ['128k', '128 kbps'], ['96k', '96 kbps']] };
const AUDIO_FORMAT = { key: 'format', label: 'Formato audio', default: 'mp3', options: [['mp3', 'MP3'], ['m4a', 'M4A (AAC)'], ['aac', 'AAC'], ['ogg', 'OGG Vorbis'], ['opus', 'Opus'], ['flac', 'FLAC (lossless)'], ['wav', 'WAV (lossless)'], ['aiff', 'AIFF (lossless)'], ['wma', 'WMA']] };

export const MEDIA_MODES = [
  {
    id: 'audio',
    label: 'Converti audio',
    icon: AudioLines,
    hint: 'Da qualsiasi formato audio a MP3, M4A, OGG, Opus, FLAC, WAV e altri. Qualità massima di default.',
    accept: 'audio/*,.mp3,.m4a,.aac,.ogg,.opus,.flac,.wav,.aiff,.aif,.wma,.amr,.mka',
    send: { kind: 'audio' },
    drop: 'File audio da convertire',
    cta: 'Converti',
    fields: [AUDIO_FORMAT, BITRATE],
  },
  {
    id: 'extract',
    label: 'Estrai audio dal video',
    icon: Film,
    hint: 'Prende la traccia audio da un video (MP4, MOV, MKV, WebM, AVI…) e la salva nel formato che scegli.',
    accept: 'video/*,.mp4,.mov,.mkv,.webm,.avi,.flv,.wmv,.m4v,.3gp,.mts',
    send: { kind: 'audio' },
    drop: 'Video da cui estrarre l’audio',
    cta: 'Estrai audio',
    fields: [AUDIO_FORMAT, BITRATE],
  },
  {
    id: 'video',
    label: 'Converti video',
    icon: Film,
    hint: 'Ricodifica video in H.264 (MP4, MOV, MKV), VP9 (WebM) o GIF animata. Più lento dell’audio.',
    accept: 'video/*,.mp4,.mov,.mkv,.webm,.avi,.flv,.wmv,.m4v,.3gp,.mts,.gif',
    send: { kind: 'video' },
    drop: 'Video da convertire',
    cta: 'Converti',
    fields: [
      { key: 'format', label: 'Formato video', default: 'mp4', options: [['mp4', 'MP4'], ['webm', 'WebM'], ['mov', 'MOV'], ['mkv', 'MKV'], ['gif', 'GIF animata']] },
      { key: 'quality', label: 'Qualità', default: 'high', options: [['max', 'Massima (file grande)'], ['high', 'Alta'], ['light', 'Leggera (file piccolo)']] },
      { key: 'height', label: 'Altezza', default: '', options: [['', 'Originale'], ['1080', '1080p'], ['720', '720p'], ['480', '480p']] },
    ],
  },
  {
    id: 'frames',
    label: 'Esporta frame',
    icon: Film,
    hint: 'Estrae i fotogrammi dal video e li salva come JPG sul Desktop, nella cartella fileconverter_frame_Export.',
    accept: 'video/*,.mp4,.mov,.mkv,.webm,.avi,.flv,.wmv,.m4v,.3gp,.mts',
    send: { mode: 'frames' },
    drop: 'Video da cui esportare i frame',
    cta: 'Esporta frame',
    fields: [
      { key: 'every', label: 'Un frame ogni (secondi)', default: '1', options: [['1', 'Ogni secondo'], ['2', 'Ogni 2 secondi'], ['5', 'Ogni 5 secondi'], ['10', 'Ogni 10 secondi']] },
    ],
  },
];
