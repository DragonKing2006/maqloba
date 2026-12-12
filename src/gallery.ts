// 3D model gallery (models.html): every model the game uses, so anyone can look at them in the browser.
// Each card shows a small render; clicking one opens it in the big viewer (drag to turn, scroll to zoom).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Chef } from './characters/Chef';

interface Item { id: string; file: string | null; name: string; by: string; licence: string; where: string }
interface Group { title: string; items: Item[] }

const TEAM = 'Team Potato', OWN = 'Team Potato original (game jam entry)', CC0 = 'CC0 1.0 (public domain)';
const C = './assets/characters/', H = './assets/models/hazards/', P = './assets/models/props/', K = './assets/models/kitchen/';
const MB = 'MilkAndBanana (Poly Pizza)', KAY = 'Kay Lousberg — KayKit Restaurant Bits';
const kit = (f: string, name: string): Item => ({ id: f, file: K + f + '.gltf', name, by: KAY, licence: CC0, where: 'The kitchen around the pressure cooker' });
const pot = (f: string, name: string, where = 'Kitchen counters and shelves'): Item => ({ id: f, file: P + f + '.glb', name, by: MB, licence: CC0, where });

const GROUPS: Group[] = [
  { title: 'Characters', items: [
    { id: 'potato', file: C + 'potato/Potato_Team_Rigged.glb', name: 'Potato · البطاطا', by: TEAM, licence: OWN, where: 'Playable character (bone-rigged)' },
    { id: 'eggplant', file: C + 'eggplant/Eggplant_Team_Toon.glb', name: 'Eggplant · الباذنجان', by: TEAM, licence: OWN, where: 'Playable character' },
    { id: 'cauliflower', file: C + 'cauliflower/Cauliflower_Team_Toon.glb', name: 'Cauliflower · الزهرة', by: TEAM, licence: OWN, where: 'Playable character' },
    { id: 'chef', file: C + 'chef/fatty_chef_mustache.glb', name: 'The Chef · الشيف', by: 'Chenchanchong — "Fatty Chef" (Sketchfab), with a moustache by Borgen; combined by Team Potato', licence: 'CC-BY 4.0', where: 'The giant chef watching over the pot (version 1.1)' },
    { id: 'chef-v1', file: null, name: 'The Chef, version 1.0', by: TEAM + ' (built in code, styled after the key art)', licence: OWN, where: 'Version 1.0 chef; still stands in while the model loads' },
  ] },
  { title: 'Team Potato props', items: [
    { id: 'bag', file: H + 'escape_bag.glb', name: 'Tatreez escape bag', by: TEAM, licence: OWN, where: 'The one escape bag (floor 2)' },
    { id: 'maqluba', file: P + 'maqluba.glb', name: 'Maqluba dish', by: TEAM, licence: OWN, where: 'Majlis side table, and the end-of-match reveal' },
    { id: 'majlis', file: K + 'majlis_room.glb', name: 'Majlis room', by: TEAM, licence: OWN, where: 'Behind the serving hatch' },
    { id: 'rice', file: P + 'rice.glb', name: 'Golden rice (grain + mound core)', by: TEAM, licence: OWN, where: 'Floor 1 rice mounds (built from these two pieces)' },
    { id: 'salt', file: P + 'salt.glb', name: 'Salt (crystal + mound core)', by: TEAM, licence: OWN, where: 'Floor 2 salt piles' },
    { id: 'saltchunks', file: H + 'salt_chunks.glb', name: 'Falling salt chunks', by: TEAM, licence: OWN, where: 'Floor 2 salt storm' },
  ] },
  { title: 'Cookware', items: [
    { id: 'spoon', file: H + 'wooden_spoon.glb', name: 'Wooden spoon', by: MB, licence: CC0, where: 'Floor 3: the chef’s sweeping spoon' },
    { id: 'shaker', file: H + 'salt_shaker.glb', name: 'Salt shaker', by: MB, licence: CC0, where: 'The chef’s hand on floor 2' },
    pot('stock_pot', 'Stock pot'), pot('dutch_oven', 'Dutch oven'), pot('kettle', 'Kettle'), pot('mortar_and_pestle', 'Mortar and pestle'),
    pot('rolling_pin', 'Rolling pin'), pot('mixing_bowl', 'Mixing bowl'), pot('serving_bowl', 'Serving bowl'), pot('frying_pan', 'Frying pan'),
    pot('laddle', 'Ladle'), pot('ceramic_pot_large', 'Ceramic pot'), pot('whisk', 'Whisk'),
  ] },
  { title: 'Kitchen', items: [
    kit('kitchencounter_straight_A_backsplash', 'Counter'), kit('kitchencounter_straight_A_decorated', 'Counter (decorated)'), kit('kitchencounter_sink_backsplash', 'Sink counter'),
    kit('kitchencabinet', 'Cabinet'), kit('fridge_A_decorated', 'Fridge'), kit('shelf_papertowel_decorated', 'Shelf'), kit('dishrack_plates', 'Dish rack'),
    kit('jar_A_large', 'Jar A'), kit('jar_B_medium', 'Jar B'), kit('jar_C_small', 'Jar C'), kit('jar_D_large', 'Jar D'),
    kit('crate_potatoes', 'Potato crate'), kit('crate_onions', 'Onion crate'), kit('crate_tomatoes', 'Tomato crate'),
    kit('kitchentable_A_large_decorated', 'Table'), kit('chair_A', 'Chair'), kit('pot_large', 'Large pot'), kit('plate', 'Plate'),
  ] },
];

