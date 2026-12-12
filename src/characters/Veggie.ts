import * as THREE from 'three';
import type { Veg } from '../shared/config';
import { model } from '../core/Assets';
import { mesh, outline, toon } from './toon';
import { potatoSkin, glowTexture } from '../world/textures';
import { damp } from '../utils/tween';

// The three playable vegetables. Visual size differs; gameplay size never does (see shared/config.ts).
// No skeletal rigs: limbs hang from pivot groups and are animated procedurally.

export interface VegState {
  speed: number; ground: boolean; crouch: boolean; ladder: boolean; vy: number;
  stunned: boolean; carrying: boolean; fear: number; heat: number;
  status: 'in' | 'escaped' | 'cooked' | 'gone'; won: boolean;
}

// Cooking multipliers (fresh → heating → cooking → almost → burnt), different for each vegetable.
const COOK: Record<Veg, [number, number, number][]> = {
  potato: [[1, 1, 1], [1.08, 0.98, 0.84], [0.95, 0.72, 0.45], [0.62, 0.42, 0.24], [0.17, 0.12, 0.09]],
  eggplant: [[1, 1, 1], [1.06, 0.9, 0.92], [0.8, 0.58, 0.55], [0.52, 0.36, 0.3], [0.15, 0.11, 0.11]],
  cauliflower: [[1, 1, 1], [1.05, 1.0, 0.82], [1.0, 0.8, 0.5], [0.74, 0.5, 0.27], [0.2, 0.14, 0.1]],
};

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class Veggie {
  readonly root = new THREE.Group();      // world position + yaw (feet at origin)
  readonly body = new THREE.Group();      // squash & stretch pivot
  readonly bagAnchor = new THREE.Object3D();
  armL = new THREE.Group(); armR = new THREE.Group();
  legL = new THREE.Group(); legR = new THREE.Group();
  eyes: ((open: number) => void)[] = [];   // 0 = shut, 1 = open, >1 = wide (fear)
  private eyeOpen = 1;
  browL: THREE.Object3D | null = null; browR: THREE.Object3D | null = null;
  private browRest = { l: 0, r: 0 };
  readonly cookMats: { m: THREE.MeshStandardMaterial | THREE.MeshToonMaterial; c: THREE.Color }[] = [];
  private stars: THREE.Group;
  private t = Math.random() * 10;
  private blinkT = 2;
  private squash = 0;               // >0 squash after landing
  private wasGround = true;
  private cookLevel = -1;
  height = 1.6;                     // visual height (for labels and bag placement)
  readonly veg: Veg;

  constructor(veg: Veg) {
    this.veg = veg;
    this.root.add(this.body);
    this.stars = this.makeStars();
    this.root.add(this.stars);
  }

  // Collect every skin material so cooking can tint it (eyes/teeth are left out on purpose).
  registerCook(...objs: THREE.Object3D[]) {
    for (const o of objs) o.traverse((n) => {
      const m = (n as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (!m || n.name === 'ink' || !('color' in m)) return;
      this.addRim(m);
      if (n.userData.noCook || this.cookMats.some((c) => c.m === m)) return;
      this.cookMats.push({ m, c: m.color.clone() });
    });
  }

  // Fresnel rim light so the characters pop against busy steel; tinted per floor by the match.
  readonly rim = { value: new THREE.Color(0x000000) };
  private addRim(m: THREE.Material) {
    if (m.userData.rim || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
    m.userData.rim = true;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.rimColor = this.rim;
      sh.fragmentShader = 'uniform vec3 rimColor;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.5);\n  totalEmissiveRadiance += rimColor * rimF;');
    };
    m.customProgramCacheKey = () => 'mq-rim';
  }

  private makeStars() {
    const g = new THREE.Group();
    const mat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffe066, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 5; i++) { const s = new THREE.Sprite(mat); s.scale.setScalar(0.32); g.add(s); }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: 0xfff3a0 }));
    g.children.forEach((s) => s.add(star.clone()));
    g.visible = false;
    return g;
  }

  update(dt: number, s: VegState) {
    this.t += dt;
    const t = this.t;
    const run = Math.min(1, s.speed / 5.2);

    // ---- body squash/stretch ----
    if (s.ground && !this.wasGround) this.squash = 1;
    this.wasGround = s.ground;
    this.squash = Math.max(0, this.squash - dt * 5);
    let sy = 1 + Math.sin(t * 2.2) * 0.02;                        // breathing
    sy += Math.abs(Math.sin(t * 11 * Math.max(run, 0.01))) * 0.06 * run;  // run bob
    if (!s.ground && !s.ladder) sy += s.vy > 0 ? 0.14 : -0.04;      // stretch on the way up
    sy -= this.squash * 0.28;
    if (s.crouch) sy *= 0.58;
    if (s.status === 'cooked') sy = 0.45 + Math.sin(t * 3) * 0.02;
    const sxz = 1 / Math.sqrt(Math.max(0.35, sy));
    this.body.scale.set(damp(this.body.scale.x, sxz, 18, dt), damp(this.body.scale.y, sy, 18, dt), damp(this.body.scale.z, sxz, 18, dt));
    this.body.rotation.x = damp(this.body.rotation.x, s.crouch ? 0.2 : run * 0.14, 10, dt);
    this.body.position.y = s.won ? Math.abs(Math.sin(t * 8)) * 0.6 : 0;
    this.body.rotation.y = s.won ? t * 6 : damp(this.body.rotation.y, 0, 8, dt);
    // trembling with fear or when stunned
    const shake = s.stunned ? 0.06 : s.fear * 0.025;
    this.body.position.x = (Math.random() - 0.5) * shake;
    this.body.rotation.z = s.stunned ? Math.sin(t * 9) * 0.18 : damp(this.body.rotation.z, 0, 8, dt);

    // ---- limbs ----
    const sw = Math.sin(t * 11) * (0.15 + 0.75 * run);
    let aL = -sw * 0.9, aR = sw * 0.9, lL = sw, lR = -sw, sideL = 0.15, sideR = -0.15;
    if (s.ladder) { const c = Math.sin(t * 9); aL = -2.4 + c * 0.5; aR = -2.4 - c * 0.5; lL = -0.6 + c * 0.5; lR = -0.6 - c * 0.5; }
    else if (!s.ground) { aL = aR = -2.6 + Math.sin(t * 20) * (s.vy < -8 ? 0.6 : 0.1); sideL = 0.6; sideR = -0.6; lL = 0.4; lR = -0.2; }
    if (s.carrying && s.ground && !s.ladder) { aL = aL * 0.4 + 0.5; aR = aR * 0.4 + 0.5; }
    if (s.won) { aL = aR = -2.8 + Math.sin(t * 14) * 0.3; sideL = 0.5; sideR = -0.5; }
    if (s.fear > 0.6 && run < 0.1 && s.ground) { aL = aR = -1.2; sideL = 0.9; sideR = -0.9; }
    if (s.status === 'cooked') { aL = aR = 0.2; sideL = 1.3; sideR = -1.3; lL = lR = 1.4; }
    this.armL.rotation.x = damp(this.armL.rotation.x, aL, 14, dt); this.armR.rotation.x = damp(this.armR.rotation.x, aR, 14, dt);
    this.armL.rotation.z = damp(this.armL.rotation.z, sideL, 10, dt); this.armR.rotation.z = damp(this.armR.rotation.z, sideR, 10, dt);
    this.legL.rotation.x = damp(this.legL.rotation.x, lL, 14, dt); this.legR.rotation.x = damp(this.legR.rotation.x, lR, 14, dt);

    // ---- face ----
    this.blinkT -= dt;
    const closed = s.status === 'cooked' || (this.blinkT < 0.12 && this.blinkT > 0);
    if (this.blinkT < 0) this.blinkT = 2.5 + Math.random() * 3;
    const wide = 1 + s.fear * 0.35;
    this.eyeOpen = damp(this.eyeOpen, closed ? 0.1 : wide, 30, dt);
    for (const e of this.eyes) e(this.eyeOpen);
    const worry = Math.max(s.fear, s.stunned ? 1 : 0, s.heat > 0.7 ? (s.heat - 0.7) * 3 : 0);
    if (this.browL) this.browL.rotation.z = damp(this.browL.rotation.z, this.browRest.l * (1 - worry * 1.8), 10, dt);
    if (this.browR) this.browR.rotation.z = damp(this.browR.rotation.z, this.browRest.r * (1 - worry * 1.8), 10, dt);

    // ---- stun stars ----
    this.stars.visible = s.stunned;
    if (s.stunned) {
      this.stars.position.y = this.height + 0.25;
      this.stars.children.forEach((c, i) => { const a = t * 5 + (i / 5) * Math.PI * 2; c.position.set(Math.cos(a) * 0.5, Math.sin(t * 7 + i) * 0.06, Math.sin(a) * 0.5); });
    }

    // ---- cooking tint (continuous with the shared heat) ----
    const level = Math.round(s.heat * 100);
    if (level !== this.cookLevel) {
      this.cookLevel = level;
      const pal = COOK[this.veg], x = Math.min(0.999, s.heat) * (pal.length - 1), i = Math.floor(x), f = x - i;
      const a = pal[i], b = pal[Math.min(pal.length - 1, i + 1)];
      const m = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      for (const { m: mat, c } of this.cookMats) mat.color.setRGB(Math.min(1, c.r * m[0]), Math.min(1, c.g * m[1]), Math.min(1, c.b * m[2]));
    }
  }

  setBrows(l: THREE.Object3D, r: THREE.Object3D) { this.browL = l; this.browR = r; this.browRest = { l: l.rotation.z, r: r.rotation.z }; }
}

