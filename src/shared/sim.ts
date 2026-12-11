// The whole Maqlouba match as plain data + rules. No three.js, no DOM, no Date.now(), no Math.random():
// time and randomness are injected, so the browser (single player) and the Node server (online)
// run exactly the same code.
//
// Online, players' own movement comes from their clients (validated here by acceptPose); everything
// that decides a winner — hazards, hits, bag, steals, heat, escape — is decided only by this Sim.
// Hazard hits are judged on a slightly delayed timeline (hitLag) against each player's recorded pose
// history, so a dodge that looked clean on the dodger's screen counts.

import { CFG, type Veg } from './config.ts';
import { BAG_SPAWN, EXIT, FLOOR_Y, KILL_Y, LADDERS, R, collide, floorOf, ladderNear, startPos, supportY } from './map.ts';

export interface Input {
  mx: number; mz: number;       // desired world-space move direction (length ≤ 1)
  yaw: number;                  // facing
  jump: boolean;                // pressed this step
  crouch: boolean; slow: boolean;
  grab: boolean;                // E pressed this step (ladder)
  steal: boolean;               // C pressed this step
}
export const NO_INPUT: Input = { mx: 0, mz: 0, yaw: 0, jump: false, crouch: false, slow: false, grab: false, steal: false };

export interface Pose {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number;
  ground: boolean; crouch: boolean; ladder: number;     // ladder index while climbing, else -1
}

export type Status = 'in' | 'escaped' | 'cooked' | 'gone';

export interface Player extends Pose {
  id: string; veg: Veg; seat: number; status: Status;
  stunUntil: number;
  tp: number;                   // bumped whenever the Sim moves the player by force (clients snap to it)
  hist: { t: number; x: number; y: number; z: number; ground: boolean; crouch: boolean }[];
  watchFrom: { x: number; y: number; z: number } | null;   // red light: where the watch started
  watchAt: number;
  nb: boolean;                  // already told "you need the bag" for this visit to the ring
  stealReq: boolean;
  lastT: number;                // online: time of the last accepted pose
}

export interface Salt { id: number; x: number; z: number; warnAt: number; impactAt: number; done: boolean }
export type F1Phase = 'safe' | 'warn' | 'watch';
export type SpoonPhase = 'rest' | 'windup' | 'sweep';
export type Kind = 'low' | 'high';

export interface Bag { holder: string | null; x: number; y: number; z: number; protectUntil: number; since: number }

export type SimEvent =
  | { e: 'detect'; id: string }
  | { e: 'saltHit'; id: string }
  | { e: 'spoonHit'; id: string; kind: Kind }
  | { e: 'salt'; id: number }
  | { e: 'saltLand'; id: number; x: number; z: number }
  | { e: 'f1'; ph: F1Phase }
  | { e: 'spoon'; ph: SpoonPhase; kind: Kind; dir: number }
  | { e: 'pickup'; id: string } | { e: 'steal'; id: string; from: string } | { e: 'drop'; id: string }
  | { e: 'bagRespawn' }
  | { e: 'noBag'; id: string }
  | { e: 'climb'; id: string } | { e: 'land'; id: string } | { e: 'jump'; id: string } | { e: 'fall'; id: string }
  | { e: 'heat'; stage: number }
  | { e: 'end'; winner: string | null };

export interface SimOpts { seed: number; remote: boolean; heatSeconds?: number }

// mulberry32: tiny seeded RNG
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const DT = 1 / CFG.stepHz;
const TAU = Math.PI * 2;

export class Sim {
  t = 0;                           // match time (seconds)
  phase: 'play' | 'ended' = 'play';
  winner: string | null = null;
  players: Player[] = [];
  bag: Bag = { holder: null, ...BAG_SPAWN, protectUntil: 0, since: 0 };
  f1 = { ph: 'safe' as F1Phase, until: 0 };
  salts: Salt[] = [];
  saltNext = 2;
  spoon = { ph: 'rest' as SpoonPhase, kind: 'low' as Kind, dir: 1, a0: 0, t0: 0, until: 2 };
  heatStage = 0;
  readonly heatSeconds: number;
  private rand: () => number;
  private saltId = 0;
  private evalT = 0;              // the delayed timeline hazards are judged on
  private ev: SimEvent[] = [];
  private inputs = new Map<string, Input>();
  readonly lag: number;