const loader = new GLTFLoader();
const cache = new Map<string, THREE.Object3D>();
async function load(it: Item): Promise<THREE.Object3D> {
  if (!cache.has(it.id)) cache.set(it.id, it.file ? (await loader.loadAsync(it.file)).scene : new Chef().root);
  if (it.id === 'chef') return fitSkinned(cache.get(it.id)!);
  const o = cache.get(it.id)!.clone(true);
  // fit: 2 units tall/wide, standing on y = 0, centred
  const g = new THREE.Group(); g.add(o);
  let b = new THREE.Box3().setFromObject(o); const s = 2 / Math.max(...b.getSize(new THREE.Vector3()).toArray());
  o.scale.multiplyScalar(s);
  b = new THREE.Box3().setFromObject(o); const c = b.getCenter(new THREE.Vector3());
  o.position.sub(new THREE.Vector3(c.x, b.min.y, c.z));
  return g;
}

// The skinned chef can't be measured before its skeleton runs and comes in a T-pose: show him at his known size
// (1.8 m) with arms lowered, using SkeletonUtils so the clone keeps its own skeleton.
function fitSkinned(src: THREE.Object3D) {
  const o = SkeletonUtils.clone(src); const g = new THREE.Group(); g.add(o);
  o.scale.setScalar(2 / 1.8);
  o.traverse((n) => { const m = n as THREE.Mesh; if (m.isMesh) { m.frustumCulled = false; const mt = m.material as THREE.MeshStandardMaterial; mt.transparent = false; mt.depthWrite = true; mt.alphaTest = 0.5; } });
  for (const [name, z] of [['CC_Base_L_Upperarm_050', -1.2], ['CC_Base_R_Upperarm_078', 1.2]] as const) { const b = o.getObjectByName(name); if (b) b.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), z); }
  return g;
}

