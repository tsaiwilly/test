/* global JSZip, saveAs */

const state = {
  swReady: false,
  zip: null,
  files: new Map(), // key: zipPath, value: { data: Uint8Array|string, isBinary: boolean, mime: string }
  entryHtml: null,
  mounted: false,
  selected: null, // { tagName, id, src, text, pagePath }
};

const els = {
  zipInput: document.getElementById('zipInput'),
  entrySelect: document.getElementById('entrySelect'),
  loadBtn: document.getElementById('loadBtn'),
  clearBtn: document.getElementById('clearBtn'),
  toggleEditBtn: document.getElementById('toggleEditBtn'),
  preview: document.getElementById('preview'),
  textInput: document.getElementById('textInput'),
  applyTextBtn: document.getElementById('applyTextBtn'),
  assetInput: document.getElementById('assetInput'),
  replaceAssetBtn: document.getElementById('replaceAssetBtn'),
  exportBtn: document.getElementById('exportBtn'),
  selTag: document.getElementById('selTag'),
  selId: document.getElementById('selId'),
  selSrc: document.getElementById('selSrc'),
  selPage: document.getElementById('selPage'),
};

// ---------- Utilities ----------
function getMimeType(filePath) {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html; charset=utf-8';
  if (lower.endsWith('.css')) return 'text/css; charset=utf-8';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
  if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.ogg')) return 'video/ogg';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  if (lower.endsWith('.txt')) return 'text/plain; charset=utf-8';
  return 'application/octet-stream';
}

function toPreviewPath(zipPath) {
  const clean = zipPath.replace(/^\/+/, '');
  return `/app/preview/${clean}`;
}

function fromPreviewPath(previewPath) {
  return previewPath.replace(/^\/app\/preview\//, '');
}

function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

function strToUint8(str) {
  return new TextEncoder().encode(str);
}

function ensureController() {
  if (!navigator.serviceWorker.controller) {
    console.warn('No SW controller yet; reloading to claim.');
    location.reload();
    return false;
  }
  return true;
}

function postToSW(message) {
  if (!ensureController()) return;
  navigator.serviceWorker.controller.postMessage(message);
}

// ---------- Service Worker Registration ----------
async function registerSW() {
  if (!('serviceWorker' in navigator)) {
    alert('此瀏覽器不支援 Service Worker');
    return;
  }
  await navigator.serviceWorker.register('./sw.js', { scope: '/app/' });
  await navigator.serviceWorker.ready;
  // Claim immediately
  if (navigator.serviceWorker.controller) {
    state.swReady = true;
  } else {
    // Wait until controllerchange
    await new Promise(resolve => {
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
    });
    state.swReady = true;
  }
}

// ---------- ZIP Handling ----------
async function loadZip(file) {
  const zip = await JSZip.loadAsync(file);
  state.zip = zip;
  state.files.clear();

  const htmlCandidates = [];

  const entries = [];
  zip.forEach((relativePath, zipEntry) => {
    if (zipEntry.dir) return;
    entries.push(zipEntry);
  });

  // Load files in parallel (but limit concurrency)
  const concurrency = 10;
  let index = 0;
  async function worker() {
    while (index < entries.length) {
      const current = entries[index++];
      const path = current.name.replace(/\\/g, '/');
      const mime = getMimeType(path);
      const isText = /^text\//.test(mime) || /json|javascript|svg/.test(mime);
      const data = isText ? await current.async('string') : new Uint8Array(await current.async('uint8array'));
      state.files.set(path, { data, isBinary: !isText, mime });
      if (mime.startsWith('text/html')) htmlCandidates.push(path);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, worker));

  // Populate entry select
  els.entrySelect.innerHTML = '';
  const options = (htmlCandidates.length ? htmlCandidates : Array.from(state.files.keys()).filter(p => p.toLowerCase().endsWith('.html')))
    .sort((a,b) => a.localeCompare(b));
  for (const p of options) {
    const opt = document.createElement('option');
    opt.value = p; opt.textContent = p;
    els.entrySelect.appendChild(opt);
  }
  // Default to index.html if present
  const defaultEntry = options.find(p => /(^|\/)index\.html$/i.test(p)) || options[0] || null;
  state.entryHtml = defaultEntry;
  els.entrySelect.value = defaultEntry || '';

  els.toggleEditBtn.disabled = true;
  els.exportBtn.disabled = true;
}

async function mountToVFS() {
  if (!state.swReady) await registerSW();
  if (!ensureController()) return;

  // Clear previous
  postToSW({ type: 'vfs-clear' });

  // Send in chunks to avoid exceeding message limits
  const filePaths = Array.from(state.files.keys());
  const batchSize = 40;
  for (let i = 0; i < filePaths.length; i += batchSize) {
    const batch = filePaths.slice(i, i + batchSize).map(path => {
      const { data, isBinary, mime } = state.files.get(path);
      const bytes = isBinary ? data : strToUint8(data);
      const base64 = uint8ToBase64(bytes);
      return { path, base64, contentType: mime };
    });
    postToSW({ type: 'vfs-mount-batch', root: '/app/preview/', files: batch });
    // Give SW a moment per batch
    // eslint-disable-next-line no-await-in-loop
    await new Promise(r => setTimeout(r, 10));
  }
  postToSW({ type: 'vfs-mount-complete' });
  state.mounted = true;
}

function openPreview(entryPath) {
  if (!entryPath) return;
  const url = toPreviewPath(entryPath);
  els.preview.src = url;
}

function enableUIForEditing(enabled) {
  els.toggleEditBtn.disabled = !enabled;
  els.exportBtn.disabled = !enabled;
}

// ---------- Editing integration with iframe ----------
function postToIframe(message) {
  const win = els.preview.contentWindow;
  if (!win) return;
  win.postMessage(message, '*');
}

window.addEventListener('message', (event) => {
  if (event.source !== els.preview.contentWindow) return;
  const msg = event.data || {};
  if (msg.type === 'frame-ready') {
    // Ask frame to enable picking once user clicks
  }
  if (msg.type === 'element-picked') {
    const { tagName, id, src, text, pagePath } = msg.payload;
    state.selected = { tagName, id, src, text, pagePath };
    els.selTag.textContent = tagName || '—';
    els.selId.textContent = id || '—';
    els.selSrc.textContent = src || '—';
    els.selPage.textContent = pagePath || '—';
    els.textInput.disabled = false;
    els.applyTextBtn.disabled = false;
    els.assetInput.disabled = false;
    els.replaceAssetBtn.disabled = false;
    els.textInput.value = text || '';
  }
  if (msg.type === 'serialized-html') {
    const { pagePath, html } = msg.payload;
    // Update file in memory and SW
    const zipPath = fromPreviewPath(pagePath);
    state.files.set(zipPath, { data: html, isBinary: false, mime: 'text/html; charset=utf-8' });
    if (state.zip) state.zip.file(zipPath, html);
    putFileToVFS(zipPath, strToUint8(html), 'text/html; charset=utf-8');
  }
});

function requestSerializeCurrentPage() {
  postToIframe({ type: 'get-html' });
}

function applyText() {
  if (!state.selected) return;
  const value = els.textInput.value ?? '';
  postToIframe({ type: 'set-text', value });
  // After applying, request serialization to persist into ZIP
  setTimeout(requestSerializeCurrentPage, 50);
}

async function replaceAsset() {
  if (!state.selected) return alert('請先選取元素');
  const file = els.assetInput.files && els.assetInput.files[0];
  if (!file) return alert('請選擇檔案');
  const arrayBuf = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuf);

  // Determine destination path
  let assetPreviewPath = null;
  if (state.selected.src && state.selected.src.startsWith('/app/preview/')) {
    assetPreviewPath = state.selected.src;
  } else if (state.selected.pagePath) {
    // Put next to page with original filename or uploaded filename
    const pageDir = state.selected.pagePath.replace(/[^/]+$/, '');
    const fileName = file.name;
    assetPreviewPath = pageDir + fileName;
  } else {
    assetPreviewPath = '/app/preview/' + file.name;
  }
  const zipPath = fromPreviewPath(assetPreviewPath);
  const mime = file.type || getMimeType(zipPath);

  // Update VFS and ZIP
  state.files.set(zipPath, { data: bytes, isBinary: true, mime });
  if (state.zip) state.zip.file(zipPath, bytes);
  await putFileToVFS(zipPath, bytes, mime);

  // Update DOM src if needed
  if (state.selected.src !== assetPreviewPath) {
    postToIframe({ type: 'set-attr', name: 'src', value: assetPreviewPath });
    // serialize page after updating attribute
    setTimeout(requestSerializeCurrentPage, 50);
  }
}

