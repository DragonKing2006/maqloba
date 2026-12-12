import * as THREE from 'three';
import { FLOOR_Y, HOLES, LADDERS, LEDGE, EXIT, OBSTACLES, R, RIM_Y } from '../shared/map';
import { model } from '../core/Assets';
import { apronTexture, flagTexture, glowTexture, grateTexture, signTexture, tileTexture } from './textures';

// The oversized Jordanian kitchen, the stove, and the giant pressure cooker with its three steamer floors.
// Every collidable shape here comes from shared/map.ts.

export const KITCHEN_FLOOR = -16;

// Real-world CC0 PBR textures (Poly Haven / ambientCG, 1k JPG): albedo + OpenGL normal + roughness.
const PBR = './assets/textures/pbr/';
const texLoader = new THREE.TextureLoader();
function pbrTex(file: string, rx: number, ry: number, srgb = false) {
  const t = texLoader.load(PBR + file);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function pbr(id: string, rx: number, ry: number, o: { color?: string; metal?: number; tint?: number; normal?: number; rough?: number } = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: pbrTex(`${id}_${o.color ?? 'diff'}_1k.jpg`, rx, ry, true),
    normalMap: pbrTex(`${id}_nor_gl_1k.jpg`, rx, ry),
    roughnessMap: pbrTex(`${id}_rough_1k.jpg`, rx, ry),
    metalness: o.metal ?? 0, roughness: o.rough ?? 1, color: o.tint ?? 0xffffff,
  });
  m.normalScale.setScalar(o.normal ?? 1);
  return m;
}
const STOVE_TOP = -3.4;

export class Kitchen {
  readonly root = new THREE.Group();
  private oil!: THREE.ShaderMaterial;
  private flames: THREE.Mesh[] = [];
  private floorLights: THREE.PointLight[] = [];
  private exitGlow!: THREE.Sprite;
  private exitRing!: THREE.Mesh;
  private flag!: THREE.Mesh;
  readonly exitLight: THREE.PointLight;
  private t = 0;
  private front: THREE.Object3D[] = [];
  readonly cooker = new THREE.Group();          // the whole pressure cooker (flips over at the end)
  readonly reveal = new THREE.Group();          // the maqlouba under it: tray + rice dome
  private needles: THREE.Object3D[] = [];

  constructor(private quality: 'high' | 'low') {
    this.root.name = 'kitchen';
    this.buildRoom();
    this.buildStove();
    this.buildCooker();
    this.buildGauges();
    this.buildReveal();
    this.root.add(this.cooker, this.reveal);
    this.exitLight = new THREE.PointLight(0xffc857, 25, 14, 1.6);
    this.exitLight.position.set(EXIT.x - 1, EXIT.y, EXIT.z);
    this.cooker.add(this.exitLight);
    void this.buildProps();
    void this.buildMajlis();
    void this.buildRice();
    void this.buildSalt();
  }