function stage(r: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;   // gentle, so the models keep their own colours
  scene.add(new THREE.HemisphereLight(0xfff1dc, 0x5a3a26, 0.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 4, 3); scene.add(key);
  return scene;
}
const mk = (canvas?: HTMLCanvasElement) => {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; return r;
};

// ---- big viewer
const view = document.getElementById('view') as HTMLCanvasElement;
const R = mk(view), S = stage(R), cam = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
const orbit = new OrbitControls(cam, view); orbit.enableDamping = true; orbit.autoRotate = true; orbit.autoRotateSpeed = 1.2;
orbit.addEventListener('start', () => (orbit.autoRotate = false));
let shown: THREE.Object3D | null = null;
const fit = () => { const w = view.clientWidth; R.setSize(w, w, false); R.setPixelRatio(Math.min(2, devicePixelRatio)); };
addEventListener('resize', fit); fit();
R.setAnimationLoop(() => { orbit.update(); R.render(S, cam); });

async function open(it: Item) {
  document.querySelectorAll('.card').forEach((c) => c.classList.toggle('on', (c as HTMLElement).dataset.id === it.id));
  const info = document.getElementById('info')!;
  info.innerHTML = `<h2>${it.name}</h2><p><b>Made by:</b> ${it.by}</p><p><b>Licence:</b> ${it.licence}</p><p><b>In the game:</b> ${it.where}</p>` +
    (it.file ? `<p><a href="${it.file}" download>Download ${it.file.split('/').pop()}</a>${it.file.endsWith('.gltf') ? ' (with its .bin and texture in the same folder)' : ''}</p>` : '<p>Built in code: see <code>src/characters/Chef.ts</code></p>') +
    `<p id="hint">Drag to turn · scroll to zoom</p>`;
  history.replaceState(null, '', '#' + it.id);
  const o = await load(it);
  if (shown) S.remove(shown);
  shown = o; S.add(o);
  cam.position.set(1.6, 1.6, 3.4); orbit.target.set(0, 0.9, 0); orbit.autoRotate = true; orbit.update();
}

// ---- cards with small renders (one shared offscreen renderer)
const thumbR = mk(); thumbR.setSize(256, 256); const thumbS = stage(thumbR), thumbCam = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
thumbCam.position.set(1.7, 1.6, 3.6); thumbCam.lookAt(0, 0.95, 0);
async function thumb(it: Item, img: HTMLImageElement) {
  const o = await load(it); thumbS.add(o); thumbR.render(thumbS, thumbCam); img.src = thumbR.domElement.toDataURL('image/png'); thumbS.remove(o);
}

const lists = document.getElementById('lists')!;
const all = GROUPS.flatMap((g) => g.items);
for (const g of GROUPS) {
  const sec = document.createElement('section'); sec.innerHTML = `<h3>${g.title}</h3>`;
  const grid = document.createElement('div'); grid.className = 'grid'; sec.appendChild(grid); lists.appendChild(sec);
  for (const it of g.items) {
    const c = document.createElement('div'); c.className = 'card'; c.dataset.id = it.id;
    const img = document.createElement('img'); img.alt = it.name;
    c.append(img, it.name.split(' · ')[0]);
    const by = document.createElement('small'); by.textContent = it.by.split(' — ')[0].split(' (')[0]; c.appendChild(by);
    c.onclick = () => void open(it);
    grid.appendChild(c);
    (it as Item & { img?: HTMLImageElement }).img = img;
  }
}
void open(all.find((i) => i.id === location.hash.slice(1)) ?? all[0]);
(async () => { for (const it of all) await thumb(it, (it as Item & { img: HTMLImageElement }).img).catch(() => {}); })();

// Dev helper: render a big transparent PNG of a model (used to make the character images in docs/).
if (import.meta.env.DEV) (window as unknown as { renderPNG: unknown }).renderPNG = async (id: string, size = 1024) => {
  const it = all.find((i) => i.id === id)!; const r = mk(); r.setSize(size, size); const s = stage(r), cm = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
  cm.position.set(1.2, 1.4, 4.2); cm.lookAt(0, 0.98, 0); s.add(await load(it)); r.render(s, cm); const url = r.domElement.toDataURL('image/png'); r.dispose(); return url;
};