async function putFileToVFS(zipPath, bytes, contentType) {
  const base64 = uint8ToBase64(bytes);
  postToSW({ type: 'vfs-put', path: zipPath, base64, contentType });
}

// ---------- Export ----------
async function exportZip() {
  if (!state.zip) return;
  const blob = await state.zip.generateAsync({ type: 'blob' });
  saveAs(blob, 'site-edited.zip');
}

// ---------- Events ----------
els.zipInput.addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  await loadZip(file);
});

els.entrySelect.addEventListener('change', (e) => {
  state.entryHtml = e.target.value || null;
});

els.loadBtn.addEventListener('click', async () => {
  if (!state.entryHtml) return alert('請選擇入口 HTML');
  await mountToVFS();
  openPreview(state.entryHtml);
  enableUIForEditing(true);
});

els.clearBtn.addEventListener('click', () => {
  state.zip = null; state.files.clear(); state.entryHtml = null; state.mounted = false; state.selected = null;
  els.entrySelect.innerHTML = '';
  els.preview.removeAttribute('src');
  enableUIForEditing(false);
  els.textInput.value = '';
  els.textInput.disabled = true;
  els.applyTextBtn.disabled = true;
  els.assetInput.value = '';
  els.assetInput.disabled = true;
  els.replaceAssetBtn.disabled = true;
});

els.toggleEditBtn.addEventListener('click', () => {
  postToIframe({ type: 'toggle-edit' });
});

els.applyTextBtn.addEventListener('click', applyText);
els.replaceAssetBtn.addEventListener('click', replaceAsset);
els.exportBtn.addEventListener('click', exportZip);

// Enable export only when a ZIP is loaded
const exportObserver = new MutationObserver(() => {
  els.exportBtn.disabled = !state.zip;
});
exportObserver.observe(document.body, { attributes: true, subtree: true });

// Boot
registerSW();
