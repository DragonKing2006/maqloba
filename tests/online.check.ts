// Real online test: starts the actual server, connects real WebSocket clients that play with the
// same move() code as the browser (plus a small autopilot that obeys the chef), and checks the
// authoritative rules end to end.   Run: node tests/online.check.ts
import { spawn, type ChildProcess } from 'node:child_process';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { move, NO_INPUT, type Input, type Pose, type SimEvent } from '../src/shared/sim.ts';
import { CFG, type Veg } from '../src/shared/config.ts';
import { BAG_SPAWN, EXIT, FLOOR_Y, LADDERS, floorOf } from '../src/shared/map.ts';
import type { ServerMsg, View, LobbySeat } from '../src/shared/protocol.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let n = 0; const ok = (s: string) => console.log(`ok ${++n} - ${s}`);

function startServer(port: number, env: Record<string, string> = {}): Promise<ChildProcess> {
  return new Promise((res, rej) => {
    const p = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout!.on('data', (d) => { if (String(d).includes('MAQLOUBA server on')) res(p); });
    p.stderr!.on('data', (d) => process.stderr.write(`[server] ${d}`));
    p.on('exit', (c) => rej(new Error(`server exited ${c}`)));
  });
}

class Bot {
  ws!: WebSocket; id = ''; code = ''; seats: LobbySeat[] = []; errors: string[] = [];
  view: View | null = null; viewAt = 0; events: SimEvent[] = [];
  pose: Pose | null = null; tp = -1; started = false;
  goal: 'idle' | 'bag' | 'escape' | 'chase' = 'idle';
  stealing = false;
  stealTimes: number[] = [];
  private timer: NodeJS.Timeout | null = null; private sendAcc = 0; private stealAcc = 0;
  readonly port: number; readonly name: string;
  constructor(port: number, name: string) { this.port = port; this.name = name; }

  open() {
    return new Promise<void>((res) => {
      this.ws = new WebSocket(`ws://127.0.0.1:${this.port}`);
      this.ws.on('open', () => this.send({ t: 'hello' }));
      this.ws.on('message', (raw) => {
        const m = JSON.parse(String(raw)) as ServerMsg;
        if (m.t === 'welcome') { this.id = m.id; res(); }
        if (m.t === 'lobby') { this.code = m.code; this.seats = m.seats; }
        if (m.t === 'error') this.errors.push(m.msg);
        if (m.t === 'start') this.started = true;
        if (m.t === 'snap') this.onSnap(m.v, m.ev);
      });
    });
  }
  send(m: object) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  get me() { return this.view?.pl.find((p) => p.id === this.id); }
  serverNow() { return (this.view?.t ?? 0) + (performance.now() - this.viewAt) / 1000; }

  private onSnap(v: View, ev: SimEvent[]) {
    this.view = v; this.viewAt = performance.now(); this.events.push(...ev);
    for (const e of ev) if (e.e === 'steal') this.stealTimes.push(v.t);
    const me = v.pl.find((p) => p.id === this.id);
    if (me && me.tp !== this.tp) { this.tp = me.tp; this.pose = { x: me.x, y: me.y, z: me.z, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true, crouch: false, ladder: me.l }; }
  }

