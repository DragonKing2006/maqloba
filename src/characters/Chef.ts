import * as THREE from 'three';
import { mesh, toon } from './toon';
import { apronTexture } from '../world/textures';
import { damp } from '../utils/tween';
import { KITCHEN_FLOOR } from '../world/Kitchen';

// The giant AI chef (never playable). Built from shapes in the same inked cartoon style as the vegetables.
// He stands behind the stove and leans over the pressure cooker; arms are "rubber hose" and stretch to reach.

export type ChefMood = 'idle' | 'laugh' | 'angry' | 'win' | 'lose';
export interface ChefCtx {
  f1: 'safe' | 'warn' | 'watch' | 'idle';   // idle = nobody on floor 1
  salt: boolean;                             // a salt volley is on its way
  saltAt: THREE.Vector3 | null;
  spoon: 'rest' | 'windup' | 'sweep';
  spoonTop: THREE.Vector3;                   // where the stirring pole's top is
  look: THREE.Vector3 | null;                // a vegetable worth staring at
  mood: ChefMood;
}

const SCALE = 30;

// What the match and the game need from any chef (built-in or the Poly Molly model).
export interface ChefLike {
  readonly root: THREE.Object3D; readonly headWorld: THREE.Vector3;
  readonly earL: THREE.Object3D; readonly earR: THREE.Object3D; readonly shakerTip: THREE.Object3D;
  readonly handWorld: THREE.Vector3 | null;
  update(dt: number, c: ChefCtx): void;
}

export class Chef implements ChefLike {
  readonly handWorld = null;
  readonly root = new THREE.Group();
  private hips = new THREE.Group();
  private head = new THREE.Group();
  private armL = new THREE.Group(); private armR = new THREE.Group();
  private eyeGlow: THREE.MeshBasicMaterial;
  private browL!: THREE.Group; private browR!: THREE.Group;
  private mouth!: THREE.Object3D;
  private face: THREE.MeshStandardMaterial;
  private shaker: THREE.Group;
  private t = 0;
  private yaw = 0; private pitch = 0;
  readonly headWorld = new THREE.Vector3();
  readonly earL = new THREE.Object3D(); readonly earR = new THREE.Object3D();
  readonly shakerTip = new THREE.Object3D();

