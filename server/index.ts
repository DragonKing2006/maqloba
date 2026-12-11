// MAQLOUBA — authoritative multiplayer server.
// Plain Node 24 (runs this TypeScript directly) + the `ws` package. No accounts, no database, no usernames.
//
// The server runs the same Sim as single player and owns: rooms, seats, vegetable picks, readiness,
// match start, heat, the chef and every hazard, hits, the one bag (pickup/steal/drop), escapes and the winner.
// Clients only report their own body pose (validated by Sim.acceptPose) and ask to steal.

import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { Sim, type Pose, type SimEvent } from '../src/shared/sim.ts';
import { CFG, VEGS, type Veg } from '../src/shared/config.ts';
import { viewOf, MAX_PLAYERS, MIN_PLAYERS, type ClientMsg, type ServerMsg, type LobbySeat } from '../src/shared/protocol.ts';

const PORT = Number(process.env.PORT ?? 8790);
const GRACE = Number(process.env.RECONNECT_GRACE ?? 20);           // seconds a dropped player keeps their seat
const HEAT = Number(process.env.HEAT_SECONDS ?? CFG.heatSeconds);
const ORIGINS = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const MAX_ROOMS = Number(process.env.MAX_ROOMS ?? 300);
const MAX_SOCKETS = Number(process.env.MAX_SOCKETS ?? 1000);
const RESULT_PAUSE = 9;                                             // seconds on the result screen before the lobby returns

interface Player {
  id: string; token: string; ws: WebSocket | null; room: Room | null;
  veg: Veg | null; ready: boolean; awayAt: number; badJoins: number; owl: number;
}
interface Room {
  code: string; host: string; players: Player[]; state: 'lobby' | 'match';
  sim: Sim | null; acc: number; steps: number; ev: SimEvent[]; endAt: number;
}

const byToken = new Map<string, Player>();
const rooms = new Map<string, Room>();
const now = () => performance.now() / 1000;
const rid = (n: number) => randomBytes(n).toString('base64url');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const online = (p: Player) => !!p.ws && p.ws.readyState === WebSocket.OPEN;

function send(p: Player, m: ServerMsg) { if (online(p)) p.ws!.send(JSON.stringify(m)); }
function sendAll(room: Room, m: ServerMsg) { const s = JSON.stringify(m); for (const p of room.players) if (online(p)) p.ws!.send(s); }

// ---------------- lobby ----------------
function syncLobby(room: Room) {
  const seats: LobbySeat[] = room.players.map((p) => ({ id: p.id, veg: p.veg, ready: p.ready, online: online(p), host: p.id === room.host }));
  for (const p of room.players) send(p, { t: 'lobby', code: room.code, you: p.id, state: room.state, seats });
}

function newCode() {
  const A = 'BCDFGHJKLMNPQRSTVWXZ';   // no vowels: no accidental words, no 0/O or 1/I confusion
  for (;;) { const c = Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join(''); if (!rooms.has(c)) return c; }
}

function joinRoom(p: Player, room: Room) {
  p.room = room; p.ready = false;
  const taken = new Set(room.players.map((q) => q.veg));
  p.veg = VEGS.find((v) => !taken.has(v)) ?? null;   // start on a free vegetable; the player can change it
  room.players.push(p);
  syncLobby(room);
}

function leaveRoom(p: Player, why: 'left' | 'timeout') {
  const room = p.room;
  if (!room) return;
  room.sim?.removePlayer(p.id);
  room.players = room.players.filter((q) => q !== p);
  p.room = null; p.veg = null; p.ready = false;
  if (why === 'left') send(p, { t: 'left' });
  if (!room.players.length) { rooms.delete(room.code); return; }
  if (room.host === p.id) room.host = room.players[0].id;
  syncLobby(room);
}

function startMatch(room: Room) {
  const seed = (Math.random() * 2 ** 31) | 0;
  const sim = new Sim({ seed, remote: true, heatSeconds: HEAT });
  room.players.forEach((p, i) => sim.addPlayer(p.id, p.veg!, i));
  Object.assign(room, { state: 'match', sim, acc: 0, steps: 0, ev: [], endAt: 0 });
  for (const p of room.players) send(p, { t: 'start', seed, you: p.id });
  syncLobby(room);
}

