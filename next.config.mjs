import { fileURLToPath } from 'node:url';

export default {
  // ffmpeg-static must stay external or the bundler rewrites the binary path
  serverExternalPackages: ['ffmpeg-static'],
  // parent folder has another package-lock.json: pin the root
  turbopack: { root: fileURLToPath(new URL('.', import.meta.url)) },
};
