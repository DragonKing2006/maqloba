import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadModel } from '../core/Assets';
import { glowTexture } from '../world/textures';
import { damp } from '../utils/tween';
import { KITCHEN_FLOOR } from '../world/Kitchen';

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
// What the match and the game need from the chef.
export interface ChefLike {
  readonly root: THREE.Object3D; readonly headWorld: THREE.Vector3;
  readonly earL: THREE.Object3D; readonly earR: THREE.Object3D; readonly shakerTip: THREE.Object3D;
  readonly handWorld: THREE.Vector3 | null;
  update(dt: number, c: ChefCtx): void;
}

// Version 1.1 chef: "Fatty Chef" by Chenchanchong (Sketchfab, CC-BY 4.0) with a moustache by Borgen (Sketchfab,
// CC-BY), combined by Team Potato. The model only has a T-pose, so every frame the game poses its bones itself:
// lean over the pot, turn the head to watch floor 1, glow the eyes red, point the arms at the rim or the salt,
// open the jaw to laugh. He is the only chef: nothing stands in while the file loads (the game waits for it).
export const CHEF_MODEL_URL = './assets/characters/chef/fatty_chef_mustache.glb';
const HEIGHT = 70;          // world units, shoes to hat top
const MODEL_HEIGHT = 1.8;   // the model's own height in metres, feet at y = 0

type Bones = Record<'hip' | 'spine1' | 'spine2' | 'neck' | 'head' | 'jaw' | 'lArm' | 'lFore' | 'lHand' | 'rArm' | 'rFore' | 'rHand' | 'lEye' | 'rEye', THREE.Bone>;
const BONE_NAMES: Record<keyof Bones, string> = {
  hip: 'CC_Base_Hip_02', spine1: 'CC_Base_Spine01_034', spine2: 'CC_Base_Spine02_035', neck: 'CC_Base_NeckTwist01_036',
  head: 'CC_Base_Head_038', jaw: 'CC_Base_JawRoot_040', lEye: 'CC_Base_L_Eye_046', rEye: 'CC_Base_R_Eye_045',
  lArm: 'CC_Base_L_Upperarm_050', lFore: 'CC_Base_L_Forearm_051', lHand: 'CC_Base_L_Hand_055',
  rArm: 'CC_Base_R_Upperarm_078', rFore: 'CC_Base_R_Forearm_079', rHand: 'CC_Base_R_Hand_083',
};

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion(), q3 = new THREE.Quaternion();

// Rotate a bone by a rotation given in world space (on top of its current pose).
const qp = new THREE.Quaternion(), qd = new THREE.Quaternion();   // private to turnWorld: callers pass q1/q3 in
function turnWorld(bone: THREE.Object3D, worldRot: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(qp);
  qd.copy(qp).invert().multiply(worldRot).multiply(qp);   // the same rotation, expressed in the parent's space
  bone.quaternion.premultiply(qd);
  bone.updateWorldMatrix(false, true);
}
// Swing a bone so the direction to its child points at a world target.
function aim(bone: THREE.Object3D, child: THREE.Object3D, target: THREE.Vector3, amount = 1) {
  bone.getWorldPosition(v1); child.getWorldPosition(v2);
  v2.sub(v1).normalize(); v3.copy(target).sub(v1).normalize();
  q3.setFromUnitVectors(v2, v3);
  if (amount < 1) q3.slerp(q1.identity(), 1 - amount);
  turnWorld(bone, q3);
}

export class ChefModel implements ChefLike {
  readonly root = new THREE.Group();
  readonly headWorld = new THREE.Vector3();
  readonly earL = new THREE.Object3D(); readonly earR = new THREE.Object3D();
  readonly shakerTip = new THREE.Object3D();
  readonly handWorld = null;
  readonly ready: Promise<void>;
  private bones: Bones | null = null;
  private base = new Map<THREE.Bone, THREE.Quaternion>();
  private eyes: THREE.Sprite[] = [];
  private eyeMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff2a1a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  private shaker = new THREE.Group();
  private t = 0; private yaw = 0; private pitch = 0; private lean = 1.0; private jaw = 0;
  // the model's right arm is on the -x side (he faces the camera)
  private rHandAt = new THREE.Vector3(-9, 18, -9.5); private lHandAt = new THREE.Vector3(9, 18, -9.5);

