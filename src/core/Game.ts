import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Input } from './Input';
import { SettingsManager } from './Settings';
import { preload } from './Assets';
import { AudioManager } from '../audio/AudioManager';
import { Voice } from '../audio/Voice';
import { UI } from '../ui/UI';
import { Kitchen } from '../world/Kitchen';
import type { ChefLike } from '../characters/Chef';
import { ChefModel } from '../characters/ChefModel';
import { makeVeggie, type Veggie } from '../characters/Veggie';
import { Particles, PARTICLE_SCALE, loadParticleAtlas, FX } from '../systems/Particles';
import { Match } from '../game/Match';
import { LocalSource, NetSource } from '../game/sources';
import { Net } from '../net/Net';
import { VEGS, VEG_AR, VEG_NAME, type Veg } from '../shared/config';
import { RIM_Y } from '../shared/map';
import type { ServerMsg } from '../shared/protocol';

type State = 'loading' | 'menu' | 'playing' | 'paused' | 'result';

export class Game {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private scene = new THREE.Scene();
  private menuCam = new THREE.PerspectiveCamera(50, 1, 0.5, 700);
  private settings = new SettingsManager();
  private input: Input;
  private audio = new AudioManager(this.settings.data);
  private voice = new Voice(this.audio, this.settings.data);
  private ui = new UI(this.audio, this.settings);
  private kitchen: Kitchen;
  private chef: ChefLike = new ChefModel();   // v1.1: the Sketchfab fatty chef with a moustache (built-in chef as fallback)
  private particles = new Particles();
  private menuVeg: Veggie[] = [];
  private match: Match | null = null;
  private state: State = 'loading';
  private soloVeg: Veg = 'potato';
  private net: Net | null = null;
  private netSrc: NetSource | null = null;
  private lobbyYou = '';
  private timeScale = 1; private slowLeft = 0;
  private last = performance.now();
  private t = 0;
  private steamEm: ReturnType<Particles['emitter']>[] = [];
  private chefCam = new THREE.PerspectiveCamera(32, 260 / 160, 1, 200);