  readonly opts: SimOpts;

  constructor(opts: SimOpts) {
    this.opts = opts;
    this.rand = rng(opts.seed);
    this.lag = opts.remote ? CFG.hitLag : 0;
    this.heatSeconds = opts.heatSeconds ?? CFG.heatSeconds;
    this.f1.until = this.r(CFG.safeMin, CFG.safeMax);
  }

  private r(a: number, b: number) { return a + this.rand() * (b - a); }
  get heat() { return Math.min(1, this.t / this.heatSeconds); }

  addPlayer(id: string, veg: Veg, seat: number): Player {
    const s = startPos(seat);
    const p: Player = {
      id, veg, seat, status: 'in', ...s, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true, crouch: false, ladder: -1,
      stunUntil: 0, tp: 0, hist: [], watchFrom: null, watchAt: 0, nb: false, stealReq: false, lastT: 0,
    };
    this.players.push(p);
    return p;
  }

  setInput(id: string, i: Input) { this.inputs.set(id, i); }
  get(id: string) { return this.players.find((p) => p.id === id); }
  stunned(p: Player) { return this.t < p.stunUntil; }
  active(p: Player) { return p.status === 'in'; }

  // ---------------------------------------------------------------- main step
  step(): SimEvent[] {
    this.ev = [];
    if (this.phase !== 'play') return this.ev;
    this.t += DT;
    this.evalT = this.t - this.lag;

    for (const p of this.players) {
      if (!this.active(p)) continue;
      const inp = this.inputs.get(p.id) ?? NO_INPUT;
      if (!this.opts.remote) move(p, this.stunned(p) ? NO_INPUT : inp, DT, (e) => this.ev.push({ ...e, id: p.id } as SimEvent));
      if (inp.steal) p.stealReq = true;
      if (!this.opts.remote) this.record(p, this.t);
      if (p.y < KILL_Y) this.resetToStart(p);
    }
    this.inputs.forEach((i) => { i.jump = false; i.grab = false; i.steal = false; });

    this.redLight();
    this.saltStorm();
    this.spoonSweep();
    this.bagRules();        // steals → pickup → escape, in that order
    this.heatRules();       // after escape: on the same step an escape beats the heat
    return this.ev;
  }

  record(p: Player, t: number) {
    p.hist.push({ t, x: p.x, y: p.y, z: p.z, ground: p.ground, crouch: p.crouch });
    while (p.hist.length > 2 && p.hist[0].t < t - 1.5) p.hist.shift();
  }

  // Pose at time t from history (nearest sample at or before t).
  poseAt(p: Player, t: number) {
    let best = p.hist[0];
    for (const h of p.hist) { if (h.t <= t + 1e-6) best = h; else break; }
    return best ?? { t, x: p.x, y: p.y, z: p.z, ground: p.ground, crouch: p.crouch };
  }

  onFloor(f: number) { return this.players.filter((p) => this.active(p) && floorOf(p.y) === f); }

  // ---------------------------------------------------------------- level 1: don't move
  private redLight() {
    const occupied = this.onFloor(0).length > 0;
    if (this.t >= this.f1.until) {
      const next: F1Phase = this.f1.ph === 'safe' ? (occupied ? 'warn' : 'safe') : this.f1.ph === 'warn' ? 'watch' : 'safe';
      const dur = next === 'safe' ? this.r(CFG.safeMin, CFG.safeMax) * (1 - 0.25 * this.heat) : next === 'warn' ? CFG.warnTime : this.r(CFG.watchMin, CFG.watchMax);
      if (next !== this.f1.ph) this.ev.push({ e: 'f1', ph: next });
      this.f1 = { ph: next, until: this.t + dur };
      for (const p of this.players) p.watchFrom = null;
    }
    if (this.f1.ph !== 'watch') return;
    for (const p of this.onFloor(0)) {
      if (this.stunned(p)) continue;
      const h = this.poseAt(p, this.evalT);
      if (!p.watchFrom) { p.watchFrom = { x: h.x, y: h.y, z: h.z }; p.watchAt = this.t; continue; }
      if (this.t - p.watchAt < CFG.watchGrace) { p.watchFrom = { x: h.x, y: h.y, z: h.z }; continue; }
      const moved = Math.hypot(h.x - p.watchFrom.x, h.z - p.watchFrom.z) + Math.abs(h.y - p.watchFrom.y);
      if (moved > CFG.moveTolerance) {
        this.ev.push({ e: 'detect', id: p.id });
        this.dropBag(p);
        this.resetToStart(p);
        p.stunUntil = this.t + CFG.detectStun;
        p.watchFrom = null;
      }
    }
  }

