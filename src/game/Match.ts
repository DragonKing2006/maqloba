import * as THREE from 'three';
import { CFG, VEG_NAME, type Veg } from '../shared/config';
import { EXIT, FLOOR_Y, LADDERS, R, floorOf, ladderNear, supportY } from '../shared/map';
import { glowTexture } from '../world/textures';
import type { Input, SimEvent } from '../shared/sim';
import type { PlayerView, View } from '../shared/protocol';
import type { Source } from './sources';
import { CameraRig } from './CameraRig';
import { makeVeggie, type Veggie } from '../characters/Veggie';
import type { ChefLike, ChefMood } from '../characters/ChefModel';
import type { Kitchen } from '../world/Kitchen';
import { BagView, SaltField, Spoon } from '../world/Hazards';
import { FX, type Particles, type Emitter } from '../systems/Particles';
import type { AudioManager } from '../audio/AudioManager';
import type { Voice } from '../audio/Voice';
import type { UI } from '../ui/UI';
import type { Input as Keys } from '../core/Input';
import type { SettingsManager } from '../core/Settings';

// One match: turns the Source's View into everything you see and hear.
export interface MatchCtx {
  scene: THREE.Scene; kitchen: Kitchen; chef: ChefLike; particles: Particles;
  audio: AudioManager; voice: Voice; ui: UI; keys: Keys; settings: SettingsManager;
  slowmo: (scale: number, sec: number) => void;
}

interface Body { v: Veggie; pv: PlayerView; steam: Emitter; smoke: Emitter; stepT: number; out: number; blob: THREE.Mesh }

const RIM = [0x7fb5ff, 0xffd27a, 0xff8a4a];
const BLOB = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false });
const CHAL = ["DON'T MOVE · لا تتحرك", 'SALT STORM · رشة ملح', 'SPOON SWEEP · المعلقة'];

export class Match {
  readonly rig: CameraRig;
  private bodies = new Map<string, Body>();
  private bag = new BagView();
  private salt = new SaltField();
  private spoon = new Spoon();
  private root = new THREE.Group();
  private mood: ChefMood = 'idle'; private moodT = 0;
  private ended = false; private endT = 0;
  private flipT = -1;   // ≥0 while the maqlouba flip finale plays
  private lastF1 = '';
  private caughtThisWatch = false;
  private floorSeen = new Map<string, number>();   // each vegetable's floor, to notice climbs
  private wasDanger = false;
  private idleT = new Map<string, number>();
  onEnd: (winner: string | null, mine: boolean) => void = () => {};

  constructor(private c: MatchCtx, readonly src: Source, aspect: number) {
    this.rig = new CameraRig(aspect);
    this.rig.shakeOn = c.settings.data.shake;
    this.root.add(this.bag.root, this.salt.root, this.spoon.root);
    c.scene.add(this.root);
  }