// Find the surface z of `target` at (x, y) by shooting a ray from the front (+z).
function surfaceZ(target: THREE.Object3D, x: number, y: number) {
  target.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(v3(x, y, 5), v3(0, 0, -1));
  const hit = rc.intersectObject(target, true).find((h) => h.object.name !== 'ink');
  return hit ? hit.point.z : 0;
}

// Eye: sclera + iris + pupil, with an optional heavy upper lid (angry / tired look).
function eye(r: number, iris: number, lid: number | null, lidTilt: number, sclera = 0xfffaf0) {
  const g = new THREE.Group();
  const w = mesh(new THREE.SphereGeometry(r, 20, 14), toon(sclera, { rough: 0.3 }), r * 0.18, false);
  w.userData.noCook = true;
  const ir = new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, 16, 10), new THREE.MeshStandardMaterial({ color: iris, roughness: 0.3 }));
  ir.position.z = r * 0.62; ir.scale.z = 0.5;
  const pu = new THREE.Mesh(new THREE.SphereGeometry(r * 0.26, 12, 8), new THREE.MeshBasicMaterial({ color: 0x0a0806 }));
  pu.position.z = r * 0.88; pu.scale.z = 0.4;
  const hl = new THREE.Mesh(new THREE.SphereGeometry(r * 0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  hl.position.set(r * 0.18, r * 0.2, r * 0.97);
  g.add(w, ir, pu, hl);
  g.traverse((o) => (o.userData.noCook = true));   // eyes stay readable while the skin cooks
  if (lid !== null) {
    const l = mesh(new THREE.SphereGeometry(r * 1.06, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), toon(lid), r * 0.12, false);
    l.rotation.set(-0.35, 0, lidTilt); g.add(l);
  }
  return g;
}

function brow(w: number, h: number, tilt: number) {
  const b = new THREE.Mesh(new THREE.CapsuleGeometry(h / 2, w, 4, 8), new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 0.9 }));
  b.rotation.z = Math.PI / 2 + tilt; b.userData.noCook = true;
  const g = new THREE.Group(); g.add(b); g.rotation.z = tilt; b.rotation.z = Math.PI / 2;
  return g;
}

