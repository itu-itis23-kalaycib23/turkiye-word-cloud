// Live Word Cloud — single-process Node server (HTTP + WebSocket)
// Routes:  /  (host display)   /join  (participant)   /ws  (realtime)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const { isProfane, fold } = require('./profanity');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, ''); // e.g. https://myapp.onrender.com
const ADMIN_KEY = process.env.ADMIN_KEY || ''; // if set, host must open /?key=ADMIN_KEY to reset/remove
const MAX_LEN = 25;
const MAX_PER_USER = 3;
const MAX_DISTINCT = 600;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const PUBLIC_DIR = fs.existsSync(path.join(__dirname, 'public')) ? path.join(__dirname, 'public') : __dirname;

// ---------- state ----------
let words = new Map(); // key -> { variants: {text: count}, count, first }
let users = new Map(); // clientId -> [keys]
let round = Date.now().toString(36);
let total = 0;

function load() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    words = new Map(d.words);
    users = new Map(d.users);
    round = d.round || round;
    total = d.total || 0;
    console.log(`Loaded ${words.size} words from ${DATA_FILE}`);
  } catch { /* fresh start */ }
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const d = { words: [...words], users: [...users], round, total };
    fs.writeFile(DATA_FILE, JSON.stringify(d), () => {});
  }, 1000);
}
load();

// ---------- text helpers ----------
function clean(raw) {
  return String(raw || '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''); // strip edge punctuation/emoji
}
// "Kebab", "kebab", "KEBAB", "Türk kahvesi", "turk kahvesi" -> same key
const keyOf = (text) => fold(text).replace(/\s+/g, ' ');

function displayText(entry) {
  let best = null, bestN = -1;
  for (const [t, n] of Object.entries(entry.variants)) if (n > bestN) { best = t; bestN = n; }
  return best;
}

function snapshot() {
  return {
    type: 'state',
    round,
    total,
    participants: users.size,
    words: [...words].map(([key, e]) => ({ key, text: displayText(e), count: e.count })),
  };
}

// ---------- realtime ----------
const server = http.createServer(handle);
const wss = new WebSocketServer({ server, path: '/ws' });
let bcastTimer = null;
function broadcast() {
  if (bcastTimer) return;
  bcastTimer = setTimeout(() => { // coalesce bursts, still well under 1s
    bcastTimer = null;
    const msg = JSON.stringify(snapshot());
    for (const c of wss.clients) if (c.readyState === 1) c.send(msg);
  }, 80);
}
wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  ws.send(JSON.stringify(snapshot()));
});
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000);

// ---------- simple IP flood guard (generous: venue Wi-Fi shares one IP) ----------
const hits = new Map();
function flooded(ip) {
  const now = Date.now();
  const h = hits.get(ip) || { n: 0, t: now };
  if (now - h.t > 10000) { h.n = 0; h.t = now; }
  h.n++;
  hits.set(ip, h);
  return h.n > 150;
}
setInterval(() => hits.clear(), 60000);

// ---------- http ----------
function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}
function readJson(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 4096) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}
function joinUrl(req) {
  if (PUBLIC_URL) return PUBLIC_URL + '/join';
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}/join`;
}
function serveFile(res, file, type) {
  fs.readFile(path.join(PUBLIC_DIR, file), (err, buf) => {
    if (err) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, buf, type);
  });
}
const validId = (id) => typeof id === 'string' && /^[\w-]{8,64}$/.test(id);
const isAdmin = (body) => !ADMIN_KEY || body.key === ADMIN_KEY;

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

  if (req.method === 'GET') {
    if (p === '/') return serveFile(res, 'index.html', 'text/html; charset=utf-8');
    if (p === '/join') return serveFile(res, 'join.html', 'text/html; charset=utf-8');
    if (p === '/healthz') return send(res, 200, { ok: true });
    if (p === '/api/info') return send(res, 200, { joinUrl: joinUrl(req), publicUrlSet: !!PUBLIC_URL, adminProtected: !!ADMIN_KEY });
    if (p === '/qr.svg') {
      // The host screen passes its own origin (?u=...) so the QR always matches the URL it was opened at.
      let target = joinUrl(req);
      const u = url.searchParams.get('u');
      if (!PUBLIC_URL && u && u.length < 300 && /^https?:\/\/[^\s<>"]+$/.test(u)) target = u;
      const svg = await QRCode.toString(target, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b0f24', light: '#ffffff' } });
      return send(res, 200, svg, 'image/svg+xml');
    }
    if (p === '/api/me') {
      const id = url.searchParams.get('clientId');
      const mine = validId(id) ? users.get(id) || [] : [];
      return send(res, 200, { round, max: MAX_PER_USER, remaining: MAX_PER_USER - mine.length, sent: mine.map((k) => words.has(k) ? displayText(words.get(k)) : k) });
    }
    return send(res, 404, 'Not found', 'text/plain');
  }

  if (req.method === 'POST') {
    if (flooded(ip)) return send(res, 429, { ok: false, error: 'rate', message: 'Too many requests, try again in a moment.' });
    const body = await readJson(req);

    if (p === '/api/submit') {
      const { clientId } = body;
      if (!validId(clientId)) return send(res, 400, { ok: false, error: 'bad', message: 'Please reload the page.' });
      const text = clean(body.word);
      const fail = (error, message) => send(res, 200, { ok: false, error, message });
      if (!text) return fail('empty', 'Type a word first.');
      if ([...text].length > MAX_LEN) return fail('too_long', `Max ${MAX_LEN} characters.`);
      const mine = users.get(clientId) || [];
      if (mine.length >= MAX_PER_USER) return send(res, 200, { ok: false, error: 'limit', message: `You've already sent ${MAX_PER_USER} words. Thank you!`, sent: mine.map((k) => words.has(k) ? displayText(words.get(k)) : k) });
      if (isProfane(text)) return fail('profanity', "Let's keep it friendly 🙂 Try another word.");
      const key = keyOf(text);
      if (!key) return fail('empty', 'Type a word first.');
      if (mine.includes(key)) return fail('duplicate', 'You already sent that one — try something new!');
      if (!words.has(key) && words.size >= MAX_DISTINCT) return fail('full', 'The cloud is full!');

      const e = words.get(key) || { variants: {}, count: 0 };
      e.count++;
      e.variants[text] = (e.variants[text] || 0) + 1;
      words.set(key, e);
      mine.push(key);
      users.set(clientId, mine);
      total++;
      save();
      broadcast();
      return send(res, 200, { ok: true, text: displayText(e), remaining: MAX_PER_USER - mine.length, sent: mine.map((k) => displayText(words.get(k))) });
    }

    if (p === '/api/reset') {
      if (!isAdmin(body)) return send(res, 403, { ok: false, message: 'Wrong admin key.' });
      words.clear(); users.clear(); total = 0;
      round = Date.now().toString(36);
      save(); broadcast();
      return send(res, 200, { ok: true });
    }

    if (p === '/api/remove') {
      if (!isAdmin(body)) return send(res, 403, { ok: false, message: 'Wrong admin key.' });
      words.delete(String(body.wordKey || ''));
      save(); broadcast();
      return send(res, 200, { ok: true });
    }
  }
  send(res, 404, 'Not found', 'text/plain');
}

server.listen(PORT, () => {
  console.log(`Live Word Cloud running on http://localhost:${PORT}`);
  console.log(`  Host screen:  http://localhost:${PORT}/${ADMIN_KEY ? '?key=' + ADMIN_KEY : ''}`);
  console.log(`  Participants: ${PUBLIC_URL ? PUBLIC_URL + '/join' : 'http://<your-host>/join'}`);
});
