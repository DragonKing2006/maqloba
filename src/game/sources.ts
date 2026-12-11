// Where a match's state comes from.
//   LocalSource: the Sim runs right here (single player, no server needed).
//   NetSource:   the server's Sim is the authority; we move our own body locally with the same
//                move() code, report it 20×/s, and render everyone else ~100 ms in the past.
import { CFG, type Veg } from '../shared/config';
import { Sim, move, NO_INPUT, type Input, type Pose, type SimEvent } from '../shared/sim';
import { viewOf, type PlayerView, type View } from '../shared/protocol';
import type { Net } from '../net/Net';

const DT = 1 / CFG.stepHz;

export interface Source {
  readonly online: boolean;
  readonly me: string;
  update(dt: number, inp: Input): void;
  view(): View;
  now(): number;
  drain(): SimEvent[];
  dispose(): void;
}

// Latch one-shot buttons so a press between fixed steps is never lost.
class Latch {
  jump = false; grab = false; steal = false;
  take(i: Input) { this.jump ||= i.jump; this.grab ||= i.grab; this.steal ||= i.steal; }
  apply(i: Input): Input { const o = { ...i, jump: this.jump, grab: this.grab, steal: this.steal }; this.jump = this.grab = this.steal = false; return o; }
}

export class LocalSource implements Source {
  readonly online = false;
  readonly me = 'me';
  readonly sim: Sim;
  private acc = 0;
  private ev: SimEvent[] = [];
  private latch = new Latch();
  private v: View;

  constructor(veg: Veg, seed = (Math.random() * 2 ** 31) | 0) {
    this.sim = new Sim({ seed, remote: false });
    this.sim.addPlayer(this.me, veg, 1);
    this.v = viewOf(this.sim);
  }

  update(dt: number, inp: Input) {
    this.latch.take(inp);
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= DT) {
      this.acc -= DT;
      this.sim.setInput(this.me, this.latch.apply(inp));
      this.ev.push(...this.sim.step());
    }
    this.v = viewOf(this.sim);
  }
  view() { return this.v; }
  now() { return this.sim.t; }
  drain() { const e = this.ev; this.ev = []; return e; }
  dispose() {}
}

interface Snap { t: number; v: View }

export class NetSource implements Source {
  readonly online = true;
  private snaps: Snap[] = [];
  private ev: SimEvent[] = [];
  private pose: Pose | null = null;
  private tp = -1;
  private offset = 0;          // server time − local clock
  private hasClock = false;
  private acc = 0; private sendT = 0;
  private latch = new Latch();

  constructor(private net: Net, readonly me: string) {}

  private clock() { return performance.now() / 1000; }
  now() { return this.clock() + this.offset; }

  // Called by Game for every server snapshot.
  onSnap(v: View, ev: SimEvent[]) {
    const est = v.t + this.net.rtt / 2000;
    const off = est - this.clock();
    this.offset = this.hasClock ? this.offset + (off - this.offset) * 0.1 : off;
    this.hasClock = true;
    this.snaps.push({ t: v.t, v });
    while (this.snaps.length > 30) this.snaps.shift();
    this.ev.push(...ev);
    const mine = v.pl.find((p) => p.id === this.me);
    if (mine && (mine.tp !== this.tp || !this.pose)) {
      // The server moved us (start, reset to floor 1, or a rejected report): snap to it.
      this.tp = mine.tp;
      this.pose = { x: mine.x, y: mine.y, z: mine.z, vx: 0, vy: 0, vz: 0, yaw: mine.yaw, ground: mine.g, crouch: false, ladder: mine.l };
    }
  }

  private latest() { return this.snaps[this.snaps.length - 1]?.v ?? null; }

  update(dt: number, inp: Input) {
    const v = this.latest(); if (!v || !this.pose) return;
    const mine = v.pl.find((p) => p.id === this.me);
    const canMove = v.ph === 'play' && mine?.st === 'in' && this.now() >= (mine?.su ?? 0);
    this.latch.take(inp);
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= DT) {
      this.acc -= DT;
      const i = this.latch.apply(inp);
      if (i.steal) this.net.send({ t: 'steal' });
      move(this.pose, canMove ? i : NO_INPUT, DT, (e) => this.ev.push({ ...e, id: this.me } as SimEvent));
    }
    this.sendT -= dt;
    if (this.sendT <= 0 && mine?.st === 'in') {
      this.sendT = 1 / CFG.netHz;
      const p = this.pose, r = (n: number) => Math.round(n * 1000) / 1000;
      this.net.send({ t: 'pose', tp: this.tp, p: { x: r(p.x), y: r(p.y), z: r(p.z), vx: r(p.vx), vy: r(p.vy), vz: r(p.vz), yaw: r(p.yaw), ground: p.ground, crouch: p.crouch, ladder: p.ladder } });
    }
  }

  view(): View {
    const v = this.latest()!;
    const rt = this.now() - 0.1;
    // the two snapshots around the render time
    let a = this.snaps[0], b = this.snaps[this.snaps.length - 1];
    for (let i = 0; i < this.snaps.length - 1; i++) if (this.snaps[i].t <= rt && this.snaps[i + 1].t >= rt) { a = this.snaps[i]; b = this.snaps[i + 1]; break; }
    const k = b.t > a.t ? Math.min(1, Math.max(0, (rt - a.t) / (b.t - a.t))) : 1;
    const pl: PlayerView[] = v.pl.map((p) => {
      if (p.id === this.me && this.pose) {
        const q = this.pose;
        return { ...p, x: q.x, y: q.y, z: q.z, vx: q.vx, vz: q.vz, yaw: q.yaw, g: q.ground, c: q.crouch, l: q.ladder };
      }
      const pa = a.v.pl.find((x) => x.id === p.id) ?? p, pb = b.v.pl.find((x) => x.id === p.id) ?? p;
      if (pa.tp !== pb.tp) return pb;                     // teleported: don't slide across the map
      let dy = pb.yaw - pa.yaw; if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2;
      return { ...pb, x: pa.x + (pb.x - pa.x) * k, y: pa.y + (pb.y - pa.y) * k, z: pa.z + (pb.z - pa.z) * k, yaw: pa.yaw + dy * k };
    });
    const holder = pl.find((p) => p.id === v.bag.h);
    const bag = holder ? { ...v.bag, x: holder.x, y: holder.y, z: holder.z } : v.bag;
    return { ...v, pl, bag };
  }

  ready() { return !!this.latest() && !!this.pose; }
  drain() { const e = this.ev; this.ev = []; return e; }
  dispose() {}
}
