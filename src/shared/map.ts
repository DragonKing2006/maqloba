// The giant pressure cooker, as simple analytic shapes (no mesh collision).
// Three disc floors stacked inside one cylinder, joined by two wall ladders.
// The renderer builds its meshes from these same numbers, so what you see is what you collide with.
//
//   top view (x right, z toward the camera at start):
//     floor 1: start at angle π (x = −), ladder up at angle 0 (x = +)   → cross under the chef's gaze
//     floor 2: arrive at angle 0, bag in the middle, ladder up at angle π
//     floor 3: arrive at angle π, spoon sweeps r < 9.8, exit ledge + golden ring at angle 0

export const R = 13;                       // inner wall radius
export const FLOOR_Y = [0, 6, 12] as const;
export const RIM_Y = 17;                   // top of the cooker wall
export const KILL_Y = -4;

export interface Circle { x: number; z: number; r: number }
export interface Ladder { x: number; z: number; ang: number; from: number; to: number; hole: Circle; exit: { x: number; z: number } }

const polar = (ang: number, r: number) => ({ x: Math.cos(ang) * r, z: Math.sin(ang) * r });

function ladder(ang: number, from: number): Ladder {
  const foot = polar(ang, R - 0.9);
  const hole = { ...polar(ang, R - 1.5), r: 1.55 };
  return { ...foot, ang, from, to: from + 1, hole, exit: polar(ang, R - 3.6) };
}
export const LADDERS: Ladder[] = [ladder(0, 0), ladder(Math.PI, 1)];

// Holes in each floor (the ladder shafts), fenced by a guard rail: you come up through them, never fall in.
export const HOLES: Circle[][] = [[], [LADDERS[0].hole], [LADDERS[1].hole]];

// Solid props standing on each floor (giant rice grains, pine nuts, spice jars...), all behind the
// play lane (z < 0) so the side-view camera always sees the vegetables.
export const OBSTACLES: Circle[][] = [
  [ { x: -4.5, z: -5.5, r: 0.9 }, { x: 0.5, z: -7.5, r: 1.0 }, { x: 5, z: -4.8, r: 0.8 }, { x: -1.5, z: -2.6, r: 0.6 }, { x: 3, z: -9.2, r: 0.85 } ],
  [ { x: -6, z: -6.5, r: 1.1 }, { x: 4.5, z: -7.5, r: 1.1 }, { x: 0, z: -10, r: 0.9 } ],
  [ { x: 0, z: 0, r: 0.55 } ],             // the spoon's centre post
]

// Exit: a raised ledge by the wall on floor 3, with the golden ring hanging above it.
export const LEDGE = { ...polar(0, 11.4), r: 1.4, top: FLOOR_Y[2] + 1.0 };
export const EXIT = { x: LEDGE.x, y: LEDGE.top + 1.75, z: LEDGE.z, r: 1.05 };

export const BAG_SPAWN = { x: 0, y: FLOOR_Y[1], z: 0 };

export function startPos(seat: number) {
  const s = polar(Math.PI, R - 4.2);
  return { x: s.x, y: FLOOR_Y[0], z: (seat - 1) * 1.6 };
}

const inside = (c: Circle, x: number, z: number, pad = 0) => (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + pad) ** 2;

// Is there walkable floor of floor `f` at (x, z)?
export function floorSolid(f: number, x: number, z: number) {
  if (x * x + z * z > R * R) return false;
  return !HOLES[f].some((h) => inside(h, x, z));
}

// Highest standable surface at (x, z) whose top is at or below `y` (+ a small step tolerance).
export function supportY(x: number, z: number, y: number): number | null {
  if (inside(LEDGE, x, z) && LEDGE.top <= y + 0.05) return LEDGE.top;
  for (let f = 2; f >= 0; f--) if (FLOOR_Y[f] <= y + 0.05 && floorSolid(f, x, z)) return FLOOR_Y[f];
  return null;
}

// Which floor (0..2) a height belongs to.
export function floorOf(y: number) { return y >= FLOOR_Y[2] - 0.5 ? 2 : y >= FLOOR_Y[1] - 0.5 ? 1 : 0; }

// Push a cylinder at feet height y out of walls, props and the ledge. Mutates p.
export function collide(p: { x: number; y: number; z: number }, rad: number) {
  const f = floorOf(p.y);
  for (const o of OBSTACLES[f]) pushOut(p, o, rad);
  for (const h of HOLES[f]) pushOut(p, h, rad);   // each ladder hole has a guard rail around it
  if (f === 2 && p.y < LEDGE.top - 0.25) pushOut(p, LEDGE, rad);
  const d = Math.hypot(p.x, p.z), max = R - rad;
  if (d > max) { p.x *= max / d; p.z *= max / d; }
}

function pushOut(p: { x: number; z: number }, c: Circle, rad: number) {
  const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + rad;
  if (d < m) {
    if (d < 1e-4) { p.x = c.x + m; return; }
    p.x = c.x + (dx / d) * m; p.z = c.z + (dz / d) * m;
  }
}

// A ladder you can grab from (x, y, z), or -1.
export function ladderNear(x: number, y: number, z: number, reach: number) {
  return LADDERS.findIndex((l) => Math.abs(y - FLOOR_Y[l.from]) < 0.6 && Math.hypot(x - l.x, z - l.z) < reach);
}
