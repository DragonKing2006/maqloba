import * as THREE from 'three';
import { CFG } from '../shared/config';
import { FLOOR_Y } from '../shared/map';
import type { View } from '../shared/protocol';
import { glowTexture, warnTexture } from './textures';
import { mesh, outlineWorld, toon } from '../characters/toon';
import { model } from '../core/Assets';

// Visuals for the salt storm, the giant spoon, and the one escape bag. All driven by the View
// (the Sim's state), so offline and online look identical.

const TAU = Math.PI * 2;
// Collect meshes first: adding outline children while traversing would recurse into them forever.
function meshesOf(o: THREE.Object3D) { const out: THREE.Mesh[] = []; o.traverse((n) => { if ((n as THREE.Mesh).isMesh) out.push(n as THREE.Mesh); }); return out; }

// ------------------------------------------------------------ salt
interface SaltVis { g: THREE.Group; ring: THREE.Mesh; fill: THREE.Mesh; shadow: THREE.Mesh; crystal: THREE.Mesh; landed: boolean }

export class SaltField {
  readonly root = new THREE.Group();
  private vis = new Map<number, SaltVis>();
  private ringMat = new THREE.MeshBasicMaterial({ map: warnTexture(), transparent: true, depthWrite: false });
  private fillMat = new THREE.MeshBasicMaterial({ color: 0xe63946, transparent: true, opacity: 0.35, depthWrite: false });
  private shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false });
  private crystalGeo: THREE.BufferGeometry = new THREE.OctahedronGeometry(0.62, 1);
  private crystals: THREE.Mesh[] = [];
  readonly loading = this.useTeamCrystal();
  // Team Potato's four salt chunks (salt_chunks.blend, already game-sized) replace the stand-in octahedron;
  // the falling crystals take them in turn.
  private chunkGeos: THREE.BufferGeometry[] = [];
  private async useTeamCrystal() {
    const m = await model('./assets/models/hazards/salt_chunks.glb'); if (!m) return;
    this.chunkGeos = [0, 1, 2, 3].map((i) => (m.getObjectByName(`SaltChunk_${i}`) as THREE.Mesh | undefined)?.geometry).filter((g): g is THREE.BufferGeometry => !!g);
    this.crystals.forEach((x, i) => this.chunkFor(x, i));
  }
  private chunkFor(x: THREE.Mesh, i: number) { if (this.chunkGeos.length) { x.geometry = this.chunkGeos[i % this.chunkGeos.length]; x.scale.y = 1; } }
  private crystalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, metalness: 0.05, emissive: 0x9fb6c8, emissiveIntensity: 0.25, flatShading: true });

  update(v: View, now: number) {
    const live = new Set<number>();
    for (const s of v.salts) {
      live.add(s.id);
      let o = this.vis.get(s.id);
      if (!o) o = this.make(s.x, s.z, s.id);
      const k = Math.min(1, Math.max(0, (now - s.warnAt) / (s.impactAt - s.warnAt)));
      const y0 = FLOOR_Y[1];
      o.fill.scale.setScalar(Math.max(0.01, k));
      o.ring.rotation.z += 0.03;
      o.shadow.scale.setScalar(0.3 + k * 0.9);
      (o.shadow.material as THREE.MeshBasicMaterial).opacity = 0.15 + k * 0.4;
      if (now < s.impactAt) {
        const fall = Math.pow(k, 2.2);
        o.crystal.visible = k > 0.4;
        o.crystal.position.set(s.x, y0 + 4.4 - fall * 4.0 + 0.4, s.z);
        o.crystal.rotation.x += 0.08; o.crystal.rotation.y += 0.05;
      } else {
        o.crystal.visible = true;
        o.crystal.position.y = y0 + 0.4;
        const fade = Math.max(0, 1 - (now - s.impactAt) / 1.4);
        o.crystal.scale.setScalar(0.4 + fade * 0.6);
        o.ring.visible = o.fill.visible = o.shadow.visible = false;
      }
    }
    for (const [id, o] of this.vis) if (!live.has(id)) { this.root.remove(o.g); this.vis.delete(id); }
  }

  private make(x: number, z: number, id: number) {
    const g = new THREE.Group();
    const y = FLOOR_Y[1] + 0.03;
    const R = CFG.saltRadius;
    const ring = new THREE.Mesh(new THREE.CircleGeometry(R, 40), this.ringMat); ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.01, z);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(R * 0.85, 40), this.fillMat); fill.rotation.x = -Math.PI / 2; fill.position.set(x, y, z);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), this.shadowMat.clone()); shadow.rotation.x = -Math.PI / 2; shadow.position.set(x, y + 0.02, z);
    const crystal = new THREE.Mesh(this.crystalGeo, this.crystalMat); this.crystals.push(crystal); crystal.castShadow = true; crystal.scale.set(1, 1.25, 1); this.chunkFor(crystal, this.crystals.length - 1); crystal.visible = false;
    g.add(ring, fill, shadow, crystal);
    this.root.add(g);
    const o = { g, ring, fill, shadow, crystal, landed: false };
    this.vis.set(id, o);
    return o;
  }
}