function limb(len: number, r: number, mat: THREE.Material) {
  const m = mesh(new THREE.CapsuleGeometry(r, len, 4, 8), mat, 0.018);
  m.position.y = -len / 2 - r;
  return m;
}

// ================================================================ POTATO
// Big pear-shaped body, angry orange eyes under thick brows, tiny sprout, stubby arms, very short legs.
export function makePotato(): Veggie {
  const v = new Veggie('potato');
  v.height = 1.55;
  const geo = new THREE.SphereGeometry(1, 64, 48);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const widen = y < 0 ? 1 + 0.22 * -y : 1 - 0.14 * y;      // pear: heavy bottom, narrower top
    const lump = 1 + 0.045 * Math.sin(x * 5 + y * 3) + 0.035 * Math.sin(z * 6 - y * 4) + 0.03 * Math.sin((x + z) * 9);
    x *= widen * lump; z *= widen * lump * 0.92; y *= lump;
    if (y < -0.8) y = -0.8 + (y + 0.8) * 0.4;                  // flattened base
    p.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  const skin = toon(0xffffff, { map: potatoSkin(), rough: 0.85 });
  const bodyM = mesh(geo, skin, 0.035);
  bodyM.scale.setScalar(0.78); bodyM.position.y = 0.82;
  v.body.add(bodyM);

  // face (front = +z)
  const fy = 1.12;
  const fz = surfaceZ(bodyM, 0, fy);
  for (const s of [-1, 1]) {
    const e = eye(0.13, 0xe07b1a, 0xa77a50, s * 0.35);
    const ez = surfaceZ(bodyM, s * 0.2, fy);
    e.position.set(s * 0.2, fy, ez - 0.04);
    v.body.add(e); v.eyes.push((o) => (e.scale.y = o));
  }
  const bl = brow(0.3, 0.075, -0.45), br = brow(0.3, 0.075, 0.45);
  bl.position.set(-0.2, fy + 0.16, fz + 0.03); br.position.set(0.2, fy + 0.16, fz + 0.03);
  v.body.add(bl, br); v.setBrows(bl, br);
  // grumpy flat mouth + a lumpy nose crease
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 20, Math.PI * 0.7), new THREE.MeshBasicMaterial({ color: 0x1a120c }));
  mouth.rotation.z = Math.PI * 0.15 + Math.PI; mouth.position.set(0, fy - 0.12, surfaceZ(bodyM, 0, fy - 0.3) + 0.02); mouth.scale.y = 0.35;
  v.body.add(mouth);
  const nose = mesh(new THREE.SphereGeometry(0.1, 12, 10), skin, 0.015);
  nose.position.set(0.02, fy - 0.08, surfaceZ(bodyM, 0, fy - 0.08) - 0.02); nose.scale.set(1.3, 0.7, 0.8);
  v.body.add(nose);
  // sprout: dark green leaf + a little curl of peel
  const leaf = mesh(new THREE.SphereGeometry(0.16, 14, 10), toon(0x24532f), 0.02);
  leaf.scale.set(0.9, 1.3, 0.35); leaf.position.set(0.05, 1.62, 0); leaf.rotation.z = -0.3;
  const curl = mesh(new THREE.TorusGeometry(0.07, 0.03, 6, 12, Math.PI * 1.4), skin, 0.012);
  curl.position.set(-0.1, 1.56, 0.02);
  v.body.add(leaf, curl);
  // stubby arms sticking out sideways, tiny three-finger hands
  const limbMat = skin;
  for (const [g, s] of [[v.armL, -1], [v.armR, 1]] as const) {
    g.position.set(s * 0.62, 0.98, 0.05);
    const a = limb(0.22, 0.055, limbMat); g.add(a);
    for (let k = -1; k <= 1; k++) { const f = mesh(new THREE.CapsuleGeometry(0.025, 0.06, 3, 6), limbMat, 0.01); f.position.set(k * 0.035, -0.4, 0); f.rotation.z = k * 0.4; g.add(f); }
    g.rotation.z = s * -1.2;
    v.body.add(g);
  }
  // extremely short legs, small brown feet
  const foot = toon(0x6e4a2e, { rough: 0.8 });
  for (const [g, s] of [[v.legL, -1], [v.legR, 1]] as const) {
    g.position.set(s * 0.26, 0.2, 0);
    g.add(limb(0.04, 0.07, skin));
    const f = mesh(new THREE.SphereGeometry(0.15, 14, 10), foot, 0.02); f.scale.set(1.1, 0.5, 1.4); f.position.set(0, -0.16, 0.05);
    g.add(f);
    v.body.add(g);
  }
  v.bagAnchor.position.set(0, 0.95, -0.62); v.body.add(v.bagAnchor);
  v.registerCook(v.body);
  return v;
}

