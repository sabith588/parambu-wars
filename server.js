// Parambu Wars server: serves the game files and relays room messages over WebSocket.
//   npm install && npm start     ->  http://localhost:8080
// The player who creates a room is the host: their browser runs the bots, pickups and match clock.
// This server only manages rooms and forwards messages, so it is tiny and cheap to host.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const ROOT = __dirname;
const MAX_PLAYERS = 8;
const BLOCKED = new Set(['server.js', 'package.json', 'package-lock.json', 'readme.md']);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon', '.txt': 'text/plain',
};

const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(ROOT, p));
  const rel = path.relative(ROOT, file);
  if (rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep)[0] === 'node_modules' || BLOCKED.has(rel.toLowerCase())) {
    res.writeHead(404); res.end('Not found'); return;
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });
const rooms = new Map();
let nextId = 1;

const clean = (s, n = 16) => String(s ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, n);
const int = (v, lo, hi, d) => { v = Math.floor(Number(v)); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
const cleanLook = l => ({
  c: int(l && l.c, 0, 30, 0),
  shirt: l && l.shirt != null ? int(l.shirt, 0, 0xffffff, null) : null,
  bottom: l && l.bottom != null ? int(l.bottom, 0, 0xffffff, null) : null,
});
const cleanSettings = (s, old) => ({
  bots: int(s && s.bots, 0, 6, old ? old.bots : 2),
  time: [120, 180, 300].includes(Number(s && s.time)) ? Number(s.time) : (old ? old.time : 180),
  map: ['island', 'arena'].includes(s && s.map) ? s.map : (old ? old.map : 'island'),
  diff: ['easy', 'medium', 'hard'].includes(s && s.diff) ? s.diff : (old ? old.diff : 'medium'),
});

function send(ws, o) { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }
function broadcast(room, o, exceptId) { for (const p of room.players.values()) if (p.id !== exceptId) send(p.ws, o); }
const playerList = room => [...room.players.values()].map(p => ({ id: p.id, name: p.name, look: p.look, host: p.id === room.host }));
function roomInfo(room) { return { code: room.code, host: room.host, players: playerList(room), settings: room.settings, started: room.started }; }

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (;;) {
    let c = ''; for (let i = 0; i < 4; i++) c += A[Math.floor(Math.random() * A.length)];
    if (!rooms.has(c)) return c;
  }
}

function leave(ws) {
  const room = ws.room; if (!room) return;
  ws.room = null;
  room.players.delete(ws.id);
  if (ws.id === room.host || room.players.size === 0) {
    broadcast(room, { t: 'closed' });
    for (const p of room.players.values()) p.ws.room = null;
    rooms.delete(room.code);
  } else {
    broadcast(room, { t: 'left', id: ws.id });
    broadcast(room, { t: 'players', ...roomInfo(room) });
  }
}

wss.on('connection', ws => {
  ws.id = 'c' + (nextId++);
  ws.room = null; ws.alive = true; ws.count = 0; ws.tick = Date.now();
  ws.on('pong', () => { ws.alive = true; });
  send(ws, { t: 'hello', id: ws.id });

  ws.on('message', raw => {
    const now = Date.now();
    if (now - ws.tick > 1000) { ws.tick = now; ws.count = 0; }
    if (++ws.count > 240) return; // flood guard
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    const room = ws.room;

    switch (m.t) {
      case 'create': {
        if (room) leave(ws);
        const r = { code: newCode(), host: ws.id, players: new Map(), settings: cleanSettings(m.settings), started: false, seed: 1 };
        ws.name = clean(m.name) || 'Player'; ws.look = cleanLook(m.look);
        r.players.set(ws.id, { id: ws.id, ws, name: ws.name, look: ws.look });
        ws.room = r; rooms.set(r.code, r);
        send(ws, { t: 'joined', you: ws.id, ...roomInfo(r) });
        break;
      }
      case 'join': {
        const r = rooms.get(String(m.code || '').toUpperCase().trim());
        if (!r) { send(ws, { t: 'error', msg: 'Room not found. Check the code.' }); break; }
        if (r.started) { send(ws, { t: 'error', msg: 'That match has already started.' }); break; }
        if (r.players.size >= MAX_PLAYERS) { send(ws, { t: 'error', msg: 'Room is full.' }); break; }
        if (room) leave(ws);
        ws.name = clean(m.name) || 'Player'; ws.look = cleanLook(m.look);
        r.players.set(ws.id, { id: ws.id, ws, name: ws.name, look: ws.look });
        ws.room = r;
        send(ws, { t: 'joined', you: ws.id, ...roomInfo(r) });
        broadcast(r, { t: 'players', ...roomInfo(r) }, ws.id);
        break;
      }
      case 'list': {
        const list = [...rooms.values()].filter(r => !r.started && r.players.size < MAX_PLAYERS)
          .map(r => ({ code: r.code, host: r.players.get(r.host).name, n: r.players.size, max: MAX_PLAYERS }));
        send(ws, { t: 'rooms', rooms: list.slice(0, 20) });
        break;
      }
      case 'look': {
        if (!room) break;
        const p = room.players.get(ws.id);
        p.name = clean(m.name) || p.name; p.look = cleanLook(m.look);
        broadcast(room, { t: 'players', ...roomInfo(room) });
        break;
      }
      case 'settings': {
        if (!room || room.host !== ws.id || room.started) break;
        room.settings = cleanSettings(m.settings, room.settings);
        broadcast(room, { t: 'players', ...roomInfo(room) });
        break;
      }
      case 'start': {
        if (!room || room.host !== ws.id || room.started) break;
        room.started = true; room.seed = 1 + Math.floor(Math.random() * 1e6);
        broadcast(room, { t: 'start', hostId: room.host, seed: room.seed, settings: room.settings, players: playerList(room).map(p => ({ id: p.id, name: p.name, look: p.look })) });
        break;
      }
      case 'lobby': {
        if (!room || room.host !== ws.id) break;
        room.started = false;
        broadcast(room, { t: 'players', ...roomInfo(room) });
        broadcast(room, { t: 'lobby' });
        break;
      }
      case 'leave': leave(ws); break;
      case 'ping': send(ws, { t: 'pong', ts: m.ts }); break;
      case 'm': { // in-game message relay
        if (!room || !m.d || typeof m.d !== 'object') break;
        const out = { t: 'm', from: ws.id, d: m.d };
        if (m.to && m.to !== 'all') { const p = room.players.get(m.to); if (p) send(p.ws, out); }
        else broadcast(room, out, ws.id);
        break;
      }
    }
  });
  ws.on('close', () => leave(ws));
  ws.on('error', () => {});
});

setInterval(() => {
  for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch (e) { /* ignore */ } }
}, 20000);

server.listen(PORT, () => {
  const nets = require('os').networkInterfaces(), ips = [];
  for (const k of Object.keys(nets)) for (const n of nets[k]) if (n.family === 'IPv4' && !n.internal) ips.push(n.address);
  console.log(`Parambu Wars is running:\n  This computer : http://localhost:${PORT}`);
  ips.forEach(ip => console.log(`  Same Wi-Fi    : http://${ip}:${PORT}   (friends and phones open this)`));
});
