import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Loads every model once (local files only) and hands out clones.
const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Group | null>>();

export function loadModel(url: string): Promise<THREE.Group | null> {
  if (!cache.has(url)) {
    cache.set(url, loader.loadAsync(url).then((g) => g.scene as THREE.Group).catch((e) => { console.warn('[Maqlouba] model failed', url, e); return null; }));
  }
  return cache.get(url)!;
}

export async function model(url: string): Promise<THREE.Group | null> {
  const g = await loadModel(url);
  return g ? (g.clone(true) as THREE.Group) : null;
}

const KIT = ['kitchencounter_straight_A_backsplash', 'kitchencounter_straight_A_decorated', 'kitchencounter_sink_backsplash', 'kitchencabinet', 'fridge_A_decorated',
  'shelf_papertowel_decorated', 'dishrack_plates', 'jar_A_large', 'jar_B_medium', 'jar_C_small', 'jar_D_large', 'crate_potatoes', 'crate_onions', 'crate_tomatoes',
  'kitchentable_A_large_decorated', 'chair_A', 'pot_large', 'plate'];
const PROPS = ['stock_pot', 'dutch_oven', 'kettle', 'mortar_and_pestle', 'rolling_pin', 'mixing_bowl', 'serving_bowl', 'frying_pan', 'laddle', 'ceramic_pot_large'];
export const PRELOAD = [
  ...KIT.map((f) => `./assets/models/kitchen/${f}.gltf`), ...PROPS.map((f) => `./assets/models/props/${f}.glb`),
  './assets/models/kitchen/majlis_room.glb', './assets/characters/chef/fatty_chef_mustache.glb', './assets/models/props/rice.glb', './assets/models/props/salt.glb', './assets/models/props/maqluba.glb', './assets/models/hazards/escape_bag.glb', './assets/models/hazards/wooden_spoon.glb', './assets/models/hazards/salt_shaker.glb', './assets/models/hazards/salt_chunks.glb',
  './assets/characters/eggplant/Eggplant_Team_Toon.glb', './assets/characters/potato/Potato_Team_Rigged.glb',
  './assets/characters/cauliflower/Cauliflower_Team_Toon.glb',
];

export async function preload(onProgress: (f: number) => void) {
  let n = 0;
  await Promise.all(PRELOAD.map((u) => loadModel(u).then(() => onProgress(++n / PRELOAD.length))));
}