  constructor() {
    const R = this.root;
    R.position.set(0, KITCHEN_FLOOR, -31); R.scale.setScalar(SCALE);
    const white = toon(0xf4efe4, { rough: 0.8 }), pants = toon(0x2a2f36), shoe = toon(0x1a1410, { rough: 0.4 });
    this.face = toon(0xeba47e, { rough: 0.6 }) as THREE.MeshStandardMaterial;   // warm rosy skin (key art)
    const W = 0.012;

    for (const s of [-1, 1]) {
      const leg = mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.85, 14), pants, W); leg.position.set(s * 0.14, 0.42, 0); R.add(leg);
      const sh = mesh(new THREE.SphereGeometry(0.12, 14, 10), shoe, W); sh.scale.set(1, 0.55, 1.6); sh.position.set(s * 0.14, 0.04, 0.06); R.add(sh);
    }
    this.hips.position.y = 0.85; R.add(this.hips);
    this.hips.rotation.x = 0.55;   // lean over the cooker
    const torso = mesh(new THREE.CylinderGeometry(0.33, 0.36, 0.62, 24), white, W); torso.position.y = 0.3; this.hips.add(torso);
    const belly = mesh(new THREE.SphereGeometry(0.42, 28, 20), white, W); belly.scale.set(1.05, 0.95, 1); belly.position.set(0, 0.14, 0.1); this.hips.add(belly);
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.4, 0.62, 24, 1, true, -0.9, 1.8), new THREE.MeshStandardMaterial({ map: apronTexture(), roughness: 0.9, side: THREE.DoubleSide }));
    apron.position.set(0, 0.08, 0.06); apron.rotation.y = 0; this.hips.add(apron);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshStandardMaterial({ color: 0x27343e }));
      b.position.set(s * 0.1, 0.42 + i * -0.08, 0.32); this.hips.add(b);
    }
    // red neckerchief with a knot and two tails
    const red = toon(0xc81e28, { rough: 0.85 });
    const scarf = mesh(new THREE.TorusGeometry(0.17, 0.055, 10, 24), red, W); scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.63; this.hips.add(scarf);
    const knot = mesh(new THREE.SphereGeometry(0.06, 12, 10), red, W); knot.position.set(0, 0.6, 0.2); this.hips.add(knot);
    for (const s of [-1, 1]) { const tail = mesh(new THREE.ConeGeometry(0.05, 0.16, 4), red, W); tail.position.set(s * 0.05, 0.5, 0.22); tail.rotation.z = s * 0.4 + Math.PI; this.hips.add(tail); }

    // head — matched to the team's key art: round rosy face, double chin, big nose, rosy cheeks,
    // thick angry brows, bushy black handlebar moustache, sideburns, wide toothy grin, puffy toque
    this.head.position.y = 0.84; this.hips.add(this.head);
    const skull = mesh(new THREE.SphereGeometry(0.23, 32, 24), this.face, W); skull.scale.set(1.08, 1.0, 0.98); this.head.add(skull);
    const chin = mesh(new THREE.SphereGeometry(0.17, 24, 16), this.face, W); chin.scale.set(1.1, 0.75, 0.9); chin.position.set(0, -0.15, 0.06); this.head.add(chin);
    const cheekMat = toon(0xf08a7c, { rough: 0.6 });
    for (const s of [-1, 1]) { const c = mesh(new THREE.SphereGeometry(0.075, 16, 12), cheekMat, W * 0.4); c.scale.set(1, 0.85, 0.7); c.position.set(s * 0.13, -0.04, 0.17); this.head.add(c); }
    const nose = mesh(new THREE.SphereGeometry(0.08, 18, 14), toon(0xe7907a, { rough: 0.55 }), W * 0.6); nose.scale.set(1.05, 0.95, 1.05); nose.position.set(0, 0.0, 0.235); this.head.add(nose);
    const hairMat = toon(0x1a1210, { rough: 0.95 });
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.SphereGeometry(0.055, 10, 8), this.face, W * 0.6); ear.scale.set(0.5, 1, 0.8); ear.position.set(s * 0.245, 0.01, 0); this.head.add(ear);
      (s < 0 ? this.earL : this.earR).position.set(s * 0.26, 0, 0); this.head.add(s < 0 ? this.earL : this.earR);
      const side = mesh(new THREE.CapsuleGeometry(0.035, 0.12, 4, 8), hairMat, W * 0.4); side.position.set(s * 0.22, 0.07, 0.06); side.rotation.z = s * 0.15; this.head.add(side);
      for (let k = 0; k < 3; k++) { const curl = mesh(new THREE.SphereGeometry(0.04, 10, 8), hairMat, W * 0.4); curl.position.set(s * (0.13 + k * 0.045), 0.19 - k * 0.02, 0.1 - k * 0.03); this.head.add(curl); }
    }
    // eyes (pupils glow red while watching)
    this.eyeGlow = new THREE.MeshBasicMaterial({ color: 0x1a120c });
    for (const s of [-1, 1]) {
      const w = mesh(new THREE.SphereGeometry(0.052, 16, 12), new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.3 }), W * 0.5); w.scale.set(1, 1.05, 0.6);
      w.position.set(s * 0.085, 0.085, 0.2);
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), this.eyeGlow); p.position.set(-s * 0.008, -0.004, 0.04); w.add(p);
      this.head.add(w);
    }
    const mkBrow = (s: number) => {
      const g = new THREE.Group(); g.position.set(s * 0.09, 0.155, 0.2);
      const b = mesh(new THREE.CapsuleGeometry(0.03, 0.11, 4, 8), hairMat, W * 0.4); b.rotation.z = Math.PI / 2; g.add(b);
      g.rotation.z = s * -0.35; this.head.add(g); return g;
    };
    this.browL = mkBrow(-1); this.browR = mkBrow(1);
    // bushy black handlebar moustache with curled tips
    for (const s of [-1, 1]) {
      const m = mesh(new THREE.CapsuleGeometry(0.048, 0.12, 5, 10), hairMat, W * 0.4);
      m.rotation.z = Math.PI / 2 + s * 0.3; m.position.set(s * 0.075, -0.075, 0.22); this.head.add(m);
      const tip = mesh(new THREE.TorusGeometry(0.035, 0.018, 8, 14, Math.PI * 1.3), hairMat, W * 0.3);
      tip.position.set(s * 0.165, -0.06, 0.19); tip.rotation.set(0, 0, s > 0 ? -0.6 : Math.PI + 0.6); this.head.add(tip);
    }
    // wide grin: dark mouth + a row of teeth; opens wide when he laughs
    const mouth = new THREE.Group(); mouth.position.set(0, -0.145, 0.205); this.head.add(mouth);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 10), new THREE.MeshBasicMaterial({ color: 0x4a1414 })); inner.scale.set(1.25, 1, 0.45); mouth.add(inner);
    const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.03), new THREE.MeshStandardMaterial({ color: 0xfdf8ec, roughness: 0.3 })); teeth.position.set(0, 0.045, 0.02); mouth.add(teeth);
    mouth.scale.y = 0.3; this.mouth = mouth;
    // tall puffy chef's toque
    const band = mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.1, 28), white, W); band.position.y = 0.23; this.head.add(band);
    const top = mesh(new THREE.CylinderGeometry(0.27, 0.215, 0.3, 28), white, W); top.position.y = 0.42; this.head.add(top);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; const puff = mesh(new THREE.SphereGeometry(0.14, 16, 12), white, W); puff.position.set(Math.cos(a) * 0.15, 0.6, Math.sin(a) * 0.15); this.head.add(puff); }
    const crown = mesh(new THREE.SphereGeometry(0.16, 16, 12), white, W); crown.position.y = 0.66; this.head.add(crown);

    // arms: shoulder pivots that aim at a target and stretch (rubber hose)
    for (const [g, s] of [[this.armL, -1], [this.armR, 1]] as const) {
      g.position.set(s * 0.4, 0.52, 0.02); this.hips.add(g);
      const sleeve = mesh(new THREE.CylinderGeometry(0.1, 0.085, 1, 14), white, W); sleeve.rotation.x = Math.PI / 2; sleeve.position.z = 0.5; sleeve.name = 'sleeve';
      const hand = new THREE.Group(); hand.position.z = 1; hand.name = 'hand';
      const palm = mesh(new THREE.SphereGeometry(0.1, 16, 12), this.face, W * 0.6); palm.scale.set(1, 0.8, 1.1); hand.add(palm);
      for (let k = 0; k < 4; k++) { const f = mesh(new THREE.CapsuleGeometry(0.027, 0.08, 4, 6), this.face, W * 0.4); f.position.set((k - 1.5) * 0.048, -0.02, 0.11); f.rotation.x = 1.2; hand.add(f); }
      const thumb = mesh(new THREE.CapsuleGeometry(0.028, 0.06, 4, 6), this.face, W * 0.4); thumb.position.set(-0.1, 0.02, 0.05); thumb.rotation.z = 1; hand.add(thumb);
      // stretch is done by scaling a holder on z, so keep hand separate
      const holder = new THREE.Group(); holder.name = 'stretch'; holder.add(sleeve); g.add(holder); g.add(hand);
    }
    // the salt shaker he holds (with an Arabic label)
    this.shaker = new THREE.Group();
    const body = mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 16), toon(0xeef3f5, { rough: 0.2 }), W * 0.5);
    const cap = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 16), toon(0x9aa8b1, { rough: 0.3 }), W * 0.5); cap.position.y = 0.12;
    this.shaker.add(body, cap); this.shakerTip.position.y = 0.16; this.shaker.add(this.shakerTip);
    this.shaker.rotation.x = Math.PI; this.shaker.position.set(0, -0.05, 0.1);
    this.armR.getObjectByName('hand')!.add(this.shaker);
    this.shaker.visible = false;
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name !== 'ink') o.castShadow = true; });
  }

  private reach(arm: THREE.Group, worldTarget: THREE.Vector3 | null, rest: THREE.Vector3, dt: number) {
    const local = worldTarget ? arm.parent!.worldToLocal(worldTarget.clone()) : rest.clone();
    const dir = local.clone().sub(arm.position);
    const len = Math.max(0.3, Math.min(3, dir.length() - 0.06));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
    arm.quaternion.slerp(q, Math.min(1, dt * 6));
    const holder = arm.getObjectByName('stretch')!, hand = arm.getObjectByName('hand')!;
    const L = damp(holder.scale.z, len, 6, dt);
    holder.scale.z = L; hand.position.z = L;
  }

  update(dt: number, c: ChefCtx) {
    this.t += dt;
    const t = this.t;
    // body: breathing, laughing shakes, angry bounces
    const laugh = c.mood === 'laugh' || c.mood === 'win';
    this.hips.rotation.x = damp(this.hips.rotation.x, 0.55 + (c.f1 === 'watch' ? 0.12 : 0) + (laugh ? Math.sin(t * 18) * 0.03 : 0), 4, dt);
    this.hips.rotation.z = c.mood === 'angry' || c.mood === 'lose' ? Math.sin(t * 22) * 0.02 : damp(this.hips.rotation.z, Math.sin(t * 0.7) * 0.02, 3, dt);
    this.hips.scale.y = 1 + Math.sin(t * 1.6) * 0.01;

    // head: look away (safe), turn back (warn), stare into the cooker (watch), or follow a player
    let yaw = 0, pitch = 0.5;
    if (c.f1 === 'safe') { yaw = 1.2 + Math.sin(t * 0.6) * 0.15; pitch = 0.05; }
    else if (c.f1 === 'warn') { yaw = 0.35; pitch = 0.3; }
    else if (c.f1 === 'watch') { yaw = Math.sin(t * 1.2) * 0.18; pitch = 0.75; }
    else if (c.look) {
      const l = this.head.worldToLocal(c.look.clone()); yaw = Math.atan2(l.x, l.z) * 0.6; pitch = 0.6;
    }
    if (c.mood === 'lose') { yaw = Math.sin(t * 2) * 0.5; pitch = -0.2; }
    this.yaw = damp(this.yaw, yaw, c.f1 === 'watch' ? 9 : 3.5, dt); this.pitch = damp(this.pitch, pitch, 4, dt);
    this.head.rotation.set(this.pitch, this.yaw, 0);
    this.head.getWorldPosition(this.headWorld);

    // eyes glow red while watching; brows by mood
    const glow = c.f1 === 'watch' ? 1 : c.f1 === 'warn' ? 0.5 + Math.sin(t * 30) * 0.5 : 0;
    this.eyeGlow.color.setRGB(0.1 + glow * 0.9, 0.07 * (1 - glow) + glow * 0.08, 0.05);
    const angry = c.mood === 'angry' || c.mood === 'lose' || c.f1 === 'watch' || c.spoon !== 'rest';
    this.browL.rotation.z = damp(this.browL.rotation.z, angry ? -0.6 : c.f1 === 'warn' ? 0.2 : -0.25, 8, dt);
    this.browR.rotation.z = damp(this.browR.rotation.z, angry ? 0.6 : c.f1 === 'warn' ? -0.45 : 0.25, 8, dt);
    this.mouth.scale.y = damp(this.mouth.scale.y, laugh ? 1 + Math.sin(t * 20) * 0.3 : c.mood === 'angry' ? 0.55 : 0.32, 12, dt);
    const red = c.mood === 'angry' || c.mood === 'lose' ? 0.35 : 0;
    this.face.emissive.setRGB(red * 0.6, 0, 0);

    // arms: right hand stirs or salts, left rests on the rim / belly
    this.shaker.visible = c.salt;
    let rTarget: THREE.Vector3 | null = null;
    if (c.spoon !== 'rest') rTarget = c.spoonTop;
    else if (c.salt && c.saltAt) rTarget = c.saltAt.clone().add(new THREE.Vector3(Math.sin(t * 25) * 0.6, 12 + Math.abs(Math.sin(t * 12)) * 1.5, 0));
    // resting: big hands gripping the cooker rim; laughing: hands on the belly
    this.reach(this.armR, rTarget ?? (laugh ? null : new THREE.Vector3(9, 18, -9.5)), new THREE.Vector3(0.3, 0.1, 0.4), dt);
    const lTarget = laugh ? null : new THREE.Vector3(-9, 18, -9.5);
    this.reach(this.armL, c.mood === 'lose' ? this.headWorld.clone().add(new THREE.Vector3(-1.5, 1, 2)) : lTarget, new THREE.Vector3(-0.3, 0.1, 0.4), dt);
  }
}