// ================================================================ TEAM POTATO MODELS (GLB)
// All three characters are the team's own models with named mesh parts (Left_Arm, Right_Hand, Left_Leg,
// Left_Foot, ...). No rig: limbs are re-hung on pivot groups computed from each part's bounds, then animated
// procedurally. Visual scale differs per model; gameplay size never does.
interface ModelSpec { url: string; scale: number; ink: number; lid?: { y: number; z: number; r: number; color: number } }
const MODELS: Record<Veg, ModelSpec> = {
  potato: { url: './assets/characters/potato/Potato_Team_Rigged.glb', scale: 0.58, ink: 0.022 },   // potato.blend, bone-rigged
  // eggplant.blend / cauliflower.blend: toon colours baked in by the export, sized to the old models' screen height
  eggplant: { url: './assets/characters/eggplant/Eggplant_Team_Toon.glb', scale: 0.58, ink: 0.014 },
  cauliflower: { url: './assets/characters/cauliflower/Cauliflower_Team_Toon.glb', scale: 0.68, ink: 0.005 },   // modelled face: keep the ink thin
};

export async function fromModel(veg: Veg): Promise<Veggie | null> {
  const spec = MODELS[veg];
  const src = await model(spec.url);
  if (!src) return null;
  const v = new Veggie(veg);
  const holder = new THREE.Group(); holder.scale.setScalar(spec.scale); v.body.add(holder);
  src.updateMatrixWorld(true);
  const parts: THREE.Mesh[] = [];
  src.traverse((o) => { if ((o as THREE.Mesh).isMesh) parts.push(o as THREE.Mesh); });
  // Rigged models (the potato) hang their parts off bones: lift each part into the model's own space, keeping
  // where it is, and map Blender's .L/.R names (the loader strips the dot: PotatoArmL) to Left_/Right_.
  for (const m of parts) {
    if (m.parent !== src) src.attach(m);
    const lr = /(Arm|Hand|Leg|Knee|Foot)([LR])$/.exec(m.name);
    if (lr && !/^(Left|Right)_/.test(m.name)) m.name = (lr[2] === 'L' ? 'Left_' : 'Right_') + lr[1];
  }
  // own material copies per instance: cooking tints must never leak into other copies of this model
  for (const m of parts) {
    m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
    // A part with no material gets glTF's default, which is fully metallic (renders dark): make it matte skin.
    const mat = m.material as THREE.MeshStandardMaterial;
    if (!mat.name && mat.metalness === 1) { mat.metalness = 0; mat.roughness = 0.65; }
  }
  const box = (m: THREE.Mesh) => new THREE.Box3().setFromObject(m);
  const limb = (side: 'Left' | 'Right', re: RegExp) => parts.filter((m) => m.name.startsWith(side + '_') && re.test(m.name));
  const ARM = /_(Arm|Hand|Finger)/, LEG = /_(Leg|Knee|Foot)/;
  const pivotOf = (ms: THREE.Mesh[], kind: 'arm' | 'leg') => {
    const main = ms.find((m) => /_(Arm|Leg)$/.test(m.name)) ?? ms.find((m) => /_Foot$/.test(m.name)) ?? ms[0];
    const b = box(main), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
    if (kind === 'arm' && sz.x > sz.y) return new THREE.Vector3(c.x < 0 ? b.max.x : b.min.x, c.y, c.z);   // stubby sideways arms: pivot at the body end
    return new THREE.Vector3(c.x, b.max.y, c.z);                                                          // hanging limbs/feet: pivot at the top
  };
  const hang = (g: THREE.Group, ms: THREE.Mesh[], kind: 'arm' | 'leg') => {
    if (!ms.length) return;
    const piv = pivotOf(ms, kind);
    g.position.copy(piv); holder.add(g);
    for (const m of ms) { m.removeFromParent(); m.position.sub(piv); g.add(m); }
  };
  hang(v.armL, limb('Left', ARM), 'arm'); hang(v.armR, limb('Right', ARM), 'arm');
  hang(v.legL, limb('Left', LEG), 'leg'); hang(v.legR, limb('Right', LEG), 'leg');
  for (const m of parts) if (m.parent && !(m.parent === v.armL || m.parent === v.armR || m.parent === v.legL || m.parent === v.legR)) { m.removeFromParent(); holder.add(m); }
  // ink outlines (thin on small parts), shadows, and keep eyes/clips/face marks out of the cooking tint
  for (const m of parts) {
    m.castShadow = true;
    const small = box(m).getSize(new THREE.Vector3()).length() < 0.25;
    if (/Body/.test(m.name)) outline(m, spec.ink);
    else if (!small && !/Eye|Pupil|Lid|Crease|Mouth|Lip|Mark|Spot|Vein|Brow|Ink/.test(m.name)) outline(m, 0.008);
    if (/Eye|Pupil|Clip|Mouth|Lip|Mark|Brow|Ink/.test(m.name)) m.userData.noCook = true;
  }
  const all = new THREE.Box3().setFromObject(holder);
  v.height = all.max.y;
  v.bagAnchor.position.set(0, all.max.y * 0.45 / spec.scale, all.min.z / spec.scale - 0.02); holder.add(v.bagAnchor);
  if (spec.lid) {
    // The eggplant's face is sculpted + painted; blink by showing a thin purple lid over the eyes.
    const body = parts.find((m) => /Body/.test(m.name))!;
    const lidMat = (body.material as THREE.MeshStandardMaterial).clone(); lidMat.map = null; lidMat.color.set(spec.lid.color);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(spec.lid.r, spec.lid.r, 0.12, 32, 1, true, -1.1, 2.2), lidMat);
    lid.position.set(0, spec.lid.y, spec.lid.z); lid.visible = false; holder.add(lid);
    v.eyes.push((o) => (lid.visible = o < 0.5));
  }
  // The cauliflower's heavy upper lids droop further to blink.
  const lids = parts.filter((m) => /Heavy_Upper_Lid/.test(m.name));
  if (lids.length) { const base = lids.map((l) => l.position.y); v.eyes.push((o) => lids.forEach((l, i) => (l.position.y = base[i] - (o < 0.5 ? 0.05 : 0)))); }
  v.registerCook(holder);
  return v;
}