  // ---------------------------------------------------------------- level 2: salt storm
  private saltStorm() {
    const onF2 = this.onFloor(1);
    if (onF2.length && this.t >= this.saltNext) {
      const n = Math.round(CFG.saltMin + (CFG.saltMax - CFG.saltMin) * this.heat);
      // One crystal aimed at a random player (dodgeable: 1.4 s warning), a few landing around players
      // to box them in, the rest scattered. Never everything on one spot.
      const victim = onF2[Math.floor(this.rand() * onF2.length)];
      for (let i = 0; i < n; i++) {
        let x: number, z: number;
        const target = i === 0 ? victim : onF2[i % onF2.length];
        if (i < 1 + onF2.length) {
          const a = this.rand() * TAU, d = i === 0 ? this.r(0, 0.8) : this.r(2.6, 4.2);
          x = target.x + Math.cos(a) * d; z = target.z + Math.sin(a) * d;
        } else { const a = this.rand() * TAU, d = Math.sqrt(this.rand()) * (R - 2); x = Math.cos(a) * d; z = Math.sin(a) * d; }
        const dd = Math.hypot(x, z); if (dd > R - 1.5) { x *= (R - 1.5) / dd; z *= (R - 1.5) / dd; }
        const s: Salt = { id: ++this.saltId, x, z, warnAt: this.t, impactAt: this.t + CFG.saltWarn + i * 0.12, done: false };
        this.salts.push(s);
        this.ev.push({ e: 'salt', id: s.id });
      }
      this.saltNext = this.t + this.r(CFG.saltEveryMin, CFG.saltEveryMax) * (1 - 0.3 * this.heat);
    }
    for (const s of this.salts) {
      if (s.done || this.evalT < s.impactAt) continue;
      s.done = true;
      this.ev.push({ e: 'saltLand', id: s.id, x: s.x, z: s.z });
      for (const p of this.players) {
        if (!this.active(p) || this.stunned(p)) continue;
        const h = this.poseAt(p, s.impactAt);
        if (floorOf(h.y) !== 1 || h.y > FLOOR_Y[1] + 2.4) continue;
        if (Math.hypot(h.x - s.x, h.z - s.z) < CFG.saltRadius + CFG.radius * 0.6) {
          this.ev.push({ e: 'saltHit', id: p.id });
          p.stunUntil = this.t + CFG.saltStun;
          this.dropBag(p);
        }
      }
    }
    this.salts = this.salts.filter((s) => !s.done || this.t - s.impactAt < 1.5);
  }

  // ---------------------------------------------------------------- level 3: spoon sweep
  spoonAngle(t: number) { return this.spoon.a0 + this.spoon.dir * TAU * Math.min(1, Math.max(0, (t - this.spoon.t0) / CFG.spoonSweepTime)); }