function backToLobby(room: Room) {
  Object.assign(room, { state: 'lobby', sim: null, ev: [], endAt: 0 });
  for (const p of room.players) p.ready = false;
  syncLobby(room);
}

// ---------------- messages ----------------
function handle(p: Player, m: ClientMsg) {
  const room = p.room;
  switch (m.t) {
    case 'ping': {
      const ts = num(m.ts) ?? 0;
      const rtt = num(m.rtt);
      if (rtt !== null) p.owl = Math.min(0.2, Math.max(0, rtt / 2000));
      return send(p, { t: 'pong', ts, st: room?.sim?.t ?? 0 });
    }
    case 'create': {
      if (rooms.size >= MAX_ROOMS) return send(p, { t: 'error', msg: 'THE SERVER IS FULL, TRY AGAIN SOON' });
      if (room) leaveRoom(p, 'left');
      const r: Room = { code: newCode(), host: p.id, players: [], state: 'lobby', sim: null, acc: 0, steps: 0, ev: [], endAt: 0 };
      rooms.set(r.code, r);
      return joinRoom(p, r);
    }
    case 'join': {
      const code = String(m.code ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      const r = rooms.get(code);
      if (!r) { if (++p.badJoins > 8) p.ws?.terminate(); return send(p, { t: 'error', msg: 'NO ROOM WITH THAT CODE' }); }
      if (r === room) return syncLobby(r);
      if (r.state !== 'lobby') return send(p, { t: 'error', msg: 'THAT MATCH HAS ALREADY STARTED' });
      if (r.players.length >= MAX_PLAYERS) return send(p, { t: 'error', msg: 'THAT ROOM IS FULL (3/3)' });
      if (room) leaveRoom(p, 'left');
      return joinRoom(p, r);
    }
    case 'leave': return leaveRoom(p, 'left');
    case 'pick': {
      if (!room || room.state !== 'lobby' || !VEGS.includes(m.veg)) return;
      if (room.players.some((q) => q !== p && q.veg === m.veg)) return send(p, { t: 'error', msg: 'THAT VEGETABLE IS TAKEN' });
      p.veg = m.veg; p.ready = false;
      return syncLobby(room);
    }
    case 'ready': if (room && room.state === 'lobby' && p.veg) { p.ready = !!m.ready; syncLobby(room); } return;
    case 'start': {
      if (!room || room.state !== 'lobby') return;
      if (room.host !== p.id) return send(p, { t: 'error', msg: 'ONLY THE HOST CAN START' });
      const on = room.players.filter(online);
      if (on.length < MIN_PLAYERS) return send(p, { t: 'error', msg: 'NEED AT LEAST 2 PLAYERS' });
      if (on.length !== room.players.length) return send(p, { t: 'error', msg: 'WAITING FOR A PLAYER TO RECONNECT' });
      if (!room.players.every((q) => q.ready && q.veg)) return send(p, { t: 'error', msg: 'EVERYONE MUST BE READY' });
      return startMatch(room);
    }
    case 'pose': {
      const sim = room?.sim, sp = sim?.get(p.id), q = m.p as Pose | undefined;
      if (!sim || !sp || !q || typeof q !== 'object' || sim.phase !== 'play') return;
      const stamp = Math.max(sp.hist.length ? sp.hist[sp.hist.length - 1].t : 0, sim.t - p.owl);
      sim.acceptPose(sp, q, num(m.tp) ?? -1, stamp);
      return;
    }
    case 'steal': { const sp = room?.sim?.get(p.id); if (sp) sp.stealReq = true; return; }
    case 'rematch': if (room && room.state === 'match' && room.sim?.phase === 'ended' && room.host === p.id) backToLobby(room); return;
  }
}

// ---------------- simulation loop ----------------
const SNAP_EVERY = Math.round(CFG.stepHz / CFG.netHz);

function tickRoom(room: Room, dt: number) {
  const sim = room.sim!;
  room.acc = Math.min(room.acc + dt, 0.25);
  while (room.acc >= 1 / CFG.stepHz) {
    room.acc -= 1 / CFG.stepHz;
    room.ev.push(...sim.step());
    if (++room.steps % SNAP_EVERY === 0) {
      sendAll(room, { t: 'snap', v: viewOf(sim), ev: room.ev });
      room.ev = [];
    }
  }
  if (sim.phase === 'ended') {
    if (!room.endAt) { room.endAt = now(); sendAll(room, { t: 'snap', v: viewOf(sim), ev: room.ev }); room.ev = []; }
    else if (now() - room.endAt > RESULT_PAUSE) backToLobby(room);
  }
}

// ---------------- connections ----------------
function originAllowed(origin: string | undefined) {
  if (!ORIGINS.length) return true;
  if (!origin) return false;
  let host = '';
  try { host = new URL(origin).hostname; } catch { return false; }
  return ORIGINS.some((o) => (o.startsWith('*.') ? host.endsWith(o.slice(1)) : origin === o || host === o));
}

const http = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: byToken.size })); return; }
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end('MAQLOUBA multiplayer server is running. Connect with the game.\n');
});
const wss = new WebSocketServer({ server: http, maxPayload: 2048, verifyClient: (info: { origin: string }) => originAllowed(info.origin) });