// ================================================================ PROCEDURAL FALLBACKS
// Used only if a model file fails to load.
// Cauliflower from the team sketch: a big cloud of tan florets with hair clips, tired heavy-lidded eyes,
// a long stalk body splitting into skinny legs with fluffy cuffs, and thin dangling arms.
export function makeCauliflower(): Veggie {
  const v = new Veggie('cauliflower');
  v.height = 2.15;
  const floret = toon(0xd9bd92, { rough: 0.9 });
  const shade = toon(0xb99a6c, { rough: 0.9 });
  const stalk = toon(0xd6bb90, { rough: 0.8 });

  // floret head: three big lobes + many small bumps
  const head = new THREE.Group(); head.position.y = 1.55; v.body.add(head);
  const lobes: [number, number, number, number][] = [[0, 0.35, 0, 0.5], [-0.42, 0.05, 0, 0.42], [0.42, 0.05, 0, 0.42], [-0.2, 0.15, -0.2, 0.42], [0.22, 0.12, -0.22, 0.42], [0, -0.05, 0.12, 0.38]];
  for (const [x, y, z, r] of lobes) { const m = mesh(new THREE.SphereGeometry(r, 24, 18), floret, 0.03); m.position.set(x, y, z); head.add(m); }
  const rnd = (a: number) => Math.sin(a * 91.7) * 0.5 + 0.5;
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4, el = 0.15 + rnd(i) * 1.2, r = 0.13 + rnd(i + 5) * 0.08;
    const m = mesh(new THREE.SphereGeometry(r, 12, 10), i % 4 ? floret : shade, 0.018);
    m.position.set(Math.cos(a) * Math.sin(el) * 0.62, Math.cos(el) * 0.45 + 0.1, Math.sin(a) * Math.sin(el) * 0.5 - 0.05);
    head.add(m);
  }
  // face on the lower front of the head
  const fy = 1.5;
  for (const s of [-1, 1]) {
    const e = eye(0.15, 0xe2a73a, 0xa88a60, s * -0.05, 0xf6e6b8);
    e.position.set(s * 0.19, fy, surfaceZ(head, s * 0.17, fy) - 0.03);
    v.body.add(e); v.eyes.push((o) => (e.scale.y = o));
  }
  const fz = surfaceZ(head, 0, fy);
  const bl = brow(0.3, 0.075, 0.06), br = brow(0.3, 0.075, -0.06);
  bl.position.set(-0.19, fy + 0.17, fz + 0.05); br.position.set(0.19, fy + 0.17, fz + 0.05);
  v.body.add(bl, br); v.setBrows(bl, br);
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 12, Math.PI), new THREE.MeshBasicMaterial({ color: 0x1a120c }));
  mouth.position.set(0.02, fy - 0.24, surfaceZ(head, 0, fy - 0.24) + 0.01); mouth.rotation.z = Math.PI;
  const mole = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), new THREE.MeshBasicMaterial({ color: 0x1a120c }));
  mole.position.set(-0.1, fy - 0.17, surfaceZ(head, -0.1, fy - 0.17) + 0.01);
  v.body.add(mouth, mole);
  // hair clips (magenta + teal), straight from the sketch
  const clip = (x: number, y: number, c: number, rz: number) => {
    const g = new THREE.Group();
    for (const dy of [0, 0.07]) { const b = mesh(new THREE.BoxGeometry(0.2, 0.05, 0.06), toon(c, { rough: 0.4 }), 0.01); b.position.y = dy; g.add(b); }
    g.position.set(x, y, surfaceZ(head, x, y) - 0.01); g.rotation.z = rz; g.traverse((o) => (o.userData.noCook = true));
    v.body.add(g);
  };
  clip(-0.3, 2.2, 0xc2188f, -0.25); clip(0.28, 2.16, 0xc2188f, 0.3); clip(-0.62, 1.82, 0x168a86, 0.7); clip(0.62, 1.78, 0x168a86, -0.5);
  // stalk body tapering down
  const st = mesh(new THREE.CylinderGeometry(0.17, 0.3, 0.85, 18), stalk, 0.025); st.position.y = 1.0; v.body.add(st);
  // thin long arms dangling from the stalk
  for (const [g, s] of [[v.armL, -1], [v.armR, 1]] as const) {
    g.position.set(s * 0.26, 1.28, 0); g.add(limb(0.62, 0.03, stalk));
    const h = mesh(new THREE.SphereGeometry(0.05, 10, 8), stalk, 0.01); h.position.y = -0.74; g.add(h);
    g.rotation.z = s * 0.15; v.body.add(g);
  }
  // skinny legs with fluffy floret cuffs and small feet
  for (const [g, s] of [[v.legL, -1], [v.legR, 1]] as const) {
    g.position.set(s * 0.1, 0.62, 0); g.add(limb(0.42, 0.06, stalk));
    for (let k = 0; k < 5; k++) { const c = mesh(new THREE.SphereGeometry(0.07, 10, 8), floret, 0.012); const a = (k / 5) * Math.PI * 2; c.position.set(Math.cos(a) * 0.07, -0.42, Math.sin(a) * 0.07); g.add(c); }
    const f = mesh(new THREE.SphereGeometry(0.08, 12, 8), shade, 0.015); f.scale.set(1, 0.5, 1.5); f.position.set(0, -0.6, 0.04); g.add(f);
    v.body.add(g);
  }
  v.bagAnchor.position.set(0, 1.15, -0.32); v.body.add(v.bagAnchor);
  v.registerCook(v.body);
  return v;
}

export async function makeVeggie(veg: Veg): Promise<Veggie> {
  const m = await fromModel(veg);
  if (m) return m;
  if (veg === 'potato') return makePotato();
  if (veg === 'cauliflower') return makeCauliflower();
  const v = new Veggie('eggplant');   // last-resort stand-in
  const f = mesh(new THREE.CapsuleGeometry(0.3, 1.2, 6, 16), toon(0xa06ac9)); f.position.y = 1.1; v.body.add(f); v.registerCook(v.body);
  return v;
}