  constructor(host: HTMLElement) {
    const q = this.settings.data.quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: q === 'high', powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q === 'high' ? 1.5 : 1));
    this.renderer.shadowMap.enabled = q === 'high';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute('aria-label', 'MAQLOUBA game view');
    this.input = new Input(this.renderer.domElement);
    this.particles.quality = q === 'high' ? 1 : 0.45;

    // scene, lights, environment reflections for the steel
    this.scene.background = new THREE.Color(0x24180f);
    this.scene.fog = new THREE.Fog(0x24180f, 170, 460);   // far enough to keep the majlis behind the hatch clear
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;   // until the real HDRI arrives
    this.scene.environmentIntensity = 0.45;
    // Real interior light for reflections: Poly Haven "warm_restaurant" HDRI (CC0).
    new HDRLoader().load('./assets/hdri/warm_restaurant_1k.hdr', (hdr) => {
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      this.scene.environment = pm.fromEquirectangular(hdr).texture;
      hdr.dispose();
    });
    this.scene.add(new THREE.HemisphereLight(0xfff1dd, 0x3a2a20, 0.55));
    const sun = new THREE.DirectionalLight(0xffe2b8, 1.6);
    sun.position.set(18, 70, 22); sun.target.position.set(0, 0, 0);
    sun.castShadow = q === 'high';
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 20, far: 110 });
    sun.shadow.bias = -0.0005;
    this.scene.add(sun, sun.target);
    const fill = new THREE.PointLight(0xffb36b, 60, 140, 1.0); fill.position.set(40, 40, -40); this.scene.add(fill);

    this.kitchen = new Kitchen(q);
    this.scene.add(this.kitchen.root, this.chef.root, this.particles.group);
    // steam rising from the open cooker (stronger with heat)
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; this.steamEm.push(this.particles.emitter(Math.cos(a) * 7, RIM_Y - 1, Math.sin(a) * 7, 3, (e) => ({ ...FX.steam(e.x, e.y, e.z), size: [2, 3.5], speed: [2, 4], life: [2, 3.5] }))); }
    // oil bubbles under floor 1
    this.particles.emitter(0, -1.4, 0, 6, () => { const a = Math.random() * 6.28, r = Math.random() * 12; return { x: Math.cos(a) * r, y: -1.4, z: Math.sin(a) * r, count: 1, color: [0xffb347, 0xffd485], size: [0.2, 0.5], life: [0.4, 0.9], speed: [0.5, 1.5], dir: [0, 1, 0], spread: 0.2, additive: true }; });

    if (q === 'high') {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.menuCam));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.45, 0.92));
      this.composer.addPass(new OutputPass());
      // One warm grade + vignette over everything ties the real materials and the cartoon characters together.
      this.composer.addPass(new ShaderPass({
        uniforms: { tDiffuse: { value: null } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
          void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb;
            float l = dot(c, vec3(0.299, 0.587, 0.114));
            c = mix(vec3(l), c, 1.12);                                  // a little more saturation
            c *= vec3(1.04, 1.0, 0.94);                                 // warm kitchen tint
            c = c * (1.0 + 0.06 * (c - 0.5));                           // gentle S-curve contrast
            float v = smoothstep(0.95, 0.35, length(vUv - 0.5));        // vignette
            gl_FragColor = vec4(c * mix(0.78, 1.0, v), 1.0); }`,
      }));
    }

    this.settings.onChange((s) => { this.audio.apply(s); this.voice.apply(s); if (this.match) this.match.rig.shakeOn = s.shake; });
    this.ui.onAction = (a, d) => this.action(a, d);
    this.voice.onSubtitle = (ar, en, sec) => this.ui.subtitle(ar, en, sec);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('fullscreenchange', () => this.resize());
    window.addEventListener('pointerdown', () => this.audio.init(), { once: false });
    window.addEventListener('keydown', () => this.audio.init());
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
    if (import.meta.env.DEV) (window as unknown as { __mq: unknown }).__mq = this;   // test hook (dev builds only)
    // No loading screen: the menu shows at once and the models and sounds load behind it.
    this.state = 'menu';
    this.ready = this.load();
  }
  private ready: Promise<void>;
  private loaded = false;

  // ------------------------------------------------------------ boot
  private async load() {
    loadParticleAtlas();
    await Promise.all([preload(() => {}), this.audio.prefetch(() => {})]);
    await this.portraits();
    // menu cast: the three vegetables peeking over the rim
    const spots: [Veg, number][] = [['eggplant', 0.62], ['potato', 0.95], ['cauliflower', 1.28]];
    for (const [veg, a] of spots) {
      const v = await makeVeggie(veg);
      v.root.position.set(Math.cos(a) * 12.4, RIM_Y - 1.2, Math.sin(a) * 12.4);
      v.root.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
      v.root.scale.setScalar(2.6);
      v.root.visible = !this.match;
      this.scene.add(v.root); this.menuVeg.push(v);
    }
    this.loaded = true;
    if (!this.match) { this.audio.music?.start('menu'); this.audio.startAmbience('kitchen'); }
  }

  // Render each vegetable once into a small portrait for cards, lobby and HUD.
  private async portraits() {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setSize(256, 256); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xffffff, 0x664433, 1.6));
    const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(2, 3, 4); sc.add(d);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    for (const veg of VEGS) {
      const v = await makeVeggie(veg);
      v.update(0.016, { speed: 0, ground: true, crouch: false, ladder: false, vy: 0, stunned: false, carrying: false, fear: 0, heat: 0, status: 'in', won: false });
      sc.add(v.root);
      const h = v.height;
      cam.position.set(0.6, h * 0.62, h * 2.2 + 0.6); cam.lookAt(0, h * 0.55, 0);
      r.render(sc, cam);
      this.ui.portraits[veg] = r.domElement.toDataURL('image/png');
      sc.remove(v.root);
    }
    r.dispose();
  }

  // ------------------------------------------------------------ flow
  private goMenu() {
    this.endMatch();
    this.state = 'menu';
    this.ui.show('menu'); this.ui.hud(false);
    this.input.look = false; this.input.unlock();
    this.menuVeg.forEach((v) => (v.root.visible = true));
    this.kitchen.setCutaway(false);
    this.audio.music?.start('menu');
    this.audio.startAmbience('kitchen');
  }

  private action(a: string, d?: string) {
    // Starting a game needs the models: if someone is quicker than the download, wait for it, then carry on.
    if (!this.loaded && (a === 'solo' || a === 'solo-go' || a === 'online')) {
      this.ui.toast('LOADING…', 60);
      void this.ready.then(() => { this.ui.toast('READY!', 0.6); this.action(a, d); });
      return;
    }
    switch (a) {
      case 'solo': this.ui.cards('solo-cards', this.soloVeg); this.ui.show('select'); break;
      case 'pick':
        if (!d) break;
        if (this.ui.screen === 'lobby') { this.net?.send({ t: 'pick', veg: d as Veg }); break; }
        this.soloVeg = d as Veg; this.ui.cards('solo-cards', this.soloVeg); break;
      case 'solo-go': void this.startSolo(); break;
      case 'online': this.openOnline(); break;
      case 'create': this.net?.send({ t: 'create' }); break;
      case 'join': if (this.ui.code.length === 4) this.net?.send({ t: 'join', code: this.ui.code }); else this.ui.error('online', 'ENTER THE 4-LETTER ROOM CODE'); break;
      case 'copy': void navigator.clipboard?.writeText(document.getElementById('lobby-code')!.textContent ?? '').then(() => this.ui.toast('CODE COPIED', 1)); break;
      case 'ready': { const b = document.getElementById('ready-btn')!; this.net?.send({ t: 'ready', ready: b.textContent === 'READY' }); break; }
      case 'start': this.net?.send({ t: 'start' }); break;
      case 'leave': this.net?.send({ t: 'leave' }); this.ui.show('online'); break;
      case 'howto': case 'settings': case 'credits': this.backTo = this.state === 'paused' ? 'pause' : 'menu'; this.ui.show(a); break;
      case 'back':
        if (this.backTo === 'pause' && this.state === 'paused') { this.ui.show('pause'); this.backTo = 'menu'; break; }
        if (this.ui.screen === 'online') { this.net?.close(); this.net = null; }
        this.ui.show('menu'); break;
      case 'fullscreen': this.toggleFullscreen(); break;
      case 'resume': this.resume(); break;
      case 'restart': case 'again':
        if (this.net) { this.net.send({ t: 'rematch' }); this.ui.show('lobby'); this.endMatch(); this.state = 'menu'; break; }
        void this.startSolo(); break;
      case 'quit':
        if (this.net) { this.net.send({ t: 'leave' }); this.net.close(); this.net = null; }
        this.goMenu(); break;
    }
  }
  private backTo: 'menu' | 'pause' = 'menu';

  private async startSolo() {
    this.endMatch();
    const src = new LocalSource(this.soloVeg);
    await this.beginMatch(new Match(this.matchCtx(), src, innerWidth / innerHeight));
  }

  private matchCtx() {
    return { scene: this.scene, kitchen: this.kitchen, chef: this.chef, particles: this.particles, audio: this.audio, voice: this.voice, ui: this.ui, keys: this.input, settings: this.settings,
      slowmo: (s: number, sec: number) => { this.timeScale = s; this.slowLeft = sec; } };
  }

  private async beginMatch(m: Match) {
    this.match = m;
    this.menuVeg.forEach((v) => (v.root.visible = false));
    await m.init();
    if (this.match !== m) return;
    m.onEnd = (w, mine) => this.showResult(w, mine);
    this.ui.show(null); this.ui.hud(true);
    this.state = 'playing';
    this.kitchen.setCutaway(true);
    this.audio.music?.start('game');
    this.audio.setPaused(false);
  }

  private endMatch() {
    this.match?.dispose(); this.match = null;
    this.voice.stop();
    this.timeScale = 1; this.slowLeft = 0;
  }

  private showResult(winner: string | null, mine: boolean) {
    if (!this.match) return;
    this.state = 'result';
    this.input.look = false; this.input.unlock();
    const v = this.match.src.view();
    const w = v.pl.find((p) => p.id === winner);
    const online = !!this.net;
    const again = online ? null : 'PLAY AGAIN <span>R</span>';
    if (w) {
      this.audio.music?.stop();
      this.ui.result(mine, mine ? 'YOU ESCAPED!' : 'ONLY ONE ESCAPED!', mine ? 'واحد بس قدر يهرب… وهو إنت!' : 'واحد بس قدر يهرب!',
        `${VEG_NAME[w.veg]} (${VEG_AR[w.veg]}) escaped with the only bag.${online && !mine ? ' Everyone else became Maqlouba.' : ''}${online ? ' Back to the lobby in a few seconds…' : ''}`, w.veg, again);
      this.audio.play(mine ? 'success' : 'wrong');
    } else {
      this.ui.result(false, 'YOU BECAME MAQLOUBA!', 'صرت مقلوبة!', `Nobody escaped before the pot boiled.${online ? ' Back to the lobby in a few seconds…' : ''}`, null, again);
    }
  }

  private pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.look = false; this.input.unlock();
    const online = !!this.net;
    if (!online) this.audio.setPaused(true);
    this.ui.pause(online ? 'The online match keeps running while this menu is open!' : '', !online);
  }
  private resume() { if (this.state !== 'paused') return; this.state = 'playing'; this.audio.setPaused(false); this.ui.show(null); }

  private toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => this.ui.toast('FULLSCREEN NOT ALLOWED HERE', 1.5));
  }

  // ------------------------------------------------------------ online
  private openOnline() {
    this.ui.show('online');
    if (this.net) { if (this.net.status === 'offline') this.net.connect(); return; }   // retry after a failed wake-up
    const net = (this.net = new Net());
    net.onStatus = (s, detail) => this.ui.conn(s, detail);
    net.onMsg = (m) => this.onNet(m);
    net.connect();
  }

  private onNet(m: ServerMsg) {
    switch (m.t) {
      case 'error': this.ui.error(this.ui.screen === 'lobby' ? 'lobby' : 'online', m.msg); break;
      case 'lobby':
        this.lobbyYou = m.you;
        this.ui.lobby(m.code, m.you, m.seats);
        if (m.state === 'lobby' && (this.ui.screen === 'online' || this.ui.screen === 'result' || this.ui.screen === 'menu' || this.state === 'result')) {
          if (this.state === 'result' || this.match) { this.endMatch(); this.state = 'menu'; this.menuVeg.forEach((v) => (v.root.visible = true)); this.audio.music?.start('menu'); }
          this.ui.show('lobby');
        }
        break;
      case 'left': this.ui.show('online'); break;
      case 'start': {
        if (this.match && this.netSrc) break;   // reconnect into the running match
        this.endMatch();
        const src = (this.netSrc = new NetSource(this.net!, m.you || this.lobbyYou));
        this.pendingNet = src;
        break;
      }
      case 'snap': {
        const src = this.netSrc; if (!src) break;
        src.onSnap(m.v, m.ev);
        if (this.pendingNet === src && src.ready()) {
          this.pendingNet = null;
          void this.beginMatch(new Match(this.matchCtx(), src, innerWidth / innerHeight));
        }
        break;
      }
    }
  }
  private pendingNet: NetSource | null = null;

  // Picture-in-picture of the chef's face (bottom right) while he watches or attacks your floor.
  private renderChefCam() {
    const on = !!this.match && this.state === 'playing' && this.match.wantsChefCam();
    document.getElementById('chefcam')!.classList.toggle('hidden', !on);
    if (!on) return;
    const h = this.chef.headWorld;
    this.chefCam.position.set(h.x + 4, h.y - 2, h.z + 30); this.chefCam.lookAt(h.x, h.y + 1.5, h.z);
    const W = 252, H = 152, x = innerWidth - 22 - W, y = 22;
    const r = this.renderer;
    r.setScissorTest(true); r.setScissor(x, y, W, H); r.setViewport(x, y, W, H);
    r.render(this.scene, this.chefCam);
    r.setScissorTest(false); r.setViewport(0, 0, innerWidth, innerHeight);
  }

  // ------------------------------------------------------------ loop
  private resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.menuCam.aspect = w / h; this.menuCam.updateProjectionMatrix();
    if (this.match) { this.match.rig.cam.aspect = w / h; this.match.rig.cam.updateProjectionMatrix(); }
    PARTICLE_SCALE.value = h * 0.6;
  }

  private frame() {
    const now = performance.now();
    const raw = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.slowLeft > 0) { this.slowLeft -= raw; if (this.slowLeft <= 0) this.timeScale = 1; }
    const dt = raw * this.timeScale;
    this.t += raw;
    const K = this.input;

    if (K.hit('KeyF') && this.ui.screen !== 'online') this.toggleFullscreen();
    if (K.hit('Escape')) { if (this.state === 'playing') this.pause(); else if (this.state === 'paused') this.resume(); }
    if (K.hit('KeyR') && this.state === 'result' && !this.net) void this.startSolo();

    let cam: THREE.Camera = this.menuCam;
    const heat = this.match ? this.match.src.view().heat : 0.15 + Math.sin(this.t * 0.2) * 0.1;
    if (this.match && this.state !== 'loading') {
      const running = this.state === 'playing' || this.state === 'result' || (this.state === 'paused' && !!this.net);
      if (running) this.match.update(dt, raw, this.state === 'playing');
      cam = this.match.rig.cam;
    } else {
      // cinematic menu: slow drift around the stove, chef looming, vegetables peeking out
      const a = 0.05 + Math.sin(this.t * 0.11) * 0.22;
      this.menuCam.position.set(Math.sin(a) * 34 + 6, 27 + Math.sin(this.t * 0.17) * 1.5, Math.cos(a) * 34);
      this.menuCam.lookAt(6, 19, -6);
      this.kitchen.update(raw, 0.25);
      this.menuVeg.forEach((v, i) => {
        const peek = Math.max(0, Math.sin(this.t * 0.9 + i * 2.1));
        v.root.position.y = RIM_Y - 4 + peek * 3.4;
        v.update(raw, { speed: 0, ground: true, crouch: false, ladder: peek > 0.3, vy: 0, stunned: false, carrying: false, fear: peek > 0.5 ? 0.9 : 0.2, heat: 0, status: 'in', won: false });
      });
      const chefMood = Math.sin(this.t * 0.3) > 0.7 ? 'laugh' : 'idle';
      this.chef.update(raw, { f1: Math.sin(this.t * 0.4) > 0.3 ? 'watch' : 'safe', salt: false, saltAt: null, spoon: 'rest', spoonTop: new THREE.Vector3(0, 21, 0), look: this.menuVeg[1]?.root.position ?? null, mood: chefMood });
      this.audio.setListener({ x: 0, y: 10, z: 30 });
    }
    this.steamEm.forEach((e) => (e.rate = 2 + heat * 8));
    this.particles.update(dt);
    this.audio.update(raw);
    this.ui.tick(raw);
    if (this.composer) { (this.composer.passes[0] as RenderPass).camera = cam; this.composer.render(raw); }
    else this.renderer.render(this.scene, cam);
    this.renderChefCam();
    K.endFrame();
  }
}
