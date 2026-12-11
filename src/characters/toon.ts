import * as THREE from 'three';

// Shared cartoon look for the vegetables and the chef: soft cartoon materials + inked outlines,
// so the 3D characters read like the team's line-art sketches.

let gradient: THREE.DataTexture | null = null;
function ramp() {
  if (!gradient) {
    gradient = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
    gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
    gradient.needsUpdate = true;
  }
  return gradient;
}

// Flat-ish cartoon skin: matte for potato/cauliflower (the eggplant keeps its own glossy material).
export function toon(color: number | THREE.Color, o: { map?: THREE.Texture | null; emissive?: number; rough?: number; cel?: boolean } = {}) {
  if (o.cel) return new THREE.MeshToonMaterial({ color, gradientMap: ramp(), map: o.map ?? null, emissive: o.emissive ?? 0x000000 });
  return new THREE.MeshStandardMaterial({ color, map: o.map ?? null, emissive: o.emissive ?? 0x000000, roughness: o.rough ?? 0.72, metalness: 0 });
}

const inkCache = new Map<string, THREE.ShaderMaterial>();
// Inverted hull: the same geometry pushed out along its normals, back faces only, flat ink colour.
export function ink(width: number, color = 0x120d0a) {
  const k = `${Math.round(width * 1000)}-${color}`;
  const c = new THREE.Color(color);
  if (!inkCache.has(k)) {
    inkCache.set(k, new THREE.ShaderMaterial({
      uniforms: { w: { value: width } },
      vertexShader: 'uniform float w; void main(){ vec3 p = position + normalize(normal) * w; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      fragmentShader: `void main(){ gl_FragColor = vec4(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)}, 1.0); }`,
      side: THREE.BackSide,
    }));
  }
  return inkCache.get(k)!;
}

export function outline(mesh: THREE.Mesh, width = 0.025, color?: number) {
  const o = new THREE.Mesh(mesh.geometry, ink(width, color));
  o.name = 'ink'; o.raycast = () => {};
  mesh.add(o);
  return mesh;
}

// Outline with a width in WORLD units, whatever scales the model carries inside its own nodes.
// Call it once the mesh sits in its final hierarchy.
export function outlineWorld(m: THREE.Mesh, worldWidth: number, color?: number) {
  m.updateWorldMatrix(true, false);
  const sc = m.getWorldScale(new THREE.Vector3());
  return outline(m, worldWidth / Math.max(1e-6, (sc.x + sc.y + sc.z) / 3), color);
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, inkW = 0.025, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  if (inkW > 0) outline(m, inkW);
  return m;
}

// Ink outline for skinned (rigged) meshes: a black back-face copy that follows the same skeleton.
const inkSkinCache = new Map<number, THREE.MeshBasicMaterial>();
export function outlineSkinned(mesh: THREE.SkinnedMesh, width: number) {
  if (!inkSkinCache.has(width)) {
    const m = new THREE.MeshBasicMaterial({ color: 0x120d0a, side: THREE.BackSide });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = vec3(position) + normalize(objectNormal) * ${width.toFixed(4)};`);
    };
    m.customProgramCacheKey = () => `ink-skin-${width}`;
    inkSkinCache.set(width, m);
  }
  const o = new THREE.SkinnedMesh(mesh.geometry, inkSkinCache.get(width)!);
  o.name = 'ink'; o.frustumCulled = false; o.raycast = () => {};
  o.bind(mesh.skeleton, mesh.bindMatrix);
  mesh.parent!.add(o);
  return o;
}
