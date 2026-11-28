export function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB'];
  let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
  return `${n.toFixed(n < 10 ? 2 : 1)} ${u[i]}`;
}

export function download(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export async function zip(items) {
  const { default: JSZip } = await import('jszip');
  const z = new JSZip();
  const seen = new Set();
  for (const { name, blob } of items) {
    let n = name, i = 1;
    while (seen.has(n)) n = name.replace(/(\.[^.]+)?$/, ` (${i++})$1`);
    seen.add(n);
    z.file(n, blob);
  }
  return z.generateAsync({ type: 'blob', compression: 'STORE' }); // already-compressed content: STORE is fast
}

// POST multipart with upload progress. Resolves {blob, name}; rejects with a readable message.
export function upload(url, fields, onProgress) {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) if (v !== '' && v != null) fd.append(k, v);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.responseType = 'blob';
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onerror = () => reject(new Error('Server non raggiungibile'));
    xhr.onload = async () => {
      if (xhr.status === 200) {
        const name = decodeURIComponent(xhr.getResponseHeader('X-Filename') || 'output');
        return resolve({ blob: xhr.response, name });
      }
      try { reject(new Error(JSON.parse(await xhr.response.text()).error)); }
      catch { reject(new Error(`Errore ${xhr.status}`)); }
    };
    xhr.send(fd);
  });
}
