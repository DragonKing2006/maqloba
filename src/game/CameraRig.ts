import * as THREE from 'three';
import { FLOOR_Y, R, floorOf } from '../shared/map';
import { damp } from '../utils/tween';

// 2D-style side-view follow camera (2.5D): it looks at a cross-section of the cooker from the front
// (the front wall is cut away), tracks the player left/right, scrolls up as they climb, and uses a
// per-stage zoom with camera bounds so only the current floor fills the view. Near the top (floor 3,
// by the lid and the exit) it pulls back and up so the giant chef comes into view.
//
// Screen right = +x, screen up = +y, toward the camera = +z.
// Per-floor framing: look just above the floor, camera tucked under the floor above (never through it).
interface Stage { look: number; cam: number; dist: number }
const STAGES: Stage[] = [
  { look: FLOOR_Y[0] + 1.0, cam: FLOOR_Y[1] - 1.0, dist: 11.5 },
  { look: FLOOR_Y[1] + 1.0, cam: FLOOR_Y[2] - 1.0, dist: 11.5 },
  { look: FLOOR_Y[2] + 1.4, cam: FLOOR_Y[2] + 5.6, dist: 12.5 },
];
const FOV = 46;

export class CameraRig {
  readonly cam: THREE.PerspectiveCamera;
  shakeOn = true;
  chefReveal = 0;            // 0..1: how much the camera has pulled back to show the chef
  private trauma = 0;
  private x = 0; private y = 2; private camY = 5; private dist = 12;
  private cine: { from: THREE.Vector3; at: THREE.Vector3 } | null = null;
  private look = new THREE.Vector3();

  constructor(aspect: number) { this.cam = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 700); }

  shake(a: number) { if (this.shakeOn) this.trauma = Math.min(1, this.trauma + a); }
  cinematic(from: THREE.Vector3 | null, at?: THREE.Vector3) { this.cine = from && at ? { from: from.clone(), at: at.clone() } : null; }

  snap(target: THREE.Vector3) { this.update(1, target, true); }

  // Visible half-height/half-width of the view plane at z = 0.
  halfH(dist = this.dist) { return Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * dist; }

  update(dt: number, target: THREE.Vector3, instant = false, climbing = false) {
    if (this.cine) {
      const k = instant ? 1 : 1 - Math.exp(-dt * 2);
      this.cam.position.lerp(this.cine.from, k);
      this.look.lerp(this.cine.at, instant ? 1 : 1 - Math.exp(-dt * 3));
      this.cam.lookAt(this.look);
      return;
    }
    const f = floorOf(target.y);
    const st = STAGES[f];
    // Chef reveal: on floor 3, the closer to the exit (by the lid), the further we pull back and up.
    const nearTop = f === 2 && !climbing ? Math.min(1, 0.3 + Math.max(0, target.x - 2) / 8) : 0;
    this.chefReveal = damp(this.chefReveal, nearTop, 2, dt);
    const dist = st.dist + this.chefReveal * 13;
    // Vertical scrolling: stage framing, or follow the player up/down a ladder.
    const lookY = climbing ? target.y + 1.2 : st.look + this.chefReveal * 6;
    const camY = climbing ? target.y + 4.5 : st.cam + this.chefReveal * 9;
    // Horizontal tracking, bounded so the view never runs past the cooker walls.
    const halfW = this.halfH(dist) * this.cam.aspect;
    const maxX = Math.max(0, R + 1 - halfW);
    const wantX = THREE.MathUtils.clamp(target.x, -maxX, maxX);
    const k = instant ? 1 : 1 - Math.exp(-dt * 5);
    const kv = instant ? 1 : 1 - Math.exp(-dt * (climbing ? 8 : 3.5));
    this.x += (wantX - this.x) * k;
    this.y += (lookY - this.y) * kv;
    this.camY += (camY - this.camY) * kv;
    this.dist += (dist - this.dist) * (instant ? 1 : 1 - Math.exp(-dt * 3));
    const z = THREE.MathUtils.clamp(target.z, -6, 6) * 0.3;
    this.cam.position.set(this.x, this.camY, this.dist + z);
    this.look.set(this.x, this.y, z - 1.5);
    this.cam.lookAt(this.look);
    if (this.trauma > 0) {
      const s = this.trauma * this.trauma * 0.35;
      this.cam.position.x += (Math.random() - 0.5) * s; this.cam.position.y += (Math.random() - 0.5) * s;
      this.cam.rotation.z += (Math.random() - 0.5) * s * 0.06;
      this.trauma = Math.max(0, this.trauma - dt * 1.8);
    }
  }

  // Screen-space (0..1 from top) of a world height on the view plane — used to darken other floors.
  screenY(y: number, z = 0) {
    const v = new THREE.Vector3(this.x, y, z).project(this.cam);
    return (1 - v.y) / 2;
  }
}