  private spoonSweep() {
    const sp = this.spoon;
    if (this.t >= sp.until) {
      if (sp.ph === 'rest') {
        if (this.onFloor(2).length) {
          sp.ph = 'windup'; sp.kind = this.rand() < 0.5 ? 'low' : 'high'; sp.dir = this.rand() < 0.5 ? 1 : -1;
          // Start the sweep away from the players so nobody is hit the instant it begins.
          const ps = this.onFloor(2), avg = ps.reduce((a, p) => a + Math.atan2(p.z, p.x), 0) / ps.length;
          sp.a0 = avg + Math.PI;
          sp.until = this.t + CFG.spoonWindup * (1 - 0.2 * this.heat);
          this.ev.push({ e: 'spoon', ph: 'windup', kind: sp.kind, dir: sp.dir });
        } else sp.until = this.t + 0.5;
      } else if (sp.ph === 'windup') {
        sp.ph = 'sweep'; sp.t0 = this.t; sp.until = this.t + CFG.spoonSweepTime;
        this.ev.push({ e: 'spoon', ph: 'sweep', kind: sp.kind, dir: sp.dir });
      } else {
        sp.ph = 'rest'; sp.until = this.t + this.r(CFG.spoonRestMin, CFG.spoonRestMax) * (1 - 0.3 * this.heat);
        this.ev.push({ e: 'spoon', ph: 'rest', kind: sp.kind, dir: sp.dir });
      }
    }
    if (sp.ph !== 'sweep' && !(sp.ph === 'rest' && this.evalT < sp.t0 + CFG.spoonSweepTime)) return;
    // Swept arc on the delayed timeline: between evalT − DT and evalT.
    const t1 = this.evalT, t0 = t1 - DT;
    if (t1 < sp.t0 || t0 > sp.t0 + CFG.spoonSweepTime) return;
    const a0 = this.spoonAngle(t0), a1 = this.spoonAngle(t1);
    for (const p of this.players) {
      if (!this.active(p) || this.stunned(p)) continue;
      const h = this.poseAt(p, t1);
      if (floorOf(h.y) !== 2) continue;
      const rr = Math.hypot(h.x, h.z);
      if (rr > CFG.spoonReach + CFG.radius || rr < 0.3) continue;
      // Did the arm pass the player's angle this step? (angular half-width from the body radius)
      const pa = Math.atan2(h.z, h.x), w = Math.atan2(CFG.radius, rr);
      if (!arcHits(a0, a1, pa, w)) continue;
      const feet = h.y - FLOOR_Y[2];
      const dodged = sp.kind === 'low' ? feet > CFG.spoonLowTop : h.crouch && h.ground;
      if (dodged) continue;
      this.ev.push({ e: 'spoonHit', id: p.id, kind: sp.kind });
      this.dropBag(p);
      this.resetToStart(p);
      p.stunUntil = this.t + 0.8;
    }
  }

  // ---------------------------------------------------------------- the one bag
  private bagRules() {
    const b = this.bag;
    const holder = b.holder ? this.get(b.holder) : null;
    if (b.holder && (!holder || !this.active(holder))) this.dropAt(b.x, b.y, b.z, null);

    // 1) steals — nearest valid thief wins
    if (b.holder && this.t >= b.protectUntil) {
      const h = this.get(b.holder)!;
      const thieves = this.players
        .filter((p) => p.stealReq && p !== h && this.active(p) && !this.stunned(p) && sameLevel(p, h))
        .map((p) => ({ p, d: Math.hypot(p.x - h.x, p.z - h.z) }))
        .filter((c) => c.d <= CFG.stealRange)
        .sort((a, c) => a.d - c.d || a.p.seat - c.p.seat);
      if (thieves.length) {
        const th = thieves[0].p;
        b.holder = th.id; b.protectUntil = this.t + CFG.stealProtect;
        this.ev.push({ e: 'steal', id: th.id, from: h.id });
      }
    }
    for (const p of this.players) p.stealReq = false;

    // 2) pickup — only a free bag; nearest eligible player, ties to the lower seat
    if (!b.holder) {
      const c = this.players
        .filter((p) => this.active(p) && !this.stunned(p))
        .map((p) => ({ p, d: Math.hypot(p.x - b.x, p.z - b.z), dy: Math.abs(p.y - b.y) }))
        .filter((c) => c.d <= CFG.pickupRange && c.dy < 1.4)
        .sort((a, c) => a.d - c.d || a.p.seat - c.p.seat);
      if (c.length) { b.holder = c[0].p.id; b.protectUntil = this.t + CFG.stealProtect; this.ev.push({ e: 'pickup', id: b.holder }); }
      else if (this.t - b.since > CFG.bagIdleRespawn && Math.hypot(b.x - BAG_SPAWN.x, b.z - BAG_SPAWN.z) > 0.5) this.respawnBag();
    }
    if (b.holder) { const h = this.get(b.holder)!; b.x = h.x; b.y = h.y; b.z = h.z; }

    // 3) escape — only the holder can; airborne through the golden ring
    for (const p of this.players) {
      if (!this.active(p)) continue;
      const inRing = Math.hypot(p.x - EXIT.x, p.z - EXIT.z) < EXIT.r && p.y > EXIT.y - 1.3 && p.y < EXIT.y + 0.6;
      if (!inRing) { p.nb = false; continue; }
      if (b.holder === p.id) {
        p.status = 'escaped'; this.phase = 'ended'; this.winner = p.id; b.holder = null;
        this.ev.push({ e: 'end', winner: p.id });
        return;
      }
      if (!p.nb) { p.nb = true; this.ev.push({ e: 'noBag', id: p.id }); }
    }
  }