  constructor() {
    this.root.add(this.earL, this.earR, this.shakerTip);   // until the model gives them a head and a hand
    this.ready = this.load();
  }

  private async load() {
    const src = await loadModel(CHEF_MODEL_URL); if (!src) return;
    const m = SkeletonUtils.clone(src) as THREE.Group;
    const find = (n: string) => m.getObjectByName(n) as THREE.Bone | undefined;
    const bones = {} as Bones;
    for (const k of Object.keys(BONE_NAMES) as (keyof Bones)[]) { const b = find(BONE_NAMES[k]); if (!b) { console.warn('[Maqlouba] chef bone missing', BONE_NAMES[k]); return; } bones[k] = b; }
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true; mesh.frustumCulled = false;
      for (const mat of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]) {
        mat.transparent = false; mat.depthWrite = true; mat.alphaTest = 0.5;   // the skin was exported as BLEND: draw it solid
      }
    });
    // stand behind the stove
    // (a fresh skinned clone can't be measured until its skeleton has run, so use the file's known size)
    m.scale.setScalar(HEIGHT / MODEL_HEIGHT);
    const holder = new THREE.Group(); holder.position.set(0, KITCHEN_FLOOR, -31); holder.add(m);
    holder.updateMatrixWorld(true);
    for (const b of Object.values(bones)) this.base.set(b, b.quaternion.clone());

    // glowing eyes (sprites on the eye bones), ear vents for steam, and the salt shaker in the right hand
    for (const eb of [bones.lEye, bones.rEye]) {
      const sp = new THREE.Sprite(this.eyeMat); eb.add(sp);
      const ws = eb.getWorldScale(v1).x; sp.scale.setScalar(2.6 / ws);
      const fwd = eb.worldToLocal(eb.getWorldPosition(v2).add(v3.set(0, 0, 0.9)));
      sp.position.copy(fwd);
      this.eyes.push(sp);
    }
    for (const [o, x] of [[this.earL, -4.6], [this.earR, 4.6]] as const) {
      bones.head.add(o); o.position.copy(bones.head.worldToLocal(bones.head.getWorldPosition(v2).add(v3.set(x, 1.5, 0))));
    }
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.1, 6, 16), new THREE.MeshStandardMaterial({ color: 0xeef3f5, roughness: 0.2 }));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 1.5, 16), new THREE.MeshStandardMaterial({ color: 0x9aa8b1, roughness: 0.3 })); cap.position.y = 3.6;
    this.shaker.add(body, cap); this.shakerTip.position.y = 4.8; this.shaker.add(this.shakerTip);
    const hws = bones.rHand.getWorldScale(v1).x; this.shaker.scale.setScalar(1 / hws);
    // held under the palm, past the fingers (in the T-pose the right hand points along -x, palm down)
    this.shaker.position.copy(bones.rHand.worldToLocal(bones.rHand.getWorldPosition(v2).add(v3.set(-3.5, -4.5, 0.5))));
    this.shaker.rotation.x = Math.PI; bones.rHand.add(this.shaker); this.shaker.visible = false;

    this.bones = bones;
    this.root.add(holder);
  }

  update(dt: number, c: ChefCtx) {
    if (!this.bones) return;   // still loading (or the file failed): no chef
    const B = this.bones!; this.t += dt; const t = this.t;
    for (const [b, q] of this.base) b.quaternion.copy(q);
    B.hip.parent!.updateWorldMatrix(true, true);
    const laugh = c.mood === 'laugh' || c.mood === 'win';

    // body: lean over the cooker (more while watching), breathe, shake when laughing or angry
    this.lean = damp(this.lean, 1.0 + (c.f1 === 'watch' ? 0.12 : 0), 4, dt);
    const shake = laugh ? Math.sin(t * 18) * 0.04 : c.mood === 'angry' || c.mood === 'lose' ? Math.sin(t * 22) * 0.03 : Math.sin(t * 0.7) * 0.015;
    turnWorld(B.spine1, q1.setFromEuler(new THREE.Euler(this.lean * 0.5 + Math.sin(t * 1.6) * 0.01, 0, shake)));
    turnWorld(B.spine2, q1.setFromEuler(new THREE.Euler(this.lean * 0.5, 0, 0)));

    // head: look away (safe), turn back (warn), stare into the cooker (watch), or follow a player
    // (the body already leans ~1 rad, so the head tilts back up to keep his face, and red eyes, toward the players)
    let yaw = 0, pitch = -0.55;
    if (c.f1 === 'safe') { yaw = 1.1 + Math.sin(t * 0.6) * 0.12; pitch = -0.75; }
    else if (c.f1 === 'warn') { yaw = 0.35; pitch = -0.6; }
    else if (c.f1 === 'watch') { yaw = Math.sin(t * 1.2) * 0.15; pitch = -0.45; }
    else if (c.look) { B.head.getWorldPosition(v1); v2.copy(c.look).sub(v1); yaw = Math.atan2(v2.x, v2.z) * 0.6; pitch = -0.5; }
    if (c.mood === 'lose') { yaw = Math.sin(t * 2) * 0.5; pitch = -0.9; }
    this.yaw = damp(this.yaw, yaw, c.f1 === 'watch' ? 9 : 3.5, dt); this.pitch = damp(this.pitch, pitch, 4, dt);
    turnWorld(B.neck, q1.setFromEuler(new THREE.Euler(this.pitch * 0.4, this.yaw * 0.5, 0, 'YXZ')));
    turnWorld(B.head, q1.setFromEuler(new THREE.Euler(this.pitch * 0.6, this.yaw * 0.5, 0, 'YXZ')));
    B.head.getWorldPosition(this.headWorld);

    // jaw: wide open laughing, half open angry
    this.jaw = damp(this.jaw, laugh ? 0.25 + Math.abs(Math.sin(t * 20)) * 0.12 : c.mood === 'angry' ? 0.12 : 0, 12, dt);
    if (this.jaw > 0.001) turnWorld(B.jaw, q1.setFromAxisAngle(v1.set(1, 0, 0), this.jaw));

    // eyes glow red while watching, flicker while turning round
    const glow = c.f1 === 'watch' ? 1 : c.f1 === 'warn' ? 0.5 + Math.sin(t * 30) * 0.5 : c.mood === 'angry' ? 0.35 : 0;
    this.eyeMat.opacity = damp(this.eyeMat.opacity, glow, 14, dt);

    // arms: right hand stirs or salts, both rest on the cooker rim (or the belly while laughing)
    this.shaker.visible = c.salt;
    let rT: THREE.Vector3;
    if (c.spoon !== 'rest') rT = c.spoonTop;
    else if (c.salt && c.saltAt) rT = v3.copy(c.saltAt).add(v1.set(Math.sin(t * 25) * 0.6, 12 + Math.abs(Math.sin(t * 12)) * 1.5, 0)).clone();
    else rT = laugh ? B.spine2.getWorldPosition(new THREE.Vector3()).add(v1.set(-6, -6, 14)) : new THREE.Vector3(-9, 18, -9.5);
    const lT = c.mood === 'lose' ? this.headWorld.clone().add(v1.set(-2, 2, 4)) : laugh ? B.spine2.getWorldPosition(new THREE.Vector3()).add(v1.set(6, -6, 14)) : new THREE.Vector3(9, 18, -9.5);
    const k = Math.min(1, dt * 6);
    this.rHandAt.lerp(rT, k); this.lHandAt.lerp(lT, k);
    aim(B.rArm, B.rFore, this.rHandAt); aim(B.rFore, B.rHand, this.rHandAt);
    aim(B.lArm, B.lFore, this.lHandAt); aim(B.lFore, B.lHand, this.lHandAt);
  }
}
