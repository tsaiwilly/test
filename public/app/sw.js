/* eslint-disable no-restricted-globals */
const CACHE = 'app-vfs-cache-v1';
let mountedRoot = '/app/preview/';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.clients.claim();
  })());
});

function b64ToUint8(base64) {
  const binary_string = atob(base64);
  const len = binary_string.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary_string.charCodeAt(i);
  }
  return bytes;
}

async function injectIfHtml(bytes, contentType) {
  const isHtml = (contentType || '').startsWith('text/html');
  if (!isHtml) return new Blob([bytes], { type: contentType || 'application/octet-stream' });
  const text = new TextDecoder().decode(bytes);
  const tag = '<script id="__app_injected" src="/app/inject.js"></script>';
  if (text.includes(tag)) {
    return new Blob([text], { type: contentType });
  }
  let injected;
  if (text.includes('</body>')) {
    injected = text.replace('</body>', `${tag}\n</body>`);
  } else {
    injected = text + tag;
  }
  return new Blob([injected], { type: contentType });
}

async function putIntoCache(path, base64, contentType) {
  const cache = await caches.open(CACHE);
  const bytes = b64ToUint8(base64);
  const blob = await injectIfHtml(bytes, contentType);
  const url = new URL(path.startsWith('/') ? path : (mountedRoot + path), self.location.origin).toString();
  const response = new Response(blob, { headers: { 'Content-Type': contentType || 'application/octet-stream' } });
  await cache.put(url, response);
}

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'vfs-clear') {
    event.waitUntil((async () => { const cache = await caches.open(CACHE); await cache.keys().then(keys => keys.forEach(k => cache.delete(k))); })());
  }
  if (msg.type === 'vfs-mount-batch') {
    const { files = [], root } = msg;
    if (root) mountedRoot = root;
    event.waitUntil((async () => {
      for (const f of files) {
        const path = `${mountedRoot}${f.path.replace(/^\/+/, '')}`;
        await putIntoCache(path, f.base64, f.contentType);
      }
    })());
  }
  if (msg.type === 'vfs-mount-complete') {
    // could notify clients if needed
  }
  if (msg.type === 'vfs-put') {
    const { path, base64, contentType } = msg;
    event.waitUntil(putIntoCache(`/app/preview/${path.replace(/^\/+/, '')}`, base64, contentType));
  }
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith('/app/preview/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(url.toString());
      if (cached) return cached;
      return new Response('Not Found in VFS', { status: 404, headers: { 'Content-Type': 'text/plain' } });
    })());
    return;
  }
  // fallthrough
});