wss.on('error', (e) => console.error('[ws server]', e.message));
wss.on('connection', (ws) => {
  let me: Player | null = null;
  ws.on('error', () => {});   // broken frames must never crash the process
  if (wss.clients.size > MAX_SOCKETS) { ws.close(1013, 'server full'); return; }
  const hello = setTimeout(() => { if (!me) ws.terminate(); }, 5000);
  // Token bucket: ~45 messages/s with bursts of 70 (the game sends ~21/s while playing).
  let tokens = 70, refill = Date.now();
  ws.on('message', (raw) => {
    const n = Date.now();
    tokens = Math.min(70, tokens + (n - refill) * 0.045); refill = n;
    if (--tokens < 0) { ws.terminate(); return; }
    let m: ClientMsg;
    try { m = JSON.parse(String(raw)); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (!me) {
      if (m.t !== 'hello') return;
      clearTimeout(hello);
      const back = typeof m.token === 'string' ? byToken.get(m.token) : undefined;
      if (back && !online(back)) {
        me = back; me.ws = ws; me.awayAt = 0;
        send(me, { t: 'welcome', id: me.id, token: me.token });
        const room = me.room;
        if (room) {
          const sp = room.sim?.get(me.id);
          if (room.state === 'match' && room.sim && sp) {
            if (sp.status === 'gone' && room.sim.phase === 'play') { sp.status = 'in'; room.sim.resetToStart(sp); }
            send(me, { t: 'start', seed: 0, you: me.id });
          }
          syncLobby(room);
        }
        return;
      }
      me = { id: rid(6), token: rid(18), ws, room: null, veg: null, ready: false, awayAt: 0, badJoins: 0, owl: 0.05 };
      byToken.set(me.token, me);
      send(me, { t: 'welcome', id: me.id, token: me.token });
      return;
    }
    handle(me, m);
  });
  ws.on('close', () => {
    if (!me || me.ws !== ws) return;
    me.ws = null; me.awayAt = now();
    const room = me.room;
    if (room) {
      // The bag never leaves with a player: drop it now; the avatar is frozen until they return.
      const sp = room.sim?.get(me.id);
      if (sp && sp.status === 'in') { room.sim!.removePlayer(me.id); }
      syncLobby(room);
    }
  });
});

let last = now();
setInterval(() => {
  const t = now(), dt = Math.min(0.25, t - last);
  last = t;
  for (const room of rooms.values()) {
    if (room.state !== 'match' || !room.sim) continue;
    try { tickRoom(room, dt); } catch (e) { console.error('[room]', room.code, e); backToLobby(room); }
  }
  for (const p of byToken.values()) {
    if (p.ws || !p.awayAt) continue;
    const away = t - p.awayAt;
    if (p.room && p.room.state === 'lobby' && away > 6) leaveRoom(p, 'timeout');
    if (away > GRACE) { if (p.room) leaveRoom(p, 'timeout'); byToken.delete(p.token); }
  }
}, 1000 / CFG.stepHz);

process.on('uncaughtException', (e) => console.error('[uncaught]', e));
http.listen(PORT, () => {
  console.log(`MAQLOUBA server on :${PORT} (heat ${HEAT}s, grace ${GRACE}s, origins: ${ORIGINS.join(', ') || 'any'})`);
});
