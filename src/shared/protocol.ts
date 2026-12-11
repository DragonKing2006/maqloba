// What the renderer sees (offline straight from the Sim, online from server snapshots),
// and the messages between browser and server.
import type { Veg } from './config.ts';
import type { F1Phase, Kind, Pose, Sim, SimEvent, SpoonPhase, Status } from './sim.ts';

export interface PlayerView {
  id: string; veg: Veg; seat: number; st: Status;
  x: number; y: number; z: number; vx: number; vz: number; yaw: number;
  g: boolean; c: boolean; l: number;   // ground, crouch, ladder
  su: number; tp: number;              // stunned-until (match time), teleport counter
}
export interface View {
  t: number; heat: number; ph: 'play' | 'ended'; winner: string | null;
  f1: { ph: F1Phase; until: number };
  spoon: { ph: SpoonPhase; kind: Kind; dir: number; a0: number; t0: number; until: number };
  salts: { id: number; x: number; z: number; warnAt: number; impactAt: number; done: boolean }[];
  bag: { h: string | null; x: number; y: number; z: number; pu: number };
  pl: PlayerView[];
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export function viewOf(s: Sim): View {
  return {
    t: r2(s.t), heat: s.heat, ph: s.phase, winner: s.winner,
    f1: { ...s.f1 },
    spoon: { ...s.spoon },
    salts: s.salts.map((q) => ({ ...q, x: r2(q.x), z: r2(q.z) })),
    bag: { h: s.bag.holder, x: r2(s.bag.x), y: r2(s.bag.y), z: r2(s.bag.z), pu: s.bag.protectUntil },
    pl: s.players.map((p) => ({
      id: p.id, veg: p.veg, seat: p.seat, st: p.status,
      x: r2(p.x), y: r2(p.y), z: r2(p.z), vx: r2(p.vx), vz: r2(p.vz), yaw: r2(p.yaw),
      g: p.ground, c: p.crouch, l: p.ladder, su: p.stunUntil, tp: p.tp,
    })),
  };
}

export interface LobbySeat { id: string; veg: Veg | null; ready: boolean; online: boolean; host: boolean }

export type ClientMsg =
  | { t: 'hello'; token?: string }
  | { t: 'create' } | { t: 'join'; code: string } | { t: 'leave' }
  | { t: 'pick'; veg: Veg } | { t: 'ready'; ready: boolean } | { t: 'start' }
  | { t: 'pose'; tp: number; p: Pose } | { t: 'steal' } | { t: 'rematch' }
  | { t: 'ping'; ts: number; rtt?: number };

export type ServerMsg =
  | { t: 'welcome'; id: string; token: string }
  | { t: 'error'; msg: string }
  | { t: 'lobby'; code: string; you: string; state: 'lobby' | 'match'; seats: LobbySeat[] }
  | { t: 'start'; seed: number; you: string }
  | { t: 'snap'; v: View; ev: SimEvent[] }
  | { t: 'left' }
  | { t: 'pong'; ts: number; st: number };

export const MAX_PLAYERS = 3;
export const MIN_PLAYERS = 2;