  dropBag(p: Player) {
    if (this.bag.holder !== p.id) return;
    const a = this.rand() * TAU;
    this.dropAt(p.x + Math.cos(a) * CFG.dropPop, p.y + 0.3, p.z + Math.sin(a) * CFG.dropPop, p.id);
  }

  private dropAt(x: number, y: number, z: number, who: string | null) {
    const b = this.bag;
    const d = Math.hypot(x, z); if (d > R - 1.2) { x *= (R - 1.2) / d; z *= (R - 1.2) / d; }
    const sy = supportY(x, z, y);
    b.holder = null; b.since = this.t;
    if (sy === null || sy < FLOOR_Y[0] - 0.1) { this.respawnBag(); return; }
    b.x = x; b.y = sy; b.z = z;
    if (who) this.ev.push({ e: 'drop', id: who });
  }

  private respawnBag() { Object.assign(this.bag, { holder: null, ...BAG_SPAWN, since: this.t }); this.ev.push({ e: 'bagRespawn' }); }

  // Online: a player left or dropped — drop the bag where they stand, freeze their avatar.
  removePlayer(id: string) {
    const p = this.get(id); if (!p) return;
    this.dropBag(p);
    if (this.bag.holder === id) this.dropAt(p.x, p.y, p.z, id);
    p.status = 'gone';
  }

  resetToStart(p: Player) {
    Object.assign(p, startPos(p.seat), { vx: 0, vy: 0, vz: 0, ground: true, ladder: -1, crouch: false });
    p.tp++;
    p.hist = [];
    this.record(p, this.t);
  }

  // ---------------------------------------------------------------- heat
  private heatRules() {
    const stage = Math.min(4, Math.floor(this.heat * 5));
    if (stage !== this.heatStage) { this.heatStage = stage; this.ev.push({ e: 'heat', stage }); }
    if (this.heat >= 1) {
      for (const p of this.players) if (p.status === 'in') p.status = 'cooked';
      this.phase = 'ended'; this.winner = null;
      this.ev.push({ e: 'end', winner: null });
    }
    // Everyone left or gave up: nobody wins.
    if (this.phase === 'play' && this.players.length && !this.players.some((p) => p.status === 'in')) {
      this.phase = 'ended'; this.ev.push({ e: 'end', winner: null });
    }
  }

  // ---------------------------------------------------------------- online pose validation
  // A client's report of its own pose. Returns false when rejected (the server then forces the
  // player back to its last accepted pose with tp++).
  acceptPose(p: Player, q: Pose, tp: number, now: number): boolean {
    if (!this.active(p) || tp !== p.tp) return true;               // stale (sent before a forced move): ignore
    if (this.stunned(p)) return true;                               // stunned players don't move
    const dt = Math.max(1 / CFG.netHz, Math.min(0.5, now - p.lastT));
    const ok = [q.x, q.y, q.z, q.vx, q.vy, q.vz, q.yaw].every(Number.isFinite)
      && Math.hypot(q.x - p.x, q.z - p.z) <= CFG.speed * CFG.speedSlack * dt + 0.35
      && Math.hypot(q.x, q.z) <= R
      && q.y > KILL_Y - 1 && q.y < EXIT.y + 2
      && (q.y - p.y <= 1.9 + CFG.climbSpeed * dt || p.ladder >= 0 || q.ladder >= 0)
      && (q.ladder < 0 || (q.ladder < LADDERS.length && Math.hypot(q.x - LADDERS[q.ladder].x, q.z - LADDERS[q.ladder].z) < 0.8));
    if (!ok) { p.tp++; p.hist = []; this.record(p, now); return false; }
    Object.assign(p, { x: q.x, y: q.y, z: q.z, vx: q.vx, vy: q.vy, vz: q.vz, yaw: q.yaw, ground: !!q.ground, crouch: !!q.crouch, ladder: q.ladder | 0 });
    p.lastT = now;
    this.record(p, now);
    if (p.y < KILL_Y) this.resetToStart(p);
    return true;
  }
}

