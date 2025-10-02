const path = require('path');
const fs = require('fs');
const express = require('express');
const cookieParser = require('cookie-parser');
const multer = require('multer');

const app = express();
const PASSWORD = process.env.ADMIN_PASSWORD || 'changeme';

const SITE_ROOT = path.join(__dirname, '..', 'site');
const DATA_DIR = path.join(__dirname, '..', 'data');
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const EDITOR_DIR = path.join(PUBLIC_DIR, '__editor');
const APP_DIR = path.join(PUBLIC_DIR, 'app');

const OVERRIDES_PATH = path.join(DATA_DIR, 'overrides.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

// CORS for local dev
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

// Static serving for uploaded assets and editor assets
app.use('/uploads', express.static(UPLOADS_DIR));
app.use('/__editor', express.static(EDITOR_DIR));
app.use('/app', express.static(APP_DIR));

function readOverrides() {
  try {
    if (!fs.existsSync(OVERRIDES_PATH)) return { elements: {}, assets: {} };
    const data = fs.readFileSync(OVERRIDES_PATH, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    console.error('Failed to read overrides:', err);
    return { elements: {}, assets: {} };
  }
}

function writeOverrides(overrides) {
  fs.writeFileSync(OVERRIDES_PATH, JSON.stringify(overrides, null, 2));
}

// Simple auth via cookie
function isAuthed(req) {
  return req.cookies && req.cookies.admin === '1';
}

app.post('/api/login', (req, res) => {
  const { password } = req.body || {};
  if (password === PASSWORD) {
    res.cookie('admin', '1', { httpOnly: false, sameSite: 'lax' });
    return res.json({ ok: true });
  }
  res.status(401).json({ ok: false });
});

app.post('/api/logout', (req, res) => {
  res.clearCookie('admin');
  res.json({ ok: true });
});

app.get('/api/overrides', (req, res) => {
  res.json(readOverrides());
});

app.post('/api/overrides', (req, res) => {
  if (!isAuthed(req)) return res.status(401).json({ error: 'unauthorized' });
  const overrides = req.body;
  writeOverrides(overrides);
  res.json({ ok: true });
});

// Upload handler
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, UPLOADS_DIR);
  },
  filename: function (req, file, cb) {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname || '');
    cb(null, unique + ext);
  }
});
const upload = multer({ storage });

app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!isAuthed(req)) return res.status(401).json({ error: 'unauthorized' });
  const filePath = '/uploads/' + path.basename(req.file.path);
  res.json({ ok: true, url: filePath });
});

// Serve the downloaded HTML with injection of apply+editor bootstraps
function injectEditor(html) {
  const applyScript = '<script src="/__editor/apply.js"></script>';
  const editorScript = '<script src="/__editor/editor.js"></script>';
  if (html.includes('</body>')) {
    return html.replace('</body>', `${applyScript}\n${editorScript}\n</body>`);
  }
  return html + applyScript + editorScript;
}

app.get('/', (req, res) => {
  const htmlPath = path.join(SITE_ROOT, 'arweave.net', 'HXCsiM43UywjhhM7oZsIQPYk7nwaxCfuE7QCWZFCzX0.html');
  if (!fs.existsSync(htmlPath)) return res.status(404).send('Site not found');
  let html = fs.readFileSync(htmlPath, 'utf-8');
  html = injectEditor(html);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

module.exports = { app };