// ------------------------------------------------------------ spoon
export class Spoon {
  readonly root = new THREE.Group();
  readonly top = new THREE.Vector3(0, FLOOR_Y[2] + 9.5, 0);
  private arm = new THREE.Group();
  private pole: THREE.Mesh;
  private blade: THREE.Group;
  private trail: THREE.Mesh;
  private trailMat: THREE.MeshBasicMaterial;
  private arrows: THREE.Mesh[] = [];
  private glow: THREE.MeshBasicMaterial;
  height = 0;      // current bar height above floor 3

  constructor() {
    const wood = toon(0xa8713f, { rough: 0.6 });
    // the stirring pole: from the spoon's hub up to the chef's hand (vertical when no hand is given)
    this.pole = mesh(new THREE.CylinderGeometry(0.35, 0.45, 1, 16), wood, 0.05);
    this.root.add(this.arm, this.pole);
    // the sweeping blade: long handle + a big carved spoon bowl at the end
    this.blade = new THREE.Group(); this.arm.add(this.blade);
    const handle = mesh(new THREE.BoxGeometry(CFG.spoonReach - 2.2, 0.45, 0.5), wood, 0.05); handle.position.x = (CFG.spoonReach - 2.2) / 2 + 0.3; this.blade.add(handle);
    const bowl = mesh(new THREE.SphereGeometry(1.2, 20, 14, 0, TAU, 0, Math.PI / 2), wood, 0.05);
    bowl.scale.set(1.25, 0.45, 0.85); bowl.rotation.z = Math.PI / 2 + 0.2; bowl.position.x = CFG.spoonReach - 1.1; this.blade.add(bowl);
    void this.useModelBlade(handle, bowl);
    this.glow = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const g = new THREE.Mesh(new THREE.BoxGeometry(CFG.spoonReach, 0.7, 0.9), this.glow); g.position.x = CFG.spoonReach / 2; this.blade.add(g);
    // motion trail fan
    this.trailMat = new THREE.MeshBasicMaterial({ color: 0xfff1c1, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    this.trail = new THREE.Mesh(new THREE.RingGeometry(0.6, CFG.spoonReach, 32, 1, 0, 0.6), this.trailMat);
    this.trail.rotation.x = -Math.PI / 2; this.arm.add(this.trail);
    // direction chevrons on the floor during the windup
    const chev = new THREE.Shape(); chev.moveTo(0, 0); chev.lineTo(0.8, 0.6); chev.lineTo(0, 1.2); chev.lineTo(0.3, 0.6); chev.closePath();
    const am = new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    for (let i = 0; i < 10; i++) { const a = new THREE.Mesh(new THREE.ShapeGeometry(chev), am); a.rotation.x = -Math.PI / 2; this.root.add(a); this.arrows.push(a); }
  }

  // Giant wooden spoon (MilkAndBanana "Cooking Assets", CC0) laid along the sweep radius.
  private async useModelBlade(...old: THREE.Object3D[]) {
    const m = await model('./assets/models/hazards/wooden_spoon.glb'); if (!m) return;
    const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3());
    const long = Math.max(sz.x, sz.z), alongZ = sz.z >= sz.x;
    const g = new THREE.Group(); g.add(m);
    m.position.sub(b.getCenter(new THREE.Vector3()));
    if (alongZ) g.rotation.y = Math.PI / 2;          // model's long axis (z) → the arm's +x
    g.scale.setScalar((CFG.spoonReach - 0.4) / long);
    g.position.x = CFG.spoonReach / 2 + 0.2;
    // point the bowl (the wider end) outward, away from the centre post
    g.updateMatrixWorld(true);
    let wPos = 0, wNeg = 0;
    const v = new THREE.Vector3();   // g has no parent yet, so world space = the arm's frame (x along the blade)
    for (const mm of meshesOf(m)) {
      const pos = mm.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i += 3) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mm.matrixWorld);
        const w = Math.abs(v.z);
        if (v.x - g.position.x > 0) wPos = Math.max(wPos, w); else wNeg = Math.max(wNeg, w);
      }
    }
    if (wNeg > wPos) g.rotation.y += Math.PI;
    old.forEach((o) => o.removeFromParent());
    this.blade.add(g);
    meshesOf(m).forEach((o) => { o.castShadow = true; outlineWorld(o, 0.05); });
  }

  update(v: View, now: number, dt: number, hand: THREE.Vector3 | null = null) {
    const s = v.spoon;
    const target = s.kind === 'low' ? 0.3 : 1.28;
    const restH = 3.2;
    let h = restH, ang = s.a0, warn = 0;
    if (s.ph === 'windup') { const k = 1 - Math.max(0, (s.until - now)) / CFG.spoonWindup; h = restH + (target - restH) * Math.min(1, k * 1.6); warn = 1; }
    else if (s.ph === 'sweep') { h = target; ang = s.a0 + s.dir * TAU * Math.min(1, Math.max(0, (now - s.t0) / CFG.spoonSweepTime)); }
    else { ang = s.a0 + s.dir * TAU; }
    this.height = h;
    this.blade.position.y = FLOOR_Y[2] + h;
    const hub = new THREE.Vector3(0, FLOOR_Y[2] + h + 0.2, 0);
    const top = hand && s.ph !== 'rest' ? hand.clone() : new THREE.Vector3(0, FLOOR_Y[2] + 10, 0);
    const d = top.clone().sub(hub);
    this.pole.position.copy(hub).addScaledVector(d, 0.5);
    this.pole.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    this.pole.scale.set(1, d.length(), 1);
    this.top.copy(top);
    // rotate: blade points along +x of the arm; angle a means direction (cos a, sin a) in x/z
    this.arm.rotation.y = -ang;
    this.trail.position.y = FLOOR_Y[2] + h;
    this.trail.rotation.z = s.dir > 0 ? -0.6 : 0;
    this.trailMat.opacity = s.ph === 'sweep' ? 0.22 : 0;
    this.glow.opacity = warn ? 0.35 + Math.sin(now * 20) * 0.25 : s.ph === 'sweep' ? 0.25 : 0;
    this.glow.color.set(s.kind === 'low' ? 0xffd166 : 0xff4d4d);
    this.arrows.forEach((a, i) => {
      const k = i / this.arrows.length, aa = ang + s.dir * (0.3 + k * 1.4);
      const r = 3 + (i % 3) * 2.2;
      a.position.set(Math.cos(aa) * r, FLOOR_Y[2] + 0.06, Math.sin(aa) * r);
      // chevron points along the sweep's tangent (shape +x → world (cos φ, 0, −sin φ))
      a.rotation.z = Math.atan2(-s.dir * Math.cos(aa), -s.dir * Math.sin(aa));
      (a.material as THREE.MeshBasicMaterial).opacity = warn ? 0.5 + Math.sin(now * 12 - i) * 0.4 : 0;
    });
    void dt;
  }
}

