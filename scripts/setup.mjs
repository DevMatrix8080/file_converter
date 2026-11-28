// postinstall: npm 12 blocks dependency install scripts, so do their work here.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

mkdirSync('public', { recursive: true });
copyFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'public/pdf.worker.min.mjs');

const ffmpeg = createRequire(import.meta.url)('ffmpeg-static');
if (!existsSync(ffmpeg)) {
  execFileSync(process.execPath, ['node_modules/ffmpeg-static/install.js'], { stdio: 'inherit' });
}