  async init() {
    const v = this.src.view();
    await Promise.all(v.pl.map(async (p) => {
      const veg = await makeVeggie(p.veg);
      veg.root.position.set(p.x, p.y, p.z);
      this.root.add(veg.root);
      const P = this.c.particles;
      const blob = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), BLOB); blob.rotation.x = -Math.PI / 2; blob.renderOrder = 1;
      this.root.add(blob);
      const b: Body = { v: veg, pv: p, stepT: 0, out: 0, blob,
        steam: P.emitter(p.x, p.y, p.z, 0, (e) => FX.steam(e.x, e.y, e.z)),
        smoke: P.emitter(p.x, p.y, p.z, 0, (e) => FX.smoke(e.x, e.y, e.z, 0x2a2420)) };
      this.bodies.set(p.id, b);
    }));
    const me = v.pl.find((p) => p.id === this.src.me)!;
    this.rig.snap(new THREE.Vector3(me.x, me.y, me.z));
    this.c.voice.say('start', { force: true });
    this.c.audio.play('jingleStart');
    this.c.ui.toast('THREE VEGETABLES. ONE BAG. ONE ESCAPE.', 3.2);
  }

  get meView() { return this.src.view().pl.find((p) => p.id === this.src.me)!; }
  get myVeg(): Veg { return this.meView.veg; }

  // ------------------------------------------------------------ input
  readInput(_dt: number): Input {
    // Side view: A/D (or ←/→) move left/right, W/S (or ↑/↓) move into/out of the screen.
    // On a ladder, W/↑ climbs and S/↓ goes down.
    const k = this.c.keys;
    const rt = (k.down('KeyD') || k.down('ArrowRight') ? 1 : 0) - (k.down('KeyA') || k.down('ArrowLeft') ? 1 : 0);
    const up = (k.down('KeyW') || k.down('ArrowUp') ? 1 : 0) - (k.down('KeyS') || k.down('ArrowDown') ? 1 : 0);
    const me = this.meView;
    let mx = rt, mz = -up;
    if (me.l >= 0) { const l = LADDERS[me.l]; mx = Math.cos(l.ang) * up; mz = Math.sin(l.ang) * up; }
    const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
    return {
      mx, mz, yaw: 0,
      jump: k.hit('Space'), grab: k.hit('KeyE'), steal: k.hit('KeyC'),
      crouch: k.down('ControlLeft') || k.down('ControlRight') || k.down('KeyX'),
      slow: k.down('ShiftLeft') || k.down('ShiftRight'),
    };
  }

  // ------------------------------------------------------------ per frame
  update(dt: number, rawDt: number, inputOn: boolean) {
    const inp = inputOn && !this.ended ? this.readInput(rawDt) : { mx: 0, mz: 0, yaw: 0, jump: false, grab: false, steal: false, crouch: false, slow: false };
    this.src.update(dt, inp);
    const v = this.src.view(), now = this.src.now();
    const me = v.pl.find((p) => p.id === this.src.me)!;
    for (const e of this.src.drain()) this.onEvent(e, v);

    // characters
    for (const p of v.pl) {
      const b = this.bodies.get(p.id); if (!b) continue;
      b.pv = p;
      const r = b.v.root;
      if (this.flipT < 2.4) {   // after the maqlouba reveal they stay on the rice dome
        const target = new THREE.Vector3(p.x, p.y, p.z);
        if (p.st === 'escaped') {
          b.out += dt;   // fly up out of the cooker in a golden arc
          r.position.lerp(new THREE.Vector3(EXIT.x + b.out * 3, EXIT.y + b.out * 9 - b.out * b.out * 1.5, EXIT.z), 1 - Math.exp(-dt * 6));
          if (Math.random() < 0.5) this.c.particles.emit(FX.sparkle(r.position.x, r.position.y + 1, r.position.z, [0xffc857, 0xffffff], 3));
        } else if (r.position.distanceTo(target) > 3) r.position.copy(target);
        else r.position.lerp(target, p.id === this.src.me ? 1 : 1 - Math.exp(-dt * 20));
        r.visible = p.st !== 'gone' || Math.sin(now * 10) > 0;
        // standing still: turn to face the camera so the face reads in the side view
        const it = (this.idleT.get(p.id) ?? 0) + (Math.hypot(p.vx, p.vz) < 0.3 && p.l < 0 ? dt : -99);
        this.idleT.set(p.id, Math.max(0, it));
        const faceYaw = it > 0.5 ? 0 : p.yaw;
        let dy = faceYaw - r.rotation.y; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        r.rotation.y += dy * Math.min(1, dt * 14);
      }
      const speed = Math.hypot(p.vx, p.vz);
      const stunned = now < p.su;
      // soft contact shadow on the surface below; smaller and fainter the higher you are
      const sy = supportY(r.position.x, r.position.z, r.position.y + 0.05);
      b.blob.visible = sy !== null && p.st === 'in' && p.l < 0;
      if (sy !== null) { const h = Math.max(0, r.position.y - sy); b.blob.position.set(r.position.x, sy + 0.04, r.position.z); b.blob.scale.setScalar(Math.max(0.4, 1 - h * 0.25)); }
      // rim light tinted by the floor's colour (cool blue / gold / hot orange)
      b.v.rim.value.setHex(RIM[floorOf(p.y)]).multiplyScalar(0.32);
      const fear = this.fearOf(p, v, now);
      b.v.update(dt, { speed, ground: p.g, crouch: p.c, ladder: p.l >= 0, vy: p.g ? 0 : 1, stunned, carrying: v.bag.h === p.id, fear, heat: v.heat, status: p.st, won: p.st === 'escaped' });
      // footsteps on metal
      if (p.g && speed > 1 && p.l < 0) { b.stepT -= dt * speed; if (b.stepT <= 0) { b.stepT = 1.6; this.c.audio.play('step', { pos: r.position, vol: p.id === this.src.me ? 0.8 : 0.5 }); } }
      if (p.l >= 0 && speed === 0) { b.stepT -= dt * 3; if (b.stepT <= 0) { b.stepT = 1; this.c.audio.play('climb', { pos: r.position }); } }
      // cooking: steam then smoke
      b.steam.x = b.smoke.x = r.position.x; b.steam.z = b.smoke.z = r.position.z; b.steam.y = b.smoke.y = r.position.y + b.v.height;
      b.steam.rate = p.st === 'in' && v.heat > 0.45 ? 3 + v.heat * 6 : 0;
      b.smoke.rate = p.st === 'cooked' ? 10 : p.st === 'in' && v.heat > 0.7 ? (v.heat - 0.7) * 25 : 0;
    }

    // bag, hazards, chef, world
    const holder = v.bag.h ? this.bodies.get(v.bag.h) : null;
    this.bag.root.visible = v.ph === 'play' || !!holder;
    this.bag.update(dt, new THREE.Vector3(v.bag.x, v.bag.y, v.bag.z), holder && holder.pv.st === 'in' ? holder.v.bagAnchor : null);
    this.salt.update(v, now);
    this.spoon.update(v, now, dt, this.c.chef.handWorld);
    this.c.kitchen.update(dt, v.heat);
    this.updateChef(dt, v, me);

    // camera: side-view follow with stage zoom; darken the floors above and below
    const myBody = this.bodies.get(this.src.me)!;
    this.rig.update(rawDt, myBody.v.root.position, false, me.l >= 0);
    this.shadeFloors(me);
    this.c.audio.setListener(myBody.v.root.position);
    if (this.c.audio.music && !this.ended) this.c.audio.music.setHeat(v.heat);

    if (!this.ended) this.hud(v, me, now);
    if (v.ph === 'ended' && !this.ended) this.finish(v);
    if (this.ended) { this.endT += rawDt; }
    if (this.flipT >= 0) this.updateFlip(rawDt);
  }

  private fearOf(p: PlayerView, v: View, now: number) {
    const f = floorOf(p.y);
    if (f === 0 && v.f1.ph !== 'safe') return v.f1.ph === 'watch' ? 1 : 0.6;
    if (f === 2 && v.spoon.ph === 'windup') return 0.8;
    if (f === 1 && v.salts.some((s) => !s.done && Math.hypot(s.x - p.x, s.z - p.z) < 2.5 && now < s.impactAt)) return 0.9;
    return 0;
  }

  private updateChef(dt: number, v: View, me: PlayerView) {
    this.moodT -= dt; if (this.moodT <= 0 && !this.ended) this.mood = 'idle';
    const anyF1 = v.pl.some((p) => p.st === 'in' && floorOf(p.y) === 0);
    const live = v.salts.filter((s) => !s.done);
    const saltAt = live.length ? new THREE.Vector3(live[0].x, FLOOR_Y[2], live[0].z) : null;
    this.c.chef.update(dt, {
      f1: anyF1 ? v.f1.ph : 'idle', salt: live.length > 0, saltAt,
      spoon: v.spoon.ph, spoonTop: this.spoon.top,
      look: new THREE.Vector3(me.x, me.y, me.z), mood: this.mood,
    });
    if (live.length && Math.random() < dt * 6) {   // salt pouring from the shaker
      const tip = new THREE.Vector3(); this.c.chef.shakerTip.getWorldPosition(tip);
      this.c.particles.emit({ x: tip.x, y: tip.y, z: tip.z, count: 4, color: 0xffffff, size: [0.15, 0.3], life: [1.2, 1.8], speed: [2, 5], dir: [0, -1, 0], spread: 0.15, gravity: 6, additive: false, alpha: 0.9 });
    }
    if (this.mood === 'angry' && Math.random() < dt * 20) {
      for (const ear of [this.c.chef.earL, this.c.chef.earR]) { const p = new THREE.Vector3(); ear.getWorldPosition(p); this.c.particles.emit({ ...FX.steam(p.x, p.y, p.z), count: 2, size: [1.5, 3] }); }
    }
  }

  private setMood(m: ChefMood, sec: number) { this.mood = m; this.moodT = sec; }

  // ------------------------------------------------------------ events → sound, voice, fx
  private onEvent(e: SimEvent, v: View) {
    const A = this.c.audio, V = this.c.voice, P = this.c.particles, U = this.c.ui;
    const mine = 'id' in e && e.id === this.src.me;
    const body = 'id' in e && typeof e.id === 'string' ? this.bodies.get(e.id) : undefined;
    const pos = body ? body.v.root.position.clone() : undefined;
    const name = body ? VEG_NAME[body.v.veg] : '';
    switch (e.e) {
      case 'f1':
        if (!v.pl.some((p) => p.st === 'in' && floorOf(p.y) === 0)) break;
        if (e.ph === 'warn') A.play('freezeWarn');
        if (e.ph === 'watch') { V.say('freeze', { cooldown: 0 }); A.play('chefBreath'); this.caughtThisWatch = false; }
        if (e.ph === 'safe') {
          A.play('safeGo');
          if (!this.caughtThisWatch && Math.random() < 0.5) V.say('search', { cooldown: 12 });   // he looked and found nobody
          else if (Math.random() < 0.5) V.say('safe', { cooldown: 8 });
        }
        break;
      case 'detect':
        this.caughtThisWatch = true;
        A.play('detect'); A.play('squeakScared', { pos }); V.say('detect', { force: true }); this.setMood('laugh', 2);
        if (mine) { this.rig.shake(0.5); U.toast('CAUGHT! BACK TO THE START', 2); U.flash(); }
        break;
      case 'salt': if (Math.random() < 0.35) A.play('saltShake', { pos: { x: 0, y: 24, z: -6 } }); if (Math.random() < 0.08) V.say('salt', { cooldown: 10 }); break;
      case 'saltLand': {
        A.play('saltImpact', { pos: { x: e.x, y: FLOOR_Y[1], z: e.z } });
        P.emit({ x: e.x, y: FLOOR_Y[1] + 0.4, z: e.z, count: 22, color: [0xffffff, 0xe6eef2], size: [0.1, 0.25], life: [0.4, 0.9], speed: [2, 6], spread: 1, gravity: 9, additive: false, alpha: 0.95 });
        P.emit(FX.dust(e.x, FLOOR_Y[1] + 0.2, e.z, 8));
        const d = Math.hypot(e.x - this.meView.x, e.z - this.meView.z);
        if (d < 6 && floorOf(this.meView.y) === 1) this.rig.shake(0.25 * (1 - d / 6));
        break;
      }
      case 'saltHit':
        A.play('grunt', { pos }); A.play('squeak', { pos });
        if (mine) { this.rig.shake(0.55); U.toast('SALTED!', 1.2); }
        if (Math.random() < 0.6) V.say('salt', { cooldown: 5 });
        this.setMood('laugh', 1.5);
        break;
      case 'spoon':
        if (!v.pl.some((p) => p.st === 'in' && floorOf(p.y) === 2)) break;
        if (e.ph === 'windup') { A.play('spoonWindup', { pos: { x: 0, y: FLOOR_Y[2] + 2, z: 0 } }); if (Math.random() < 0.5) V.say('spoon', { cooldown: 7 }); }
        if (e.ph === 'sweep') A.play('spoonSwoosh', { pos: { x: 0, y: FLOOR_Y[2] + 1, z: 0 } });
        break;
      case 'spoonHit':
        A.play('spoonHit', { pos }); V.say('fall', { force: true }); this.setMood('laugh', 2.5);
        if (pos) P.emit(FX.sparkle(pos.x, pos.y + 1, pos.z, [0xffe066, 0xffffff], 24));
        if (mine) { this.rig.shake(0.9); this.c.slowmo(0.25, 0.35); U.toast('SPOONED! BACK TO FLOOR 1', 2.2); U.flash(); }
        break;
      case 'pickup':
        A.play('bagPickup', { pos }); U.bagFlash(); V.say('pickup', { cooldown: 8 });
        if (pos) P.emit(FX.sparkle(pos.x, pos.y + 1, pos.z, [0xffc857, 0xfff1c1], 30));
        if (mine) U.toast('YOU HAVE THE BAG! CLIMB!', 2); else U.toast(`${name} HAS THE BAG!`, 1.6);
        this.setMood('angry', 2);
        break;
      case 'steal': {
        A.play('bagSteal', { pos }); U.bagFlash(); V.say('steal', { cooldown: 4 });
        if (pos) P.emit(FX.sparkle(pos.x, pos.y + 1, pos.z, [0xffc857, 0xffffff], 40));
        const victim = this.bodies.get(e.from);
        if (mine) { U.toast('STOLEN! نشّلتها!', 1.6); this.rig.shake(0.2); }
        else if (e.from === this.src.me) { U.toast(`${name} STOLE YOUR BAG!`, 1.8); this.rig.shake(0.4); A.play('squeakSad'); }
        if (victim) A.play('squeakScared', { pos: victim.v.root.position });
        break;
      }
      case 'drop': A.play('bagDrop', { pos }); if (mine) U.toast('YOU DROPPED THE BAG!', 1.6); break;
      case 'bagRespawn': A.play('magic'); U.toast('THE BAG RETURNED TO FLOOR 2', 2); break;
      case 'noBag': if (mine) { U.toast('YOU NEED THE BAG!', 2); A.play('error'); } break;
      case 'jump': A.play('jump', { pos, vol: mine ? 1 : 0.5 }); break;
      case 'land': A.play('land', { pos, vol: mine ? 1 : 0.5 }); if (pos) P.emit(FX.dust(pos.x, pos.y + 0.1, pos.z, 4)); break;
      case 'climb': A.play('climb', { pos }); break;
      case 'fall': break;
      case 'heat':
        if (e.stage >= 3) { A.play('heatAlarm'); V.say('heat', { cooldown: 15 }); U.toast(e.stage === 4 ? 'ALMOST COOKED!' : 'IT’S GETTING HOT!', 2); }
        else if (e.stage === 2) V.say('heat', { cooldown: 20 });
        break;
      case 'end': break;
    }
  }

  // ------------------------------------------------------------ HUD
  private hud(v: View, me: PlayerView, now: number) {
    const U = this.c.ui;
    const f = floorOf(me.y);
    U.hudFloor(f, CHAL[f]);
    U.heat(v.heat, CFG.heatSeconds * (1 - v.heat));
    const holder = v.pl.find((p) => p.id === v.bag.h);
    U.bag(holder?.veg ?? null, v.bag.h === this.src.me);
    U.players(v.pl.map((p) => ({ veg: p.veg, floor: floorOf(p.y), out: p.st !== 'in', me: p.id === this.src.me, bag: p.id === v.bag.h })));
    // The chef notices vegetables getting away: anyone climbing up a floor, and above all the bag reaching floor 3.
    for (const p of v.pl) {
      const pf = floorOf(p.y), was = this.floorSeen.get(p.id);
      this.floorSeen.set(p.id, pf);
      if (was === undefined || pf <= was || p.st !== 'in') continue;
      if (pf === 2 && p.id === v.bag.h) this.c.voice.say('bagRun', { force: true });
      else this.c.voice.say('climb', { cooldown: 10 });
    }
    const stunned = now < me.su;
    U.me(me.veg, me.st !== 'in' ? me.st.toUpperCase() : stunned ? 'STUNNED!' : v.bag.h === me.id ? 'CARRYING THE BAG' : `FLOOR ${f + 1}`);

    // big danger banner for my floor
    let danger = false;
    if (f === 0 && v.f1.ph === 'watch') { U.banner({ key: 'watch', text: "DON'T MOVE!", ar: 'ولا حركة!', icon: 'eye', color: 'red', pulse: true }); danger = true; }
    else if (f === 0 && v.f1.ph === 'warn') U.banner({ key: 'warn', text: "HE'S TURNING…", ar: 'انتبه!', icon: 'eye', color: 'amber' });
    else if (f === 0 && this.lastF1 === 'watch' && v.f1.ph === 'safe') U.banner({ key: 'go' + Math.floor(now), text: 'GO!', ar: 'يلا امشوا!', icon: 'walk', color: 'green' });
    else if (f === 2 && v.spoon.ph === 'windup') { const low = v.spoon.kind === 'low'; U.banner({ key: 'sp' + v.spoon.kind + v.spoon.until, text: low ? 'LOW SPOON — JUMP!' : 'HIGH SPOON — DUCK!', ar: low ? 'نط!' : 'وطّي!', icon: low ? 'up' : 'down', color: low ? 'amber' : 'red', pulse: true }); danger = true; }
    else if (f === 2 && v.spoon.ph === 'sweep') { const low = v.spoon.kind === 'low'; U.banner({ key: 'sw' + v.spoon.until, text: low ? 'JUMP!' : 'DUCK! (CTRL / X)', icon: low ? 'up' : 'down', color: low ? 'amber' : 'red', pulse: true }); danger = true; }
    else if (f === 1 && v.salts.some((s) => !s.done)) U.banner({ key: 'salt', text: 'DODGE THE SALT!', ar: 'رشة ملح!', icon: 'salt', color: 'white' });
    else if (!(f === 0 && v.f1.ph === 'safe' && now - (v.f1.until - CFG.safeMax) < 1.2)) U.banner(null);
    if (f === 0 && v.f1.ph === 'safe' && this.lastF1 !== 'safe') setTimeout(() => this.c.ui.banner(null), 1100);
    this.lastF1 = v.f1.ph;
    U.vignette(danger ? 0.85 : v.heat > 0.85 ? 0.4 + Math.sin(now * 6) * 0.15 : 0);
    if (danger && !this.wasDanger) this.c.audio.play('heartbeat');
    this.wasDanger = danger;

    // contextual prompt
    let prompt: string | null = null, gold = false;
    const li = ladderNear(me.x, me.y, me.z, CFG.ladderReach + 0.8);
    const bagFree = !v.bag.h, dBag = Math.hypot(v.bag.x - me.x, v.bag.z - me.z), dyBag = Math.abs(v.bag.y - me.y);
    if (me.st !== 'in') prompt = null;
    else if (stunned) prompt = 'STUNNED…';
    else if (me.l >= 0) prompt = 'W — CLIMB   ·   SPACE — LET GO';
    else if (bagFree && dBag < 3.5 && dyBag < 1.4) { prompt = 'GRAB THE BAG — WALK INTO IT'; gold = true; }
    else if (v.bag.h && v.bag.h !== me.id && holder && Math.abs(holder.y - me.y) < 1.4 && Math.hypot(holder.x - me.x, holder.z - me.z) < CFG.stealRange + 1) {
      prompt = now < v.bag.pu ? 'BAG PROTECTED…' : 'C — STEAL THE BAG!'; gold = now >= v.bag.pu;
    } else if (li >= 0) prompt = 'E — CLIMB THE LADDER';
    else if (f === 2 && Math.hypot(me.x - EXIT.x, me.z - EXIT.z) < 4) { prompt = v.bag.h === me.id ? 'JUMP THROUGH THE GOLDEN RING!' : 'YOU NEED THE BAG!'; gold = v.bag.h === me.id; }
    U.prompt(prompt, gold);
  }

  private updateFlip(dt: number) {
    const before = this.flipT;
    this.flipT += dt;
    this.c.kitchen.flip(this.flipT);
    const P = this.c.particles, A = this.c.audio;
    if (before < 1.75 && this.flipT >= 1.75) { A.play('thud'); A.play('clang'); this.rig.shake(0.8); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; P.emit({ ...FX.steam(Math.cos(a) * 15, -2, Math.sin(a) * 15), count: 3, size: [3, 6] }); } }
    if (before < 2.4 && this.flipT >= 2.4) {
      // the reveal: the cooked vegetables sit proudly on top of the rice dome
      A.play('success'); A.play('magic');
      const top = this.c.kitchen.riceTop;
      [...this.bodies.values()].forEach((b, i, all) => {
        this.c.kitchen.reveal.attach(b.v.root);
        const a = (i - (all.length - 1) / 2) * 0.9;
        b.v.root.position.set(Math.sin(a) * 2.6, this.c.kitchen.dishY(Math.sin(a) * 2.6, Math.cos(a) * 2.6), Math.cos(a) * 2.6); b.v.root.rotation.set(0, 0, 0); b.v.root.scale.setScalar(2.2);
        b.blob.visible = false;
      });
      P.emit(FX.sparkle(0, top + 3, 0, [0xffc857, 0xffffff, 0xe7b85a], 140));
      for (let i = 0; i < 10; i++) P.emit({ ...FX.steam((Math.random() - 0.5) * 16, top, (Math.random() - 0.5) * 16), count: 2, size: [3, 5] });
    }
  }

  private shadeFloors(me: PlayerView) {
    const top = document.getElementById('shade-top')!, bot = document.getElementById('shade-bot')!;
    const f = floorOf(me.y);
    if (me.l >= 0 || this.ended) { top.style.height = bot.style.height = '0'; return; }
    // shade above the far (back) edge of the floor overhead, and below the near (front) edge of ours
    // (the near edge is measured just in front of the camera: points behind it don't project)
    const nearZ = Math.min(R, this.rig.cam.position.z - 1.5);
    const ceil = f < 2 ? this.rig.screenY(FLOOR_Y[f + 1], -R) : -1;
    const floor = this.rig.screenY(FLOOR_Y[f] - 0.3, nearZ);
    const clamp = (v: number) => Math.min(45, Math.max(0, v * 100));
    top.style.height = `${clamp(ceil)}%`;
    bot.style.height = `${clamp(1 - floor)}%`;
    top.style.opacity = String(1 - this.rig.chefReveal * 0.8);
  }

  // Show the chef's face in an inset while he acts on a floor the camera can't see him from.
  wantsChefCam() {
    if (this.ended || this.rig.chefReveal > 0.5) return false;
    const v = this.src.view(), me = this.meView, f = floorOf(me.y);
    return (f === 0 && v.f1.ph !== 'safe') || (f === 1 && v.salts.some((q) => !q.done)) || (f === 2 && v.spoon.ph === 'windup');
  }

  // ------------------------------------------------------------ end of match
  private finish(v: View) {
    this.ended = true;
    const A = this.c.audio, V = this.c.voice, U = this.c.ui;
    U.prompt(null); U.banner(null); U.vignette(0);
    const w = v.winner ? this.bodies.get(v.winner) : null;
    const mine = v.winner === this.src.me;
    if (w) {
      this.setMood('lose', 99);
      V.say(`escape_${w.v.veg}` as 'escape_potato', { force: true });
      A.play('escape'); A.play(mine ? 'success' : 'wrong');
      this.c.slowmo(0.35, 1.2);
      this.rig.cinematic(new THREE.Vector3(EXIT.x - 9, EXIT.y + 6, EXIT.z + 7), new THREE.Vector3(EXIT.x, EXIT.y + 3, EXIT.z));
      this.c.particles.emit(FX.sparkle(EXIT.x, EXIT.y, EXIT.z, [0xffc857, 0xffffff, 0xffa62b], 120));
    } else {
      this.setMood('win', 99);
      V.say('defeat', { force: true });
      A.play('chefLaugh'); A.play('wrong');
      // The maqlouba finale: the whole pot flips onto a tray, then lifts to reveal the dish.
      this.flipT = 0;
      this.c.kitchen.setCutaway(false);
      this.c.kitchen.cooker.attach(this.root);      // the cooked vegetables flip with the pot
      this.rig.cinematic(new THREE.Vector3(0, 26, 62), new THREE.Vector3(0, 6, 0));
    }
    setTimeout(() => this.onEnd(v.winner, mine), w ? 3200 : 5200);
  }

  dispose() {
    for (const b of this.bodies.values()) { this.c.particles.removeEmitter(b.steam); this.c.particles.removeEmitter(b.smoke); }
    this.root.removeFromParent();
    for (const b of this.bodies.values()) b.v.root.removeFromParent();
    this.c.kitchen.resetFlip();
    this.c.ui.hud(false);
    for (const id of ['shade-top', 'shade-bot']) document.getElementById(id)!.style.height = '0';
  }
}

