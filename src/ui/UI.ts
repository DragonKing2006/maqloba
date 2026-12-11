import type { AudioManager } from '../audio/AudioManager';
import type { Settings, SettingsManager } from '../core/Settings';
import { VEGS, VEG_AR, VEG_NAME, type Veg } from '../shared/config';
import type { LobbySeat } from '../shared/protocol';

// DOM-side of the game: screens, HUD, banners, prompts and subtitles. Pure presentation:
// every button just reports an action string to Game.

export type Screen = 'loading' | 'menu' | 'select' | 'online' | 'lobby' | 'howto' | 'settings' | 'credits' | 'pause' | 'result' | null;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class UI {
  onAction: (a: string, data?: string) => void = () => {};
  portraits: Partial<Record<Veg, string>> = {};
  screen: Screen = 'loading';
  private bannerKey = '';
  private toastT = 0; private subT = 0;
  private lastHover: Element | null = null;

  constructor(private audio: AudioManager, private settings: SettingsManager) {
    document.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!b || (b as HTMLButtonElement).disabled) return;
      this.audio.init();
      this.audio.play(b.dataset.act === 'back' ? 'back' : 'select');
      this.onAction(b.dataset.act!, b.dataset.veg);
    });
    document.addEventListener('mouseover', (e) => {
      const b = (e.target as HTMLElement).closest('.btn, .card');
      if (b && b !== this.lastHover) { this.lastHover = b; this.audio.play('hover'); }
    });
    $<HTMLInputElement>('code-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.onAction('join'); e.stopPropagation(); });
    this.buildSettings();
  }

  show(s: Screen) {
    this.screen = s;
    document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('show', el.id === `s-${s}`));
  }
  hud(on: boolean) { $('hud').classList.toggle('hidden', !on); if (!on) { this.vignette(0); this.banner(null); this.prompt(null); } }

  loading(f: number, text?: string) { $('load-bar').style.width = `${Math.round(f * 100)}%`; if (text) $('load-text').textContent = text; }

  // ---------------- character cards ----------------
  cards(hostId: string, selected: Veg | null, taken: Veg[] = []) {
    const host = $(hostId);
    host.innerHTML = '';
    for (const v of VEGS) {
      const c = document.createElement('div');
      c.className = `card${v === selected ? ' sel' : ''}${taken.includes(v) && v !== selected ? ' taken' : ''}`;
      c.dataset.act = taken.includes(v) && v !== selected ? '' : 'pick'; c.dataset.veg = v;
      c.innerHTML = `<img src="${this.portraits[v] ?? ''}" alt="${VEG_NAME[v]}"><b>${VEG_NAME[v]}</b><span>${VEG_AR[v]}</span>`;
      host.appendChild(c);
    }
  }

  // ---------------- online ----------------
  conn(state: 'connecting' | 'online' | 'offline' | 'reconnecting', detail?: string) {
    const el = $('conn');
    el.className = `conn ${state === 'online' ? 'ok' : state === 'offline' ? 'bad' : ''}`;
    el.querySelector('span')!.textContent = detail ?? { connecting: 'CONNECTING…', online: 'CONNECTED TO THE SERVER', offline: 'OFFLINE', reconnecting: 'RECONNECTING…' }[state];
    $('hud-net').textContent = state === 'online' ? '' : state.toUpperCase();
    document.querySelectorAll<HTMLButtonElement>('#s-online .btn:not([data-act=back])').forEach((b) => (b.disabled = state !== 'online'));
  }
  error(where: 'online' | 'lobby', msg: string) { $(`${where}-err`).textContent = msg; this.audio.play('error'); }
  get code() { return $<HTMLInputElement>('code-in').value.trim().toUpperCase(); }

  lobby(code: string, you: string, seats: LobbySeat[]) {
    $('lobby-code').textContent = code;
    const me = seats.find((s) => s.id === you);
    const host = $('seats'); host.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const s = seats[i];
      const d = document.createElement('div');
      if (!s) { d.className = 'seat empty'; d.innerHTML = '<img alt=""><div><b>WAITING…</b><small>EMPTY SEAT</small></div>'; host.appendChild(d); continue; }
      const name = s.veg ? VEG_NAME[s.veg] : 'CHOOSING…';
      const st = !s.online ? ['off', 'DISCONNECTED'] : s.ready ? ['ready', 'READY'] : ['wait', 'NOT READY'];
      d.className = 'seat';
      d.innerHTML = `<img src="${s.veg ? this.portraits[s.veg] ?? '' : ''}" alt=""><div><b>${name}${s.id === you ? ' (YOU)' : ''}${s.host ? ' ★' : ''}</b><small class="${st[0]}">${st[1]}</small></div>`;
      host.appendChild(d);
    }
    $('lobby-count').textContent = `PLAYERS: ${seats.length}/3 · ${seats.length < 2 ? 'NEED AT LEAST 2' : 'READY UP!'}`;
    this.cards('lobby-cards', me?.veg ?? null, seats.filter((s) => s.id !== you && s.veg).map((s) => s.veg!));
    const rb = $<HTMLButtonElement>('ready-btn');
    rb.textContent = me?.ready ? 'NOT READY' : 'READY'; rb.classList.toggle('on', !!me?.ready);
    const isHost = !!me?.host;
    const sb = $<HTMLButtonElement>('start-btn');
    sb.classList.toggle('hidden', !isHost);
    sb.disabled = !(seats.length >= 2 && seats.every((s) => s.ready && s.online && s.veg));
    $('lobby-err').textContent = '';
  }

  // ---------------- settings ----------------
  private buildSettings() {
    const host = $('settings-list');
    const s = this.settings.data;
    const slider = (key: keyof Settings, label: string, max = 1, step = 0.05) => {
      const l = document.createElement('label');
      l.innerHTML = `<span>${label}</span><input type="range" min="0" max="${max}" step="${step}" value="${s[key]}"><output>${Math.round((s[key] as number) * 100)}</output>`;
      const i = l.querySelector('input')!, o = l.querySelector('output')!;
      i.addEventListener('input', () => { this.settings.set(key, Number(i.value) as never); o.textContent = String(Math.round(Number(i.value) * 100)); });
      i.addEventListener('change', () => this.audio.play('tick'));
      host.appendChild(l);
    };
    const toggle = (key: keyof Settings, label: string, opts: [string, unknown][]) => {
      const l = document.createElement('label');
      l.innerHTML = `<span>${label}</span><div class="toggle"></div><span></span>`;
      const box = l.querySelector('.toggle')!;
      const render = () => { box.innerHTML = ''; for (const [name, val] of opts) { const b = document.createElement('button'); b.className = `btn${this.settings.data[key] === val ? ' gold' : ''}`; b.textContent = name; b.onclick = (e) => { e.stopPropagation(); this.settings.set(key, val as never); this.audio.play('select'); render(); }; box.appendChild(b); } };
      render(); host.appendChild(l);
    };
    slider('master', 'MASTER'); slider('music', 'MUSIC'); slider('sfx', 'SOUND EFFECTS'); slider('ambience', 'AMBIENCE'); slider('voice', 'CHEF VOICE');
    slider('sens', 'CAMERA SPEED', 2.5, 0.05);
    toggle('tts', 'CHEF SPEECH', [['BROWSER VOICE', true], ['SUBTITLES ONLY', false]]);
    toggle('quality', 'GRAPHICS', [['HIGH', 'high'], ['LOW', 'low']]);
    toggle('shake', 'CAMERA SHAKE', [['ON', true], ['OFF', false]]);
    const note = document.createElement('p'); note.className = 'sub'; note.textContent = 'Graphics quality applies after reloading the page.'; host.appendChild(note);
  }

  // ---------------- HUD ----------------
  hudFloor(f: number, chal: string) { $('hud-floor').textContent = `FLOOR ${f + 1}/3`; $('hud-chal').textContent = chal; }
  heat(h: number, left: number) {
    $('heat-fill').style.width = `${Math.round(h * 100)}%`;
    $('heat-pct').textContent = `${Math.round(h * 100)}%`;
    $('heat-pct').parentElement!.classList.toggle('hot', h > 0.8);
    const s = Math.max(0, Math.ceil(left));
    $('hud-time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  bag(holder: Veg | null, mine: boolean) {
    $('bag-holder').textContent = holder ? VEG_NAME[holder] : 'ON THE FLOOR';
    const img = $<HTMLImageElement>('bag-portrait');
    img.style.display = holder ? 'block' : 'none'; if (holder) img.src = this.portraits[holder] ?? '';
    $('bagbox').classList.toggle('mine', mine);
  }
  bagFlash() { const b = $('bagbox'); b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); }
  me(veg: Veg, status: string) { $<HTMLImageElement>('me-portrait').src = this.portraits[veg] ?? ''; $('me-name').textContent = `${VEG_NAME[veg]} · ${VEG_AR[veg]}`; $('me-status').textContent = status; }
  players(list: { veg: Veg; floor: number; out: boolean; me: boolean; bag: boolean }[]) {
    const key = JSON.stringify(list);
    const host = $('hud-players');
    if (host.dataset.key === key) return;
    host.dataset.key = key;
    host.innerHTML = list.map((p) => `<div class="pl${p.out ? ' out' : ''}${p.me ? ' me' : ''}"><img src="${this.portraits[p.veg] ?? ''}" alt="${p.veg}">${p.bag ? '<svg><use href="#i-bag"/></svg>' : ''}<i>${p.out ? '—' : `F${p.floor + 1}`}</i></div>`).join('');
  }

  banner(b: { key: string; text: string; ar?: string; icon: string; color: 'red' | 'amber' | 'green' | 'white'; pulse?: boolean } | null) {
    const el = $('banner');
    if (!b) { if (this.bannerKey) { el.classList.remove('show'); this.bannerKey = ''; } return; }
    if (b.key === this.bannerKey) return;
    this.bannerKey = b.key;
    el.className = `banner ${b.color}${b.pulse ? ' pulse' : ''}`;
    $('banner-text').textContent = b.text; $('banner-ar').textContent = b.ar ?? '';
    $('banner-icon').innerHTML = `<use href="#i-${b.icon}"/>`;
    requestAnimationFrame(() => el.classList.add('show'));
  }
  prompt(text: string | null, gold = false) {
    const el = $('prompt');
    if (!text) { el.classList.remove('show'); return; }
    el.textContent = text; el.classList.toggle('gold', gold); el.classList.add('show');
  }
  subtitle(ar: string, en: string, sec: number) { $('sub-ar').textContent = ar; $('sub-en').textContent = en; $('subtitle').classList.add('show'); this.subT = sec; }
  toast(text: string, sec = 1.6) { const t = $('toast'); t.textContent = text; t.classList.add('show'); this.toastT = sec; }
  vignette(k: number) { $('vignette').style.opacity = String(k); }
  flash() { const f = $('flash'); f.style.transition = 'none'; f.style.opacity = '0.7'; requestAnimationFrame(() => { f.style.transition = 'opacity .5s'; f.style.opacity = '0'; }); }

  tick(dt: number) {
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) $('toast').classList.remove('show');
    if (this.subT > 0 && (this.subT -= dt) <= 0) $('subtitle').classList.remove('show');
  }

  pause(note: string, canRestart: boolean) { $('pause-note').textContent = note; $('pause-restart').classList.toggle('hidden', !canRestart); this.show('pause'); }

  result(win: boolean, title: string, ar: string, sub: string, portrait: Veg | null, again: string | null) {
    const t = $('res-title'); t.textContent = title; t.classList.toggle('lose', !win);
    $('res-ar').textContent = ar; $('res-sub').textContent = sub;
    const img = $<HTMLImageElement>('res-portrait');
    if (portrait) img.src = this.portraits[portrait] ?? ''; else img.removeAttribute('src');
    const a = $<HTMLButtonElement>('again-btn');
    a.classList.toggle('hidden', !again); if (again) a.innerHTML = again;
    this.show('result');
  }
}
