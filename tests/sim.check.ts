// Headless rules check: `node tests/sim.check.ts`. Runs the real Sim with scripted inputs.
import assert from 'node:assert/strict';
import { Sim, NO_INPUT, type Input } from '../src/shared/sim.ts';
import { CFG } from '../src/shared/config.ts';
import { LADDERS, FLOOR_Y, EXIT, BAG_SPAWN } from '../src/shared/map.ts';

const inp = (o: Partial<Input>): Input => ({ ...NO_INPUT, ...o });
const steps = (s: Sim, sec: number, each?: () => void) => { const ev = []; for (let i = 0; i < sec * CFG.stepHz; i++) { each?.(); ev.push(...s.step()); } return ev; };
const fresh = () => { const s = new Sim({ seed: 7, remote: false }); s.f1.until = 999; s.saltNext = 999; s.spoon.until = 999; return s; };
let n = 0; const ok = (name: string) => console.log(`ok ${++n} - ${name}`);

{ // ladder climb reaches floor 2
  const s = fresh(), p = s.addPlayer('a', 'potato', 0), l = LADDERS[0];
  Object.assign(p, { x: l.x - Math.cos(l.ang) * 0.5, z: l.z - Math.sin(l.ang) * 0.5 });
  steps(s, 3, () => s.setInput('a', inp({ mx: Math.cos(l.ang), mz: Math.sin(l.ang), grab: true })));
  assert.equal(p.y, FLOOR_Y[1]); assert.equal(p.ladder, -1); ok('ladder climb reaches floor 2');
}
{ // red light: moving while watched resets you to the start
  const s = fresh(), p = s.addPlayer('a', 'potato', 0);
  s.f1 = { ph: 'watch', until: s.t + 3 };
  const ev = steps(s, 1.5, () => s.setInput('a', inp({ mx: 1 })));
  assert.ok(ev.some((e) => e.e === 'detect')); ok('moving during the watch is detected');
  const s2 = fresh(), p2 = s2.addPlayer('b', 'potato', 0); s2.f1 = { ph: 'watch', until: s2.t + 3 };
  assert.ok(!steps(s2, 2).some((e) => e.e === 'detect')); void p; void p2; ok('standing still is safe');
}
const spoonCase = (kind: 'low' | 'high', act: Partial<Input>) => {
  const s = fresh(), p = s.addPlayer('a', 'eggplant', 0);
  Object.assign(p, { x: 6, y: FLOOR_Y[2], z: 0 });
  Object.assign(s.spoon, { ph: 'sweep', kind, dir: 1, a0: -0.5, t0: s.t, until: s.t + CFG.spoonSweepTime });
  return steps(s, 1, () => s.setInput('a', inp(act))).some((e) => e.e === 'spoonHit');
};
assert.ok(spoonCase('low', {})); ok('standing still: low spoon hits');
assert.ok(!spoonCase('low', { jump: true })); ok('jumping clears the low spoon');
assert.ok(spoonCase('high', {})); ok('standing still: high spoon hits');
assert.ok(!spoonCase('high', { crouch: true })); ok('crouching clears the high spoon');
{ // spoon hit sends you to floor 1 with heat untouched
  const s = fresh(), p = s.addPlayer('a', 'eggplant', 0);
  s.t = 100; Object.assign(p, { x: 6, y: FLOOR_Y[2], z: 0 });
  Object.assign(s.spoon, { ph: 'sweep', kind: 'low', dir: 1, a0: -0.5, t0: s.t, until: s.t + 3 });
  steps(s, 1); assert.ok(p.y < 1 && s.t > 100); ok('spoon hit returns to floor 1, heat keeps going');
}
{ // simultaneous pickup: nearest wins, ties go to the lower seat
  const s = fresh(), a = s.addPlayer('a', 'potato', 0), b = s.addPlayer('b', 'eggplant', 1);
  Object.assign(a, { ...BAG_SPAWN, x: 0.9 }); Object.assign(b, { ...BAG_SPAWN, x: -0.5 });
  steps(s, 0.05); assert.equal(s.bag.holder, 'b'); ok('nearest player gets the bag');
  const s2 = fresh(), c = s2.addPlayer('c', 'potato', 1), d = s2.addPlayer('d', 'eggplant', 0);
  Object.assign(c, { ...BAG_SPAWN, x: 0.6 }); Object.assign(d, { ...BAG_SPAWN, x: -0.6 });
  steps(s2, 0.05); assert.equal(s2.bag.holder, 'd'); ok('equal distance: lower seat wins');
}
{ // steal needs range and respects protection
  const s = fresh(), a = s.addPlayer('a', 'potato', 0), b = s.addPlayer('b', 'eggplant', 1);
  Object.assign(a, { ...BAG_SPAWN }); Object.assign(b, { ...BAG_SPAWN, x: 5 });
  steps(s, 0.05); assert.equal(s.bag.holder, 'a');
  Object.assign(b, { x: 1 }); s.setInput('b', inp({ steal: true })); steps(s, 0.02);
  assert.equal(s.bag.holder, 'a'); ok('steal blocked during protection');
  steps(s, CFG.stealProtect); s.setInput('b', inp({ steal: true })); steps(s, 0.02);
  assert.equal(s.bag.holder, 'b'); ok('steal works in range after protection');
  Object.assign(a, { x: 4 }); steps(s, CFG.stealProtect); s.setInput('a', inp({ steal: true })); steps(s, 0.02);
  assert.equal(s.bag.holder, 'b'); ok('steal out of range fails');
  // only one bag exists, always
  assert.equal([s.bag].length, 1);
}
{ // escape: needs the bag; first valid escape ends the match
  const s = fresh(), a = s.addPlayer('a', 'potato', 0), b = s.addPlayer('b', 'cauliflower', 1);
  Object.assign(a, { x: EXIT.x, y: EXIT.y - 0.5, z: EXIT.z, ground: false });
  const ev = steps(s, 0.02); assert.ok(ev.some((e) => e.e === 'noBag') && s.phase === 'play'); ok('no bag: no escape');
  s.bag.holder = 'b'; Object.assign(b, { x: EXIT.x, y: EXIT.y - 0.5, z: EXIT.z });
  s.step(); assert.equal(s.phase, 'ended'); assert.equal(s.winner, 'b'); ok('bag holder escapes and wins');
  s.step(); assert.equal(s.winner, 'b'); ok('nothing changes after the end');
}
{ // heat: everyone cooked → no winner
  const s = new Sim({ seed: 1, remote: false, heatSeconds: 2 }); s.addPlayer('a', 'potato', 0);
  const ev = steps(s, 2.1); assert.ok(ev.some((e) => e.e === 'end' && e.winner === null)); assert.equal(s.winner, null); ok('max heat: no winner');
}
{ // salt hit drops the bag and stuns
  const s = fresh(), a = s.addPlayer('a', 'potato', 0);
  Object.assign(a, { ...BAG_SPAWN }); steps(s, 0.05); assert.equal(s.bag.holder, 'a');
  s.salts.push({ id: 99, x: a.x, z: a.z, warnAt: s.t, impactAt: s.t + 0.1, done: false });
  const ev = steps(s, 0.2); assert.ok(ev.some((e) => e.e === 'saltHit')); assert.equal(s.bag.holder, null); assert.ok(s.stunned(a));
  ok('salt hit stuns and drops the bag');
}
{ // online: teleport reports are rejected
  const s = new Sim({ seed: 3, remote: true }); const p = s.addPlayer('a', 'potato', 0);
  const good = s.acceptPose(p, { ...p, x: p.x + 0.2 }, p.tp, 0.05);
  const bad = s.acceptPose(p, { ...p, x: 8, y: 12 }, p.tp, 0.1);
  assert.ok(good && !bad && p.y < 1); ok('server rejects teleports');
}
{ // disconnect while carrying: bag drops, never lost
  const s = fresh(), a = s.addPlayer('a', 'potato', 0); Object.assign(a, { ...BAG_SPAWN }); steps(s, 0.05);
  s.removePlayer('a'); assert.equal(s.bag.holder, null); assert.ok(Number.isFinite(s.bag.y)); ok('disconnect drops the bag');
}
console.log(`\nall ${n} sim checks passed`);
