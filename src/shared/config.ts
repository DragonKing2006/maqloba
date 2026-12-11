// Every gameplay number in one place, shared by the browser and the multiplayer server.
// All three vegetables use these exact values: the differences between them are visual only.

export const CFG = {
  stepHz: 60,                 // fixed simulation step (offline and on the server)
  netHz: 20,                  // snapshots and pose reports per second
  heatSeconds: 180,           // one shared heat clock per match; never resets

  // ---- movement (identical for every vegetable) ----
  radius: 0.45,               // gameplay collision radius, independent of the visual mesh
  height: 1.6,                // standing collision height
  crouchHeight: 0.85,         // crouching collision height (the high spoon passes above this)
  speed: 5.2,                 // m/s run
  slowSpeed: 2.2,             // m/s with Shift (careful walk)
  crouchSpeed: 2.0,
  accel: 40,                  // m/s², snappy start
  decel: 60,                  // m/s², near-instant stop so freezing is fair
  gravity: 26,
  jumpVel: 9.2,               // apex ≈ 1.63 m, airtime ≈ 0.7 s
  climbSpeed: 3.6,            // m/s up a ladder
  ladderReach: 1.4,           // how close you must be to grab a ladder

  // ---- level 1: don't move ----
  safeMin: 4, safeMax: 6,     // seconds the chef looks away
  warnTime: 0.8,              // "turning around" warning before watching
  watchMin: 2, watchMax: 3,
  watchGrace: 0.3,            // first moments of watching forgive deceleration and lag
  moveTolerance: 0.15,        // metres of movement allowed per watch phase
  detectStun: 1.0,

  // ---- level 2: salt storm ----
  saltWarn: 1.4,              // warning circle → impact
  saltRadius: 1.5,
  saltStun: 1.3,
  saltEveryMin: 2.0, saltEveryMax: 3.2,
  saltMin: 3, saltMax: 6,     // crystals per volley; grows with heat

  // ---- level 3: spoon sweep ----
  spoonWindup: 1.6,           // telegraph time before the sweep starts
  spoonSweepTime: 3.0,        // one full revolution
  spoonReach: 9.8,            // the spoon covers r < this; the exit ledge is outside it
  spoonLowTop: 0.55,          // low bar: feet must be above this (jump it)
  spoonHighBottom: 1.0,       // high bar: body top must be below this (crouch under it)
  spoonRestMin: 1.8, spoonRestMax: 3.2,

  // ---- the one bag ----
  pickupRange: 1.2,
  stealRange: 1.6,
  stealProtect: 1.5,          // seconds the new holder can't be robbed
  dropPop: 1.4,               // how far a dropped bag bounces away
  bagIdleRespawn: 30,         // an untouched bag returns to its spawn after this long

  // ---- online ----
  hitLag: 0.15,               // server judges hazards this far in the past (fair to the dodger)
  speedSlack: 1.35,           // reported movement may exceed run speed by this factor
} as const;

export type Veg = 'potato' | 'eggplant' | 'cauliflower';
export const VEGS: Veg[] = ['potato', 'eggplant', 'cauliflower'];
export const VEG_NAME: Record<Veg, string> = { potato: 'POTATO', eggplant: 'EGGPLANT', cauliflower: 'CAULIFLOWER' };
export const VEG_AR: Record<Veg, string> = { potato: 'البطاطا', eggplant: 'الباذنجان', cauliflower: 'الزهرة' };