  // Autopilot: the same fixed-step movement as the browser, reported at 20 Hz.
  play() {
    const dt = 1 / CFG.stepHz;
    this.timer = setInterval(() => {
      const v = this.view, me = this.me, p = this.pose;
      if (!v || !me || !p || v.ph !== 'play' || me.st !== 'in') return;
      const stunned = this.serverNow() < me.su;
      move(p, stunned ? NO_INPUT : this.think(v, p), dt);
      this.sendAcc += dt;
      if (this.sendAcc >= 1 / CFG.netHz) { this.sendAcc = 0; this.send({ t: 'pose', tp: this.tp, p }); }
      if (this.stealing && (this.stealAcc += dt) > 0.25) { this.stealAcc = 0; this.send({ t: 'steal' }); }
    }, 1000 / CFG.stepHz);
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  private think(v: View, p: Pose): Input {
    const i: Input = { ...NO_INPUT };
    const f = floorOf(p.y);
    if (f === 0 && v.f1.ph !== 'safe' && p.ladder < 0) return i;            // freeze while watched
    if (f === 0 && v.f1.ph === 'safe' && v.f1.until - this.serverNow() < 0.35 && p.ladder < 0) return i; // about to turn
    if (f === 0 && v.f1.ph !== 'safe' && p.ladder >= 0) return i;          // hold on the ladder too
    if (f === 2 && p.ladder < 0 && v.spoon.ph !== 'rest') {
      if (v.spoon.kind === 'high') { i.crouch = true; return i; }
      if (v.spoon.ph === 'sweep') {   // time the jump: the arm reaches my angle in ~0.1–0.3 s
        const w = (2 * Math.PI) / CFG.spoonSweepTime * v.spoon.dir;
        const a = v.spoon.a0 + w * (this.serverNow() - v.spoon.t0);
        let d = (Math.atan2(p.z, p.x) - a) * Math.sign(w); d = ((d % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        if (d / Math.abs(w) < 0.3 && d / Math.abs(w) > 0.08 && p.ground) i.jump = true;
      }
      return i;
    }
    if (f === 1 && p.ladder < 0) {   // dodge salt warning circles like a player would
      const now = this.serverNow();
      const threat = v.salts.find((q) => !q.done && q.impactAt > now && Math.hypot(q.x - p.x, q.z - p.z) < CFG.saltRadius + 0.9);
      if (threat) { const dx = p.x - threat.x, dz = p.z - threat.z, d = Math.hypot(dx, dz) || 1; i.mx = dx / d; i.mz = dz / d; return i; }
    }
    let tx = 0, tz = 0, push = false;
    const L0 = LADDERS[0], L1 = LADDERS[1];
    if (p.ladder >= 0) { const l = LADDERS[p.ladder]; i.mx = Math.cos(l.ang); i.mz = Math.sin(l.ang); return i; }
    if (f === 0) { tx = L0.x - 0.4; tz = 0; push = true; }
    else if (f === 1) {
      const needBag = (this.goal === 'bag' || this.goal === 'escape') && v.bag.h !== this.id;
      if (this.goal === 'chase' && v.bag.h && v.bag.h !== this.id) { const h = v.pl.find((q) => q.id === v.bag.h)!; tx = h.x; tz = h.z; }
      else if (needBag && floorOf(v.bag.y) === 1) { tx = v.bag.x; tz = v.bag.z; }
      else if (this.goal === 'escape' && v.bag.h === this.id) { tx = L1.x + 0.4; tz = 0; push = true; }
      else return i;
    } else if (f === 2) {
      if (v.bag.h !== this.id) return i;
      tx = 9.4; tz = p.x < 1.2 ? 1.8 : 0;   // go around the spoon's centre post
      if (p.x > 9.0 && p.ground) i.jump = true;        // running jump through the golden ring
      if (p.x > 9.0) { i.mx = 1; return i; }
    }
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d > 0.15 || push) { i.mx = d > 0 ? dx / d : 0; i.mz = d > 0 ? dz / d : 0; }
    if (push && d < 0.6) { const l = f === 0 ? L0 : L1; i.mx = Math.cos(l.ang); i.mz = Math.sin(l.ang); }
    return i;
  }
  close() { this.stop(); this.ws.close(); }
}

async function until(cond: () => boolean, ms: number, what: string) {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`); await sleep(50); }
}

async function lobby(port: number, vegs: Veg[]) {
  const bots = vegs.map((v, i) => new Bot(port, `${v}${i}`));
  for (const b of bots) await b.open();
  bots[0].send({ t: 'create' });
  await until(() => !!bots[0].code, 3000, 'room created');
  for (const b of bots.slice(1)) b.send({ t: 'join', code: bots[0].code });
  await until(() => bots.every((b) => b.seats.length === bots.length), 3000, 'all joined');
  vegs.forEach((v, i) => bots[i].send({ t: 'pick', veg: v }));
  await sleep(200);
  bots.forEach((b) => b.send({ t: 'ready', ready: true }));
  await until(() => bots[0].seats.every((s) => s.ready), 3000, 'all ready');
  return bots;
}

const procs: ChildProcess[] = [];
try {
  // ======================================================== server 1: normal heat
  const P1 = 8811;
  procs.push(await startServer(P1));

  // ---- lobby rules
  {
    const a = new Bot(P1, 'a'), b = new Bot(P1, 'b'), c = new Bot(P1, 'c'), d = new Bot(P1, 'd');
    for (const x of [a, b, c, d]) await x.open();
    a.send({ t: 'create' }); await until(() => !!a.code, 3000, 'create');
    assert.match(a.code, /^[A-Z]{4}$/); ok('room code is 4 letters');
    b.send({ t: 'join', code: 'ZZZZ' }); await until(() => b.errors.length > 0, 2000, 'bad code error'); ok('bad room code is refused');
    b.send({ t: 'join', code: a.code.toLowerCase() }); c.send({ t: 'join', code: a.code });
    await until(() => a.seats.length === 3, 2000, '3 in room'); ok('three players join with the room code');
    d.send({ t: 'join', code: a.code }); await until(() => d.errors.some((e) => e.includes('FULL')), 2000, 'room full'); ok('a fourth player is refused (3/3)');
    await sleep(150);
    const vegs = a.seats.map((s) => s.veg); assert.equal(new Set(vegs).size, 3); ok('each player starts on a different vegetable');
    b.send({ t: 'pick', veg: a.seats[0].veg }); await until(() => b.errors.some((e) => e.includes('TAKEN')), 2000, 'taken');
    ok('a vegetable already taken cannot be picked');
    a.send({ t: 'start' }); await until(() => a.errors.some((e) => e.includes('READY')), 2000, 'not ready'); ok('cannot start before everyone is ready');
    for (const x of [a, b, c]) x.send({ t: 'ready', ready: true });
    await until(() => a.seats.every((s) => s.ready), 2000, 'ready');
    b.send({ t: 'start' }); await until(() => b.errors.some((e) => e.includes('HOST')), 2000, 'host only'); ok('only the host can start');
    a.send({ t: 'start' }); await until(() => a.started && b.started && c.started, 3000, 'started'); ok('host starts a 3-player match');
    d.send({ t: 'join', code: a.code }); await until(() => d.errors.some((e) => e.includes('STARTED') || e.includes('FULL')), 2000, 'started refuse'); ok('nobody can join a running match');
    await until(() => !!a.view && !!b.view, 3000, 'snapshots');
    assert.equal(a.view!.pl.length, 3); ok('all clients receive authoritative snapshots');
    [a, b, c, d].forEach((x) => x.close());
  }

  // ---- 3 players race; steals; one winner
  {
    const bots = await lobby(P1, ['potato', 'eggplant', 'cauliflower']);
    bots[0].send({ t: 'start' });
    await until(() => bots.every((b) => b.view), 4000, 'match snaps');
    bots[0].goal = 'escape'; bots[1].goal = 'chase'; bots[1].stealing = true; bots[2].goal = 'escape';
    bots.forEach((b) => b.play());
    await until(() => bots.some((b) => (b.view?.bag.h ?? null) !== null), 90000, 'someone picks the bag');
    ok(`the bag was picked up online (holder ${bots[0].view!.bag.h === bots[0].id ? 'potato' : bots[0].view!.bag.h === bots[1].id ? 'eggplant' : 'cauliflower'})`);
    const allEv = () => bots[0].events;
    await until(() => bots[0].view!.ph === 'ended', 170000, 'match end');
    const w = bots.map((b) => b.view!.winner);
    assert.ok(w.every((x) => x === w[0])); ok('every client sees the same result');
    const ends = allEv().filter((e) => e.e === 'end'); assert.equal(ends.length, 1); ok('exactly one end event');
    if (w[0]) {
      const wp = bots[0].view!.pl.find((p) => p.id === w[0])!;
      assert.equal(wp.st, 'escaped'); assert.equal(bots[0].view!.pl.filter((p) => p.st === 'escaped').length, 1);
      ok(`one winner escaped through the ring (${wp.veg}); nobody else escaped`);
    } else ok('no winner (everyone cooked) — allowed outcome');
    const steals = allEv().filter((e) => e.e === 'steal').length, picks = allEv().filter((e) => e.e === 'pickup').length, hits = allEv().filter((e) => e.e === 'saltHit' || e.e === 'spoonHit' || e.e === 'detect').length;
    console.log(`   events seen: ${picks} pickups, ${steals} steals, ${hits} hazard hits`);
    bots.forEach((b) => b.close());
  }

  // ---- disconnect while carrying the bag
  {
    const bots = await lobby(P1, ['potato', 'eggplant']);
    bots[0].send({ t: 'start' });
    await until(() => bots.every((b) => b.view), 4000, 'snaps');
    bots[0].goal = 'bag'; bots[0].play();
    await until(() => bots[1].view!.bag.h === bots[0].id, 90000, 'bot0 holds the bag');
    bots[0].close();
    await until(() => bots[1].view!.bag.h === null, 3000, 'bag dropped on disconnect');
    const b = bots[1].view!.bag;
    assert.ok(Number.isFinite(b.x) && FLOOR_Y.some((y) => Math.abs(b.y - y) < 0.01)); ok('disconnect while carrying: the bag drops onto a floor, not lost');
    bots[1].goal = 'bag'; bots[1].play();
    await until(() => bots[1].view!.bag.h === bots[1].id, 90000, 'other player picks it');
    ok('the remaining player can pick up the same bag');
    bots[1].close();
  }
  // ---- stealing online: proximity, ownership transfer, protection window
  {
    const bots = await lobby(P1, ['potato', 'cauliflower']);
    bots[0].send({ t: 'start' });
    await until(() => bots.every((b) => b.view), 4000, 'snaps');
    bots[0].goal = 'bag'; bots[0].play();
    await until(() => bots[1].view!.bag.h === bots[0].id, 90000, 'potato holds the bag');
    bots[1].goal = 'chase'; bots[1].stealing = true; bots[1].play();
    await until(() => bots[1].view!.bag.h === bots[1].id, 120000, 'cauliflower steals it');
    ok('steal (C) works online when close enough; ownership moves to the thief');
    bots[0].goal = 'chase'; bots[0].stealing = true;
    await until(() => bots[0].events.filter((e) => e.e === 'steal').length >= 3, 60000, 'steal back and forth');
    // protection: consecutive steals never closer than 1.5 s of match time
    const stealT = bots[0].stealTimes;
    for (let i = 1; i < stealT.length; i++) assert.ok(stealT[i] - stealT[i - 1] >= CFG.stealProtect - 0.06, `steals ${stealT[i - 1]} → ${stealT[i]}`);
    ok(`steal protection holds (${stealT.length} steals, ≥ ${CFG.stealProtect}s apart)`);
    const ids = new Set(bots[0].view!.pl.map((p) => p.id)); assert.ok(bots[0].view!.bag.h === null || ids.has(bots[0].view!.bag.h!));
    ok('still exactly one bag with one valid holder');
    bots.forEach((b) => b.close());
  }
  console.log(`   (bag spawn ${BAG_SPAWN.x},${BAG_SPAWN.y},${BAG_SPAWN.z}; exit ${EXIT.x.toFixed(1)},${EXIT.y.toFixed(1)})`);

  // ======================================================== server 2: short heat → no winner
  const P2 = 8812;
  procs.push(await startServer(P2, { HEAT_SECONDS: '6' }));
  {
    const bots = await lobby(P2, ['eggplant', 'cauliflower']);
    bots[0].send({ t: 'start' });
    await until(() => bots[0].view?.ph === 'ended', 15000, 'heat end');
    assert.equal(bots[0].view!.winner, null);
    assert.ok(bots[0].view!.pl.every((p) => p.st === 'cooked')); ok('max heat with nobody escaped: everyone cooked, no winner');
    // after the result pause the room returns to the lobby
    await until(() => bots[0].seats.every((s) => !s.ready) && !!bots[0].seats.length, 15000, 'back to lobby');
    ok('the room returns to the lobby for a rematch');
    bots.forEach((b) => b.close());
  }
  console.log(`\nall ${n} online checks passed`);
} catch (e) {
  console.error('FAILED:', (e as Error).message);
  process.exitCode = 1;
} finally {
  procs.forEach((p) => p.kill());
}
