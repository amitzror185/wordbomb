'use strict';
// Serves the game files and runs the online rooms over WebSocket. Rooms live in memory (one instance).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { checker } = require('./words');
const { buildIndex } = require('./board');
const { Room } = require('./room');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;
const MAX_ROOMS = 500;
const EMPTY_ROOM_MS = 5 * 60 * 1000;
const LOBBY_SEAT_MS = 2 * 60 * 1000;

// only these files are public
const FILES = [
  'index.html', 'online.html', 'style.css', 'online/online.css', 'online/client.js', 'LICENSE.txt',
  'js/data/words.js', 'js/supplement.js', 'js/checker.js', 'js/board.js', 'js/tasks.js', 'js/game.js', 'js/ai.js', 'js/ui.js',
];
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.txt': 'text/plain' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') return res.writeHead(200, { 'content-type': 'text/plain' }).end('wordbomb-ok');
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!FILES.includes(file)) return res.writeHead(404).end('not found');
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] + '; charset=utf-8', 'cache-control': 'no-cache' });
  fs.createReadStream(path.join(ROOT, file)).pipe(res);
});

const rooms = new Map(); // code -> { room, sockets: [ws, ws], timer, emptySince, seatTimers }
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
const send = (ws, msg) => ws && ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg));

function broadcast(entry, event) {
  entry.sockets.forEach((ws, i) => send(ws, { t: 'state', state: entry.room.view(i), event }));
}

/** One timer per room. The server alone decides when a bomb explodes and when a countdown ends. */
function schedule(entry) {
  clearTimeout(entry.timer);
  const at = entry.room.nextAlarm();
  if (at === null) return;
  entry.timer = setTimeout(() => {
    const kind = entry.room.checkTime();
    if (kind) update(entry, { kind });
    else schedule(entry);
  }, Math.max(20, at - Date.now()));
}

function update(entry, event) {
  schedule(entry);
  broadcast(entry, event);
}

function cleanName(raw) {
  return String(raw || '').replace(/[\u0000-\u001F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim().slice(0, 14);
}

function newCode() {
  let code;
  do code = String(crypto.randomInt(100000, 1000000));
  while (rooms.has(code));
  return code;
}

function seat(ws, entry, i) {
  const old = entry.sockets[i];
  if (old && old !== ws) {
    old.seat = null;
    old.close(4000, 'replaced');
  }
  entry.sockets[i] = ws;
  entry.emptySince = null;
  clearTimeout(entry.seatTimers[i]);
  ws.seat = { code: entry.room.code, i };
  send(ws, { t: 'joined', code: entry.room.code, token: entry.room.players[i].token });
}

function join(ws, entry, name) {
  const i = entry.room.addPlayer(name, crypto.randomUUID());
  if (i < 0) return send(ws, { t: 'error', code: 'full' });
  seat(ws, entry, i);
  update(entry);
}

function leave(ws) {
  const s = ws.seat;
  const entry = s && rooms.get(s.code);
  ws.seat = null;
  if (!entry) return;
  entry.sockets[s.i] = null;
  entry.room.leave(s.i);
  if (entry.sockets.every((x) => !x)) entry.emptySince = Date.now();
  update(entry, { kind: 'left' });
}

const handlers = {
  create(ws, msg) {
    const name = cleanName(msg.name);
    if (!name) return send(ws, { t: 'error', code: 'name' });
    if (rooms.size >= MAX_ROOMS) return send(ws, { t: 'error', code: 'busy' });
    leave(ws);
    const entry = { room: new Room(newCode()), sockets: [null, null], seatTimers: [], emptySince: null };
    rooms.set(entry.room.code, entry);
    join(ws, entry, name);
  },
  join(ws, msg) {
    const name = cleanName(msg.name);
    if (!name) return send(ws, { t: 'error', code: 'name' });
    const entry = rooms.get(String(msg.code));
    if (!entry) {
      // slow down guessing of room codes
      if (++ws.misses > 8) ws.close(4008, 'too many attempts');
      return send(ws, { t: 'error', code: 'noroom' });
    }
    leave(ws);
    join(ws, entry, name);
  },
  resume(ws, msg) {
    const entry = rooms.get(String(msg.code));
    const i = entry ? entry.room.players.findIndex((p) => p && p.token && p.token === msg.token) : -1;
    if (i < 0) return send(ws, { t: 'error', code: 'gone' });
    seat(ws, entry, i);
    entry.room.checkTime();
    entry.room.setConnected(i, true);
    update(entry); // the deadline is untouched: refreshing never resets the clock
  },
  ready(ws, msg, entry, i) {
    entry.room.setReady(i, msg.ready);
    update(entry, entry.room.status === 'playing' && entry.room.turnNo === 1 ? { kind: 'start' } : undefined);
  },
  submit(ws, msg, entry, i) {
    const res = entry.room.submit(i, msg.word, msg.turnNo);
    if (res.ok) update(entry, { kind: 'word', player: i, word: res.word });
    else {
      send(ws, { t: 'rejected', ...res });
      if (res.code === 'over' || res.event) update(entry, res.event && { kind: res.event });
    }
  },
  leave(ws) {
    leave(ws);
  },
};

wss.on('connection', (ws) => {
  ws.alive = true;
  ws.misses = 0;
  let budget = 20;
  const refill = setInterval(() => (budget = 20), 2000);
  ws.on('pong', () => (ws.alive = true));
  ws.on('error', () => {});
  ws.on('message', (data) => {
    if (--budget < 0) return;
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (!msg || !Object.hasOwn(handlers, msg.t)) return;
    if (msg.t === 'ready' || msg.t === 'submit') {
      const entry = ws.seat && rooms.get(ws.seat.code);
      if (entry) handlers[msg.t](ws, msg, entry, ws.seat.i);
    } else handlers[msg.t](ws, msg);
  });
  ws.on('close', () => {
    clearInterval(refill);
    const s = ws.seat;
    const entry = s && rooms.get(s.code);
    if (!entry || entry.sockets[s.i] !== ws) return;
    entry.sockets[s.i] = null;
    entry.room.setConnected(s.i, false);
    if (entry.sockets.every((x) => !x)) entry.emptySince = Date.now();
    if (entry.room.status === 'lobby') {
      entry.seatTimers[s.i] = setTimeout(() => {
        entry.room.leave(s.i);
        update(entry);
      }, LOBBY_SEAT_MS);
    }
    update(entry);
  });
});

// notice dead connections quickly, and drop abandoned rooms
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) ws.terminate();
    else {
      ws.alive = false;
      ws.ping();
    }
  }
  for (const [code, entry] of rooms) {
    if (entry.emptySince && Date.now() - entry.emptySince > EMPTY_ROOM_MS) {
      clearTimeout(entry.timer);
      rooms.delete(code);
    }
  }
}, 5000);

checker.load().then(() => {
  buildIndex();
  server.listen(PORT, () => console.log(`Word Bomb: http://localhost:${PORT}`));
});