  // ------------------------------------------------------------ room
  private buildRoom() {
    const W = 170, D = 130, H = 80;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), pbr('floor_tiles_06', 16, 12, { normal: 0.8 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = KITCHEN_FLOOR; floor.receiveShadow = true;
    this.root.add(floor);

    const plaster = pbr('plastered_wall', 8, 4, { tint: 0xf3e2c4, normal: 0.6 });
    const tiles = pbr('square_tiled_wall', 18, 2.5, { normal: 0.7, tint: 0xe9f1ef });
    const strip = new THREE.MeshStandardMaterial({ map: tileTexture(1), roughness: 0.45 });
    // The back wall has a wide serving hatch above the counters looking into the family majlis.
    const HATCH = { x0: -46, x1: 46, y0: 19.4, y1: 56 };
    const rect = (g: THREE.Group, m: THREE.Material, w: number, vH: number, x0: number, x1: number, y0: number, y1: number, z: number) => {
      const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
      const pos = geo.attributes.position as THREE.BufferAttribute, uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) + (x0 + x1) / 2, y = pos.getY(i) + (y0 + y1) / 2; uv.setXY(i, (x + w / 2) / w, (y - (vH < 0 ? 0 : 0)) / Math.abs(vH)); }
      const m2 = new THREE.Mesh(geo, m); m2.position.set((x0 + x1) / 2, (y0 + y1) / 2, z); g.add(m2); return m2;
    };
    const backWall = (w: number) => {
      const g = new THREE.Group(); g.position.set(0, KITCHEN_FLOOR, -D / 2);
      const L = -w / 2, Rr = w / 2, h = HATCH;
      for (const [x0, x1, y0, y1] of [[L, Rr, h.y1, H], [L, h.x0, 0, h.y1], [h.x1, Rr, 0, h.y1], [h.x0, h.x1, 0, h.y0]]) rect(g, plaster, w, H, x0, x1, y0, y1, 0);
      for (const [x0, x1, y0, y1] of [[L, h.x0, 0, 26], [h.x1, Rr, 0, 26], [h.x0, h.x1, 0, h.y0]]) rect(g, tiles, w, 26, x0, x1, y0, y1, 0.05);
      const t = (strip.map as THREE.Texture).clone(); t.needsUpdate = true; t.wrapS = THREE.RepeatWrapping; t.repeat.set(w / 5, 1);
      const bandM = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 }), trimM = new THREE.MeshStandardMaterial({ color: 0x2f6f73 });
      for (const [x0, x1] of [[L, h.x0], [h.x1, Rr]]) {
        rect(g, bandM, w, 5, x0, x1, 20.9, 25.9, 0.08);
        const tr = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 1.2, 0.6), trimM); tr.position.set((x0 + x1) / 2, 26.4, 0.2); g.add(tr);
      }
      // carved wooden frame + sill around the hatch
      const wood = new THREE.MeshStandardMaterial({ color: 0x6b3f22, roughness: 0.6 });
      for (const [x, y, bw, bh, bd] of [[0, h.y1 + 1.2, h.x1 - h.x0 + 5, 2.4, 2], [h.x0 - 1.2, (h.y0 + h.y1) / 2, 2.4, h.y1 - h.y0 + 4, 2], [h.x1 + 1.2, (h.y0 + h.y1) / 2, 2.4, h.y1 - h.y0 + 4, 2], [0, h.y0 - 0.4, h.x1 - h.x0 + 6, 1.2, 5]] as const) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wood); b.position.set(x, y, 0.6); b.castShadow = this.quality === 'high'; g.add(b);
      }
      this.root.add(g); return g;
    };
    const wall = (w: number, x: number, z: number, ry: number) => {
      const g = new THREE.Group(); g.position.set(x, KITCHEN_FLOOR, z); g.rotation.y = ry;
      const up = new THREE.Mesh(new THREE.PlaneGeometry(w, H), plaster); up.position.y = H / 2; g.add(up);
      const low = new THREE.Mesh(new THREE.PlaneGeometry(w, 26), tiles); low.position.set(0, 13, 0.05); g.add(low);
      // a band of traditional Levantine cement tiles above the plain ones
      const t = (strip.map as THREE.Texture).clone(); t.needsUpdate = true; t.wrapS = THREE.RepeatWrapping; t.repeat.set(w / 5, 1);
      const band = new THREE.Mesh(new THREE.PlaneGeometry(w, 5), new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 })); band.position.set(0, 23.4, 0.08); g.add(band);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, 0.6), new THREE.MeshStandardMaterial({ color: 0x2f6f73 })); trim.position.set(0, 26.4, 0.2); g.add(trim);
      this.root.add(g); return g;
    };
    const back = backWall(W); wall(D, -W / 2, 0, Math.PI / 2); wall(D, W / 2, 0, -Math.PI / 2);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), pbr('plastered_wall', 10, 8, { tint: 0x5a4738 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = KITCHEN_FLOOR + H; this.root.add(ceil);

    // Jordanian flag and original Arabic signs.
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(30, 15, 24, 8), new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.9 }));
    this.flag.position.set(-66, 50, 0.6); back.add(this.flag);
    const sign = (ar: string, en: string, x: number, y: number, s: number, bg?: string, fg?: string) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(16 * s, 8 * s), new THREE.MeshStandardMaterial({ map: signTexture(ar, en, bg, fg), roughness: 0.7 }));
      m.position.set(x, y, 0.5); back.add(m); return m;
    };
    sign('مطبخ أبو البطاطا', "ABU AL-BATATA'S KITCHEN", 0, 62, 2.2);
    sign('مقلوبة اليوم', "TODAY: MAQLOUBA", 66, 32, 1.2, '#8e1b24', '#f1e9da');
    const nb = sign('ممنوع الهروب', 'NO ESCAPING', W / 2 - 25, 40, 1.2, '#f1e9da', '#8e1b24');
    nb.parent!.remove(nb); nb.position.set(-W / 2 + 0.5, 40, -20); nb.rotation.y = Math.PI / 2; this.root.add(nb);

    // Bunting in flag colours across the back wall.
    const bunt = new THREE.InstancedMesh(new THREE.ConeGeometry(1.4, 3, 3), new THREE.MeshStandardMaterial({ roughness: 0.9 }), 28);
    const cols = [0x000000, 0xffffff, 0x007a3d, 0xce1126].map((c) => new THREE.Color(c));
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 28; i++) {
      const x = -70 + i * 5.2, y = 72 - Math.sin((i / 27) * Math.PI) * 6;
      m4.compose(new THREE.Vector3(x, KITCHEN_FLOOR + y, -D / 2 + 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0)), new THREE.Vector3(1, 1, 0.3));
      bunt.setMatrixAt(i, m4); bunt.setColorAt(i, cols[i % 4]);
    }
    this.root.add(bunt);
  }

  // The family majlis seen through the hatch (Team Potato's own Blender model, majlis_room.blend).
  private f1Props: THREE.Object3D[] = [];

  // Team Potato's heaps: golden rice on floor 1 (rice.blend), salt on floor 2 (salt.blend). Each heap is
  // rebuilt from the team's single grain/crystal scattered over their mound core, so a whole floor's
  // grains are one instanced draw call instead of ~300k triangles per mound. Loose pinches lie about too.
  private async buildRice() {
    if (!(await this.buildHeap('rice', 'RiceGrain', 'RiceMoundCore', 0, OBSTACLES[0].map((o) => ({ ...o, r: o.r * 1.1 })),
      { MR: 0.75, GS: 2.4, per: 700, tilt: 0.6, flatLoose: true }))) return;
    this.f1Props.forEach((p) => this.cooker.remove(p));
  }
  private async buildSalt() {   // spilled round the base of each spice jar (inside the jar, so it never blocks the lane)
    await this.buildHeap('salt', 'SaltCrystal', 'SaltMoundCore', 1, OBSTACLES[1].map((o) => ({ ...o, r: o.r * 1.7 })),
      { MR: 0.7, GS: 3.2, per: 1100, tilt: 3, flatLoose: false, squash: 0.6 });
  }

  private async buildHeap(file: string, grainName: string, coreName: string, floor: number, spots: { x: number; z: number; r: number }[],
    o: { MR: number; GS: number; per: number; tilt: number; flatLoose: boolean; squash?: number }) {
    const m = await model(`./assets/models/props/${file}.glb`); if (!m) return false;
    const grain = m.getObjectByName(grainName) as THREE.Mesh, core = m.getObjectByName(coreName) as THREE.Mesh;
    if (!grain || !core) return false;
    const geo = grain.geometry.clone(); geo.center();
    const gm = grain.material as THREE.MeshStandardMaterial, cm = core.material as THREE.MeshStandardMaterial;
    const grainMat = new THREE.MeshStandardMaterial({ color: gm.color, roughness: Math.max(0.35, gm.roughness), flatShading: file === 'salt' });
    const coreMat = new THREE.MeshStandardMaterial({ color: cm.color, roughness: 0.6 });
    // Grains sit on the core's own surface: random points on its triangles, area-weighted, facing out.
    const pos = core.geometry.attributes.position, idx = core.geometry.index!;
    const tri = (t: number, i: number) => new THREE.Vector3().fromBufferAttribute(pos, idx.getX(t * 3 + i));
    const nT = idx.count / 3, area = new Float32Array(nT);
    let maxA = 0;
    for (let t = 0; t < nT; t++) { area[t] = new THREE.Triangle(tri(t, 0), tri(t, 1), tri(t, 2)).getArea(); maxA = Math.max(maxA, area[t]); }
    const CLUSTERS = 30, PER_CLUSTER = 8, sq = o.squash ?? 1;
    const inst = new THREE.InstancedMesh(geo, grainMat, spots.length * o.per + CLUSTERS * PER_CLUSTER);
    inst.receiveShadow = true;
    let n = 0;
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), x = new THREE.Vector3(), z = new THREE.Vector3(), sc = new THREE.Vector3();
    const put = (p: THREE.Vector3, up: THREE.Vector3, size: number) => {   // long axis along a random tangent, lying on `up`
      const a = Math.random() * Math.PI * 2;
      x.set(Math.cos(a), 0, Math.sin(a)).addScaledVector(up, -x.dot(up)).normalize();
      z.crossVectors(x, up);
      q.setFromRotationMatrix(M.makeBasis(x, up, z));
      inst.setMatrixAt(n++, M.compose(p.addScaledVector(up, 0.008 * size), q, sc.setScalar(size)));
    };
    const y0 = FLOOR_Y[floor], flat = new THREE.Vector3(0, 1, 0);
    for (const s of spots) {
      const k = s.r / o.MR;
      const c = new THREE.Mesh(core.geometry, coreMat);
      c.position.set(s.x, y0, s.z); c.scale.set(k, k * sq, k); c.castShadow = c.receiveShadow = true; this.cooker.add(c);
      for (let i = 0; i < o.per; i++) {
        let t = 0;
        do t = Math.floor(Math.random() * nT); while (Math.random() * maxA > area[t]);
        const A = tri(t, 0), B = tri(t, 1), C = tri(t, 2);
        let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const p = A.clone().addScaledVector(B.clone().sub(A), u).addScaledVector(C.clone().sub(A), v);
        p.set(p.x * k, p.y * k * sq, p.z * k);
        const up = new THREE.Triangle(A, B, C).getNormal(new THREE.Vector3());
        if (up.y < 0) up.negate();
        up.y /= sq; up.x += (Math.random() - 0.5) * o.tilt; up.z += (Math.random() - 0.5) * o.tilt; up.normalize();
        put(p.add(new THREE.Vector3(s.x, y0, s.z)), up, o.GS * k * (0.8 + Math.random() * 0.35));
      }
    }
    for (let c = 0; c < CLUSTERS; c++) {   // little pinches across the floor
      const a = Math.random() * Math.PI * 2, r = 1.5 + Math.random() * (R - 2.5);
      if (HOLES[floor].some((h) => Math.hypot(Math.cos(a) * r - h.x, Math.sin(a) * r - h.z) < h.r + 0.8)) { n += PER_CLUSTER; continue; }
      for (let i = 0; i < PER_CLUSTER; i++) {
        const b = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 0.5;
        const up = o.flatLoose ? flat : new THREE.Vector3(Math.random() - 0.5, 1, Math.random() - 0.5).normalize();
        put(new THREE.Vector3(Math.cos(a) * r + Math.cos(b) * d, y0, Math.sin(a) * r + Math.sin(b) * d), up, o.GS * (0.9 + Math.random() * 0.3));
      }
    }
    this.cooker.add(inst);
    return true;
  }

  private async buildMajlis() {
    const m = await model('./assets/models/kitchen/majlis_room.glb'); if (!m) return;
    const S = 14;                                   // its walls (4.2 m) fill the hatch
    m.scale.setScalar(S);
    const b = new THREE.Box3().setFromObject(m);
    m.position.set(-(b.min.x + b.max.x) / 2, KITCHEN_FLOOR - b.min.y, -65 - b.max.z - 0.5);   // open front faces the kitchen
    m.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.receiveShadow = false; o.castShadow = false; } });
    this.root.add(m);
    // Team Potato's maqluba waits on the majlis side table (SideTable in build_majlis.py: x -2.3, y 1.3, top 0.62 m;
    // Blender's y becomes -z). The dish is modelled at 1 unit = 10 cm and the room at 1 unit = 1 m.
    void model('./assets/models/props/maqluba.glb').then((d) => {
      if (!d) return;
      d.scale.setScalar(0.1 * S);
      d.position.copy(m.position).add(new THREE.Vector3(-2.3, 0.62, -1.3).multiplyScalar(S));
      d.rotation.y = 0.4;
      this.root.add(d);
    });
    // warm lamp light inside the room (its own Blender lights are not exported)
    const lamp = new THREE.PointLight(0xffb070, 90, 260, 1.0); lamp.position.set(0, KITCHEN_FLOOR + 48, -65 - (b.max.z - b.min.z) * 0.45); this.root.add(lamp);
    const sun = new THREE.PointLight(0xffc890, 50, 160, 1.0); sun.position.set(55, KITCHEN_FLOOR + 30, -120); this.root.add(sun);
  }

  // ------------------------------------------------------------ stove
  private buildStove() {
    const enamel = new THREE.MeshStandardMaterial({ color: 0x27343e, roughness: 0.35, metalness: 0.3 });
    const h = STOVE_TOP - KITCHEN_FLOOR;
    const body = new THREE.Mesh(new THREE.BoxGeometry(40, h, 34), enamel);
    body.position.set(0, KITCHEN_FLOOR + h / 2, 0); body.receiveShadow = true; this.root.add(body);
    const chrome = new THREE.MeshStandardMaterial({ color: 0xc9d3da, metalness: 0.9, roughness: 0.25 });
    const trim = new THREE.Mesh(new THREE.BoxGeometry(41, 0.8, 35), chrome); trim.position.set(0, STOVE_TOP - 0.4, 0); this.root.add(trim);
    // Oven door + knobs on the front (+z faces the menu camera).
    const door = new THREE.Mesh(new THREE.BoxGeometry(28, 7, 0.6), new THREE.MeshStandardMaterial({ color: 0x1b2329, roughness: 0.2, metalness: 0.5 }));
    door.position.set(0, KITCHEN_FLOOR + 6, 17.2); this.root.add(door);
    for (let i = 0; i < 5; i++) {
      const k = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16), chrome); k.rotation.x = Math.PI / 2;
      k.position.set(-12 + i * 6, STOVE_TOP - 2.5, 17.4); this.root.add(k);
    }
    // Burner flames under the cooker: blue cones that grow with the heat.
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x4aa3ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2, 6), flameMat);
      f.position.set(Math.cos(a) * 9, STOVE_TOP + 0.5, Math.sin(a) * 9);
      this.root.add(f); this.flames.push(f);
    }
  }

  // ------------------------------------------------------------ the pressure cooker
  private buildCooker() {
    const steel = pbr('steel_Metal012', 10, 2, { color: 'color', metal: 0.95, tint: 0xdde4ea });
    const inner = pbr('steel_Metal012', 14, 3, { color: 'color', metal: 0.8, tint: 0x6f7a83, normal: 0.6 }); inner.side = THREE.BackSide; inner.envMapIntensity = 0.45;   // a backdrop: darker than the characters
    const bottom = -3, H = RIM_Y - bottom;
    // Walls in two halves: the front half (+z, facing the side-view camera) is cut away during play.
    for (const [start, front] of [[-Math.PI / 2, true], [Math.PI / 2, false]] as const) {
      const outer = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.4, R + 0.3, H, 40, 1, true, start, Math.PI), steel);
      outer.position.y = bottom + H / 2; outer.castShadow = true; this.cooker.add(outer);
      const innerWall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 40, 1, true, start, Math.PI), inner);
      innerWall.position.y = bottom + H / 2; innerWall.receiveShadow = true; this.cooker.add(innerWall);
      if (front) this.front.push(outer, innerWall);
    }
    const band = new THREE.MeshStandardMaterial({ color: 0x5d6b75, metalness: 0.9, roughness: 0.35 });
    for (const y of [3.2, 9.2, 15.2]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.02, R - 0.02, 0.35, 72, 1, true, Math.PI / 2, Math.PI), band); b.material.side = THREE.BackSide; b.position.y = y; this.cooker.add(b); }
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.2, 0.42, 12, 96), steel);
    rim.rotation.x = Math.PI / 2; rim.position.y = RIM_Y; this.cooker.add(rim);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.3, R - 0.5, 0.6, 72), steel); base.position.y = bottom - 0.3; this.cooker.add(base);

    // Two black bakelite handles on the outside (classic pressure cooker look).
    const bake = new THREE.MeshStandardMaterial({ color: 0x15191c, roughness: 0.45 });
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(9, 1.6, 2.4), bake); arm.position.set(s * (R + 4.6), RIM_Y - 2, 0); this.cooker.add(arm);
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.2, 16), steel); bolt.rotation.z = Math.PI / 2; bolt.position.set(s * (R + 0.6), RIM_Y - 2, 0); this.cooker.add(bolt);
    }

    // Boiling oil under floor 1, visible through the perforations.
    this.oil = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, heat: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float t; uniform float heat; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){ vec2 p = vUv*14.0; float b = n(p + vec2(t*0.6, t*0.4)) * 0.6 + n(p*2.3 - t*0.9) * 0.4;
          float bubbles = smoothstep(0.72 - heat*0.12, 0.8, n(p*3.0 + vec2(0.0, t*1.6)));
          vec3 cold = vec3(0.85, 0.55, 0.12), hot = vec3(1.0, 0.32, 0.05);
          vec3 c = mix(cold, hot, heat) * (0.55 + b*0.6) + bubbles * vec3(1.0,0.85,0.5) * 0.7;
          gl_FragColor = vec4(c, 1.0); }`,
    });
    const oil = new THREE.Mesh(new THREE.CircleGeometry(R, 64), this.oil);
    oil.rotation.x = -Math.PI / 2; oil.position.y = -1.6; this.cooker.add(oil);

    // Three steamer-plate floors with ladder holes, rails and supports.
    const { alpha } = grateTexture();
    alpha.repeat.set(1 / 5.5, 1 / 5.5);
    const grate = pbr('steel_Metal012', 1 / 6, 1 / 6, { color: 'color', metal: 0.85, tint: 0xc8d0d6, normal: 0.5 });
    Object.assign(grate, { alphaMap: alpha, alphaTest: 0.5, side: THREE.DoubleSide, alphaToCoverage: this.quality === 'high' });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xb9c4cc, metalness: 0.9, roughness: 0.25 });
    const tint = [0x9fc4ff, 0xffd27a, 0xff8a4a];
    FLOOR_Y.forEach((y, f) => {
      const shape = new THREE.Shape(); shape.absarc(0, 0, R, 0, Math.PI * 2, false);
      for (const h of HOLES[f]) { const p = new THREE.Path(); p.absarc(h.x, -h.z, h.r, 0, Math.PI * 2, true); shape.holes.push(p); }
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false, curveSegments: 64 });
      geo.rotateX(-Math.PI / 2); geo.translate(0, -0.18, 0);
      const mesh = new THREE.Mesh(geo, grate); mesh.position.y = y; mesh.receiveShadow = true; mesh.castShadow = this.quality === 'high';
      this.cooker.add(mesh);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R - 0.15, 0.25, 8, 96), railMat); ring.rotation.x = Math.PI / 2; ring.position.y = y - 0.2; this.cooker.add(ring);
      for (const h of HOLES[f]) this.addRail(h.x, y, h.z, h.r, railMat);
      // Floor atmosphere light: cool blue, golden amber, hot orange.
      const L = new THREE.PointLight(tint[f], 16, 24, 1.5); L.position.set(0, y + 4.2, 0); this.cooker.add(L); this.floorLights.push(L);
      // Floor number painted on the wall.
      const lbl = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), new THREE.MeshBasicMaterial({ map: signTexture(['١', '٢', '٣'][f], `FLOOR ${f + 1}`, '#27343e', '#' + tint[f].toString(16)), transparent: true }));
      const a = f === 1 ? -Math.PI / 2 : Math.PI / 2;
      lbl.position.set(Math.cos(a) * (R - 0.05), y + 3, Math.sin(a) * (R - 0.05)); lbl.lookAt(0, y + 3, 0); this.cooker.add(lbl);
    });

    // Ladders against the wall.
    const ladderMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.7, roughness: 0.35 });
    for (const l of LADDERS) {
      const y0 = FLOOR_Y[l.from], y1 = FLOOR_Y[l.to] + 1.2, h = y1 - y0;
      const g = new THREE.Group(); g.position.set(Math.cos(l.ang) * (R - 0.35), y0, Math.sin(l.ang) * (R - 0.35)); g.rotation.y = -l.ang + Math.PI / 2;
      for (const s of [-0.5, 0.5]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, 0.12), ladderMat); rail.position.set(s, h / 2, 0); g.add(rail); }
      const rung = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 8), ladderMat, Math.floor(h / 0.45));
      for (let i = 0; i < rung.count; i++) rung.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(0, 0.3 + i * 0.45, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), new THREE.Vector3(1, 1, 1)));
      g.add(rung);
      // Glowing arrow sign so the next ladder is easy to find.
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffc857, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.scale.set(3, 3, 1); sp.position.set(0, 2.2, -0.2); g.add(sp);
      this.cooker.add(g);
    }

    // Props on floor 1 & 2 (giant rice grains, pine nuts, spice jars) — visuals for OBSTACLES.
    const rice = new THREE.MeshStandardMaterial({ color: 0xd8c9a4, roughness: 0.75 });
    const nut = new THREE.MeshStandardMaterial({ color: 0xc9a06a, roughness: 0.7 });
    const jar = new THREE.MeshStandardMaterial({ color: 0xb5542f, roughness: 0.4 });
    const lid = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.6, roughness: 0.3 });
    OBSTACLES[0].forEach((o, i) => {   // stand-ins until the team's rice (buildRice) has loaded
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(o.r * 0.75, o.r * 1.4, 6, 14), i % 2 ? nut : rice);
      m.position.set(o.x, o.r * 0.7, o.z); m.rotation.set(Math.PI / 2, 0, i * 1.3); m.castShadow = true; this.cooker.add(m);
      this.f1Props.push(m);
    });
    OBSTACLES[1].forEach((o) => {
      const g = new THREE.Group(); g.position.set(o.x, FLOOR_Y[1], o.z);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(o.r, o.r, 2.6, 20), jar); b.position.y = 1.3; b.castShadow = true; g.add(b);
      const c = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 1.05, o.r * 1.05, 0.5, 20), lid); c.position.y = 2.85; g.add(c);
      this.cooker.add(g);
    });

    // Exit ledge + golden ring on floor 3.
    const ledge = new THREE.Mesh(new THREE.CylinderGeometry(LEDGE.r, LEDGE.r, LEDGE.top - FLOOR_Y[2], 32), new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.6 }));
    ledge.position.set(LEDGE.x, (LEDGE.top + FLOOR_Y[2]) / 2, LEDGE.z); ledge.castShadow = true; this.cooker.add(ledge);
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc857, emissive: 0xffa500, emissiveIntensity: 1.4, metalness: 0.8, roughness: 0.2 });
    this.exitRing = new THREE.Mesh(new THREE.TorusGeometry(EXIT.r + 0.1, 0.16, 16, 64), gold);
    this.exitRing.position.set(EXIT.x, EXIT.y, EXIT.z); this.exitRing.rotation.y = Math.PI / 2; this.cooker.add(this.exitRing);
    this.exitGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffc857, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.exitGlow.scale.set(5, 5, 1); this.exitGlow.position.copy(this.exitRing.position); this.cooker.add(this.exitGlow);
    // Light beam from the ring up past the rim: the way out.
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 10, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(EXIT.x, EXIT.y + 5, EXIT.z); this.cooker.add(beam);
  }

  private addRail(x: number, y: number, z: number, r: number, mat: THREE.Material) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 8, 48), mat);
    ring.rotation.x = Math.PI / 2; ring.position.set(x, y + 1.0, z); this.cooker.add(ring);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 6), mat);
      post.position.set(x + Math.cos(a) * r, y + 0.5, z + Math.sin(a) * r); this.cooker.add(post);
    }
  }

  // ------------------------------------------------------------ pressure gauges (heat landmark)
  private buildGauges() {
    const face = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
      g.fillStyle = '#f4ecdc'; g.beginPath(); g.arc(128, 128, 124, 0, Math.PI * 2); g.fill();
      const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
      g.lineWidth = 22;
      [['#4caf6a', 0, 0.45], ['#ffc857', 0.45, 0.7], ['#e63946', 0.7, 1]].forEach(([col, f0, f1]) => { g.strokeStyle = col as string; g.beginPath(); g.arc(128, 128, 96, a0 + (a1 - a0) * (f0 as number), a0 + (a1 - a0) * (f1 as number)); g.stroke(); });
      g.fillStyle = '#1b140f'; g.font = `900 22px ${'Cairo'}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      ['٠', '٢٥', '٥٠', '٧٥', '١٠٠'].forEach((n, i) => { const a = a0 + (a1 - a0) * (i / 4); g.fillText(n, 128 + Math.cos(a) * 66, 128 + Math.sin(a) * 66); });
      g.font = `900 26px ${'Cairo'}`; g.fillText('ضغط', 128, 182);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9953a, metalness: 0.95, roughness: 0.25 });
    const faceMat = new THREE.MeshStandardMaterial({ map: face, roughness: 0.35 });
    const needleMat = new THREE.MeshStandardMaterial({ color: 0x1b140f, roughness: 0.4 });
    FLOOR_Y.forEach((y) => {
      const x = 5.5, z = -Math.sqrt(R * R - x * x) + 0.25;
      const g = new THREE.Group(); g.position.set(x, y + 3.6, z); g.lookAt(0, y + 3.6, 0);   // face into the cooker
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.25, 40), faceMat); disc.position.z = 0.12;
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.14, 12, 40), brass); bezel.position.z = 0.12;
      const back = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.32, 0.22, 40), brass); back.rotation.x = Math.PI / 2;
      const pivot = new THREE.Group(); pivot.position.z = 0.16;
      const needle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.0, 0.04), needleMat); needle.position.y = 0.42; pivot.add(needle);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 16), brass); cap.rotation.x = Math.PI / 2; pivot.add(cap);
      g.add(back, disc, bezel, pivot); this.cooker.add(g); this.needles.push(pivot);
    });
  }

  // ------------------------------------------------------------ the maqlouba reveal (defeat finale)
  private buildReveal() {
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(R + 3.5, R + 2.5, 0.6, 64), new THREE.MeshStandardMaterial({ color: 0xc9953a, metalness: 0.95, roughness: 0.22 }));
    tray.position.y = STOVE_TOP + 0.3;
    const rice = new THREE.Mesh(new THREE.SphereGeometry(R - 0.3, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe7b85a, roughness: 0.9 }));
    rice.scale.y = 0.85; rice.position.y = STOVE_TOP + 0.6;
    // layered look: fried eggplant + cauliflower slices pressed into the dome
    const slices = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.4, 1.4, 0.35, 16), new THREE.MeshStandardMaterial({ roughness: 0.7 }), 22);
    const m4 = new THREE.Matrix4(), cols = [0x4a2340, 0xc9a26a, 0x8a5a2b];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 * 2.3, el = 0.25 + (i % 5) * 0.22, rr = (R - 0.3);
      const p = new THREE.Vector3(Math.cos(a) * Math.cos(el) * rr, Math.sin(el) * rr * 0.85, Math.sin(a) * Math.cos(el) * rr);
      m4.lookAt(new THREE.Vector3(), p, new THREE.Vector3(0, 1, 0)); m4.setPosition(p.x, p.y + STOVE_TOP + 0.6, p.z);
      m4.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      slices.setMatrixAt(i, m4); slices.setColorAt(i, new THREE.Color(cols[i % 3]));
    }
    const pine = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.18, 0.4, 3, 6), new THREE.MeshStandardMaterial({ color: 0xf3dfb4, roughness: 0.6 }), 40);
    for (let i = 0; i < 40; i++) { const a = i * 2.4, r = Math.sqrt(i / 40) * 7; m4.makeRotationY(a); m4.setPosition(Math.cos(a) * r, STOVE_TOP + 0.6 + (R - 0.3) * 0.85 * Math.cos((r / R) * 1.2) + 0.1, Math.sin(a) * r); pine.setMatrixAt(i, m4); }
    this.reveal.add(tray, rice, slices, pine);
    this.reveal.visible = false;
    this.riceTop = STOVE_TOP + 0.6 + (R - 0.3) * 0.85;
    void this.useTeamDish([tray, rice, slices, pine]);
  }

  // Team Potato's maqluba (maqluba_game.glb) replaces the stand-in dish once loaded. Its rice dome is
  // 2.0 across, so it is scaled up to fill the pot it was cooked in; the plate's underside sits on the stove.
  private async useTeamDish(standIns: THREE.Object3D[]) {
    const m = await model('./assets/models/props/maqluba.glb'); if (!m) return;
    const k = (2 * (R - 0.3)) / 2.0;
    m.scale.setScalar(k); m.position.y = STOVE_TOP;
    m.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
    this.riceTop = new THREE.Box3().setFromObject(m).max.y;   // measured before parenting: in the reveal's own space
    standIns.forEach((o) => this.reveal.remove(o));
    this.reveal.add(m); this.dish = m;
  }
  riceTop = 0;
  private dish: THREE.Object3D | null = null;   // the team's maqluba, once loaded (vegetables are rested on it)
  // Where something `r` wide can rest on the dish at (x, z), in the reveal's own space: the highest point
  // under its footprint (rays dropped from above), so it sits on the toppings rather than sinking between them.
  dishY(x: number, z: number, r = 1.4) {
    if (!this.dish) return this.riceTop - 0.4;
    this.reveal.updateWorldMatrix(true, true);
    let top = -Infinity;
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      const from = this.reveal.localToWorld(new THREE.Vector3(x + dx, this.riceTop + 10, z + dz));
      const hit = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0)).intersectObject(this.dish, true)[0];
      if (hit) top = Math.max(top, this.reveal.worldToLocal(hit.point).y);
    }
    return top > -Infinity ? top - 0.15 : this.riceTop - 0.4;
  }

  // t in seconds since the defeat: 0–1.8 flip the pot over onto the tray, 2.2–3.4 lift it off (the reveal).
  flip(t: number) {
    const e = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));
    const k = e(t / 1.8);
    const landY = STOVE_TOP + 0.9 + RIM_Y + 3;   // upside down: the rim rests on the tray
    this.cooker.rotation.z = Math.PI * k;
    this.cooker.position.y = landY * k + Math.sin(Math.PI * k) * 24;
    this.cooker.position.x = Math.sin(Math.PI * k) * 6;
    this.reveal.visible = t > 1.6;
    if (t > 2.2) { const u = e((t - 2.2) / 1.2); this.cooker.position.y = landY + u * 46; this.cooker.position.x = u * 30; this.cooker.rotation.z = Math.PI + u * 0.5; }
  }
  resetFlip() { this.cooker.rotation.set(0, 0, 0); this.cooker.position.set(0, 0, 0); this.reveal.visible = false; }

  // ------------------------------------------------------------ props (KayKit Restaurant Bits, CC0)
  private async buildProps() {
    // Stylized kitchen (matching the cartoon characters): KayKit Restaurant Bits furniture + MilkAndBanana
    // cookware (both CC0). Everything sits on the counters, shelves and floor, away from the playfield.
    const KIT = './assets/models/kitchen/', PROP = './assets/models/props/';
    const shadow = (m: THREE.Object3D) => m.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = this.quality === 'high'; o.receiveShadow = true; } });
    // KayKit units are ~metres; the kitchen is ×18. sx/sy/sz lets counters run long and shallow.
    const kit = async (f: string, x: number, y: number, z: number, ry = 0, sc: number | [number, number, number] = 18) => {
      const m = await model(KIT + f + '.gltf'); if (!m) return;
      if (Array.isArray(sc)) m.scale.set(...sc); else m.scale.setScalar(sc);
      m.position.set(x, y, z); m.rotation.y = ry; shadow(m); this.root.add(m);
    };
    // MilkAndBanana models come in arbitrary units: fit them to a target height.
    const fit = async (f: string, h: number, x: number, y: number, z: number, ry = 0) => {
      const m = await model(PROP + f + '.glb'); if (!m) return;
      const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3());
      m.scale.setScalar(h / Math.max(sz.y, 1e-6));
      const b2 = new THREE.Box3().setFromObject(m);
      m.position.set(x, y - b2.min.y, z); m.rotation.y = ry; shadow(m); this.root.add(m);
    };
    const F = KITCHEN_FLOOR, back = -65, top = F + 18;
    await Promise.all([
      // back counters with backsplash (left of the stove) and the sink run (right)
      kit('kitchencounter_straight_A_backsplash', -70, F, back + 9, 0, [18, 18, 9]), kit('kitchencounter_straight_A_decorated', -34, F, back + 9, 0, [18, 18, 9]),
      kit('kitchencounter_sink_backsplash', 34, F, back + 9, 0, [18, 18, 9]), kit('kitchencounter_straight_A_backsplash', 70, F, back + 9, 0, [18, 18, 9]),
      kit('kitchencabinet', -64, F + 40, back + 5, 0, [16, 16, 8]), kit('kitchencabinet', 64, F + 40, back + 5, 0, [16, 16, 8]),
      kit('fridge_A_decorated', 76, F, 10, -Math.PI / 2, 15),
      kit('shelf_papertowel_decorated', -84, F + 30, -10, Math.PI / 2, 14),
      kit('dishrack_plates', 48, top, back + 6, 0, 14),
      kit('jar_A_large', -78, top, back + 6, 0, 16), kit('jar_B_medium', -73, top, back + 7, 0, 16), kit('jar_C_small', -69, top, back + 6, 0, 16), kit('jar_D_large', 60, top, back + 7, 0, 16),
      kit('crate_potatoes', -72, F, 40, 0.4, 12), kit('crate_onions', -60, F, 50, -0.3, 12), kit('crate_tomatoes', 64, F, 44, 0.2, 12),
      kit('kitchentable_A_large_decorated', -66, F, 18, Math.PI / 2, 14), kit('chair_A', -52, F, 18, -Math.PI / 2, 14),
      kit('pot_large', -40, top, back + 8, 0.3, 14), kit('plate', -28, top, back + 11, 0, 16),
      // cookware on the counters
      fit('stock_pot', 9, -56, top, back + 9, 0.2), fit('dutch_oven', 6, -22, top, back + 10, -0.4),
      fit('kettle', 6.5, 24, top, back + 10, 0.8), fit('mortar_and_pestle', 4.5, 30, top, back + 12),
      fit('rolling_pin', 1.6, -45, top, back + 13, 1.2), fit('mixing_bowl', 3.5, 54, top, back + 11),
      fit('serving_bowl', 2.5, -33, top, back + 13), fit('frying_pan', 1.6, 66, top, back + 11, 0.6),
      fit('laddle', 10, -82, F + 34, -8, 0), fit('ceramic_pot_large', 14, 26, F, 32, 0.5),
    ]);
    // Bowls of Jordanian spices on the counter: sumac, turmeric, za'atar, cumin.
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9953a, metalness: 0.9, roughness: 0.28 });
    [0x8e1b24, 0xe0a526, 0x5f7a3a, 0x8a5a2b].forEach((c, i) => {
      const g = new THREE.Group(); g.position.set(-14 + i * 4.6, top, back + 12);
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(1.8, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), brass); bowl.scale.y = 0.55; bowl.position.y = 1;
      const heap = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.5, 24), new THREE.MeshStandardMaterial({ color: c, roughness: 1 })); heap.position.y = 1.4;
      g.add(bowl, heap); this.root.add(g);
    });
    // The pressure cooker lid leaning against the left counter (with its weighted valve).
    const lidG = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.6, R + 0.6, 0.8, 64), pbr('steel_Metal012', 4, 4, { color: 'color', metal: 0.95, tint: 0xdde4ea }));
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 2.4, 16), new THREE.MeshStandardMaterial({ color: 0x15191c, roughness: 0.4 }));
    valve.position.y = 1.4; lidG.add(disc, valve);
    lidG.position.set(-34, F + 13, -30); lidG.rotation.set(0, 0, -1.2); this.root.add(lidG);
    const ap = new THREE.Mesh(new THREE.PlaneGeometry(8, 14), new THREE.MeshStandardMaterial({ map: apronTexture(), side: THREE.DoubleSide }));
    ap.position.set(84.5, 20, 34); ap.rotation.y = -Math.PI / 2; this.root.add(ap);
  }

  // Side-view gameplay: hide the front half of the cooker so the inside is visible.
  setCutaway(on: boolean) { for (const o of this.front) o.visible = !on; }

  // ------------------------------------------------------------ per frame
  update(dt: number, heat: number) {
    this.t += dt;
    for (const n of this.needles) n.rotation.z = 2.36 - heat * 4.71 + Math.sin(this.t * 23) * 0.012 * (1 + heat * 3);   // jitters harder as it heats
    this.oil.uniforms.t.value = this.t; this.oil.uniforms.heat.value = heat;
    for (const [i, f] of this.flames.entries()) {
      const s = 0.8 + heat * 1.2 + Math.sin(this.t * 18 + i * 1.7) * 0.15;
      f.scale.set(1, s, 1); f.position.y = STOVE_TOP + s;
    }
    // Floor lights flicker hotter as the oil heats up.
    this.floorLights.forEach((L, i) => { L.intensity = 16 + heat * 14 * (i + 1) / 3 + Math.sin(this.t * 7 + i) * 1.5; });
    this.exitRing.rotation.x = Math.sin(this.t * 1.3) * 0.15;
    const p = 1 + Math.sin(this.t * 3) * 0.12;
    this.exitGlow.scale.set(5 * p, 5 * p, 1);
    this.exitLight.intensity = 22 + Math.sin(this.t * 3) * 6;
    // Flag waves.
    const pos = (this.flag.geometry as THREE.BufferGeometry).attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i); pos.setZ(i, Math.sin(x * 0.4 + this.t * 2) * (x + 15) * 0.04); }
    pos.needsUpdate = true;
  }
}