const sameLevel = (a: Pose, b: Pose) => Math.abs(a.y - b.y) < 1.4;

// Does the arc swept from a0 to a1 pass within w of angle pa?
function arcHits(a0: number, a1: number, pa: number, w: number) {
  const lo = Math.min(a0, a1) - w, hi = Math.max(a0, a1) + w;
  for (let k = -2; k <= 2; k++) { const a = pa + k * TAU; if (a >= lo && a <= hi) return true; }
  return false;
}

// ---------------------------------------------------------------- movement (shared with clients)
// One fixed step of player physics. Used by the offline Sim and by the online client for its own body.
export function move(p: Pose, i: Input, dt: number, emit: (e: { e: 'climb' | 'land' | 'jump' | 'fall' }) => void = () => {}) {
  // Ladders: W/up climbs, S/down descends, jump lets go.
  if (p.ladder >= 0) {
    const l = LADDERS[p.ladder];
    // Push toward the wall to climb, away from it to go down.
    const toWall = i.mx * Math.cos(l.ang) + i.mz * Math.sin(l.ang);
    const up = toWall > 0.25 ? 1 : toWall < -0.25 ? -1 : 0;
    p.x = l.x; p.z = l.z; p.vx = p.vz = 0; p.vy = up * CFG.climbSpeed;
    p.y += p.vy * dt; p.yaw = Math.atan2(Math.cos(l.ang), Math.sin(l.ang)); p.crouch = false;
    if (p.y >= FLOOR_Y[l.to]) { p.ladder = -1; p.y = FLOOR_Y[l.to]; p.x = l.exit.x; p.z = l.exit.z; p.vy = 0; p.ground = true; emit({ e: 'land' }); }
    else if (p.y <= FLOOR_Y[l.from]) { p.y = FLOOR_Y[l.from]; if (up < 0) { p.ladder = -1; p.ground = true; } }
    if (i.jump && p.y > FLOOR_Y[l.from] + 0.3) { p.ladder = -1; p.ground = false; p.vy = 0; p.x -= Math.cos(l.ang) * 0.6; p.z -= Math.sin(l.ang) * 0.6; }
    return;
  }

  const len = Math.hypot(i.mx, i.mz);
  p.crouch = i.crouch && p.ground;
  const max = p.crouch ? CFG.crouchSpeed : i.slow ? CFG.slowSpeed : CFG.speed;
  const tx = len > 0.01 ? (i.mx / Math.max(1, len)) * max : 0, tz = len > 0.01 ? (i.mz / Math.max(1, len)) * max : 0;
  const rate = len > 0.01 ? CFG.accel : CFG.decel;
  const dvx = tx - p.vx, dvz = tz - p.vz, dv = Math.hypot(dvx, dvz), stepV = rate * dt * (p.ground ? 1 : 0.6);
  if (dv <= stepV) { p.vx = tx; p.vz = tz; } else { p.vx += (dvx / dv) * stepV; p.vz += (dvz / dv) * stepV; }
  if (len > 0.01) p.yaw = Math.atan2(i.mx, i.mz);

  // Grab a ladder: E near its foot, or walk into it.
  const li = ladderNear(p.x, p.y, p.z, CFG.ladderReach);
  if (li >= 0 && p.ground) {
    const l = LADDERS[li];
    const toward = (i.mx * Math.cos(l.ang) + i.mz * Math.sin(l.ang)) > 0.5 && Math.hypot(p.x - l.x, p.z - l.z) < 0.9;
    if (i.grab || toward) { p.ladder = li; p.x = l.x; p.z = l.z; p.vx = p.vz = 0; p.vy = 0; p.y += 0.05; emit({ e: 'climb' }); return; }
  }

  if (i.jump && p.ground && !p.crouch) { p.vy = CFG.jumpVel; p.ground = false; emit({ e: 'jump' }); }
  const prevY = p.y;
  p.vy -= CFG.gravity * dt;
  p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
  collide(p, CFG.radius);

  const sy = supportY(p.x, p.z, prevY);
  if (sy !== null && p.y <= sy) {
    if (!p.ground && prevY - sy > 0.05) emit({ e: 'land' });
    p.y = sy; p.vy = 0; p.ground = true;
  } else {
    if (p.ground && (sy === null || prevY - sy > 0.3)) emit({ e: 'fall' });
    p.ground = false;
  }
}