// ------------------------------------------------------------ the one bag
export class BagView {
  readonly root = new THREE.Group();
  private sack: THREE.Group;
  private glow: THREE.Sprite;
  private t = 0;

  constructor() {
    this.sack = new THREE.Group();
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) { const k = i / 16; const r = k < 0.75 ? 0.05 + Math.sin(k / 0.75 * Math.PI * 0.95) * 0.42 : 0.1 + (k - 0.75) * 0.6; pts.push(new THREE.Vector2(Math.max(0.02, r), k * 0.95)); }
    const tl = new THREE.TextureLoader(), hes = (f: string, srgb: boolean) => { const t = tl.load(`./assets/textures/pbr/hessian_380_${f}_1k.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const cloth = new THREE.MeshStandardMaterial({ map: hes('diff', true), normalMap: hes('nor_gl', false), color: 0xf0d6a8, roughness: 0.95 });   // real hessian (Poly Haven, CC0)
    const body = mesh(new THREE.LatheGeometry(pts, 24), cloth, 0.025);
    const rope = mesh(new THREE.TorusGeometry(0.13, 0.035, 8, 20), toon(0xffc857, { rough: 0.5, emissive: 0x6b4a00 }), 0.012);
    rope.rotation.x = Math.PI / 2; rope.position.y = 0.73;
    const tieL = mesh(new THREE.CapsuleGeometry(0.025, 0.22, 3, 6), toon(0xffc857, { rough: 0.5 }), 0.01); tieL.position.set(0.12, 0.62, 0.08); tieL.rotation.z = 0.6;
    this.sack.add(body, rope, tieL);
    this.root.add(this.sack);
    void this.useModelSack();
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffc857, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glow.scale.set(2.2, 2.2, 1); this.glow.position.y = 0.45; this.root.add(this.glow);
  }

  // The escape bag: Team Potato's burlap bag (burlap_bag.blend) — tatreez cross-stitch band,
  // red twisted rope, tassels and a wooden Petra tag. Its own textures are kept; we add a thin gold outline.
  private async useModelSack() {
    const m = await model('./assets/models/hazards/escape_bag.glb'); if (!m) return;
    const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3());
    const s = 1.35 / Math.max(sz.x, sz.y, sz.z);
    const g = new THREE.Group(); g.add(m); g.scale.setScalar(s);
    m.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    this.sack.clear(); this.sack.add(g);
    meshesOf(m).forEach((mm) => {
      // Blender exports its fabric "sheen" at full white strength, which washes the bag out under the
      // game's lights: use plain matte materials with the same textures and colours instead.
      const src = mm.material as THREE.MeshPhysicalMaterial;
      if (src.type === 'MeshPhysicalMaterial') {
        mm.material = new THREE.MeshStandardMaterial({ name: src.name, map: src.map, color: src.color, roughness: Math.max(0.85, src.roughness), metalness: 0, side: THREE.DoubleSide });
        src.dispose();
      }
      (mm.material as THREE.Material).side = THREE.DoubleSide;   // the ruffled top is single-sided cloth
      mm.castShadow = true; outlineWorld(mm, 0.018, 0xffc857);
    });
  }

  // anchor: the carrier's back (world matrix) or null when on the floor
  update(dt: number, ground: THREE.Vector3, anchor: THREE.Object3D | null) {
    this.t += dt;
    if (anchor) {
      anchor.updateWorldMatrix(true, false);
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      anchor.matrixWorld.decompose(p, q, s);
      this.root.position.copy(p).add(new THREE.Vector3(0, -0.45, 0));
      this.root.quaternion.copy(q);
      this.sack.position.y = 0; this.sack.rotation.y = 0;
      this.root.scale.setScalar(0.85);
      this.glow.material.opacity = 0.35;
    } else {
      this.root.position.copy(ground);
      this.root.quaternion.identity();
      this.sack.position.y = 0.35 + Math.sin(this.t * 2.5) * 0.15;   // floating pickup presentation
      this.sack.rotation.y += dt * 1.2;
      this.root.scale.setScalar(1);
      this.glow.material.opacity = 0.6 + Math.sin(this.t * 4) * 0.2;
    }
  }
}
