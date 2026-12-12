import type { AudioManager } from './AudioManager';
import type { Settings } from '../core/Settings';

// The chef's Jordanian Arabic dialogue: random lines per situation, one at a time, with cooldowns,
// always subtitled. Playback order:
//   1) the team's own recordings: public/assets/audio/voice/ar-JO/<key>_<n>.m4a, listed in lines.json
//   2) the browser's built-in Arabic speech voice (Settings → "chef voice: browser")
//   3) a synthesized grumble under the subtitle
// No voice is ripped from anywhere and no real person is imitated.

export const LINES = {
  start: [['اليوم عنا مقلوبة!', "Today we're making Maqlouba!"], ['يا سلام عالطبخة!', 'Ah, what a dish!'], ['مين جاهز ينقلي؟', "Who's ready to be fried?"]],
  safe: [['يلا امشوا!', 'Go on, move!'], ['فرجوني شو عندكم!', 'Show me what you got!']],
  freeze: [['ولك ولا حركة!', "Hey! Don't move!"], ['اثبت مكانك!', 'Freeze right there!'], ['شايفك يا بطاطا!', 'I see you, potato!']],
  detect: [['مسكتك!', 'Caught you!'], ['وين مفكر حالك رايح؟', 'Where do you think you’re going?']],
  salt: [['رشة ملح بس!', 'Just a pinch of salt!'], ['هيك بدها شوية ملح!', 'It needs a bit of salt!'], ['والله ما حدا بطلع!', 'I swear nobody gets out!']],
  pickup: [['مين أخذ الكيس؟', 'Who took the bag?'], ['ولك مين سرقه؟', 'Hey, who stole it?']],
  steal: [['رجّع الكيس!', 'Give the bag back!'], ['يا حرامي البطاطا!', 'You potato thief!']],
  spoon: [['وين رايح يا زلمة؟', 'Where are you going, man?'], ['هسا بفرجيك!', "Now I'll show you!"], ['تعال هون!', 'Come here!']],
  fall: [['ارجع من الأول!', 'Back to the start!'], ['مفكر حالك شاطر؟', 'Think you’re clever?'], ['مفكر حالك رح تهرب؟', 'Think you’ll escape?']],
  climb: [['وين رايح؟', 'Where are you going?']],              // someone climbs up a floor
  bagRun: [['رجّع الكيس!', 'Give the bag back!']],              // the bag carrier reaches the exit floor
  search: [['وينك؟', 'Where are you?']],                       // the chef turned round and caught nobody
  heat: [['استوينا ولا لسه؟', 'Are we cooked yet?'], ['قربت تجهز الطبخة!', 'The dish is almost ready!']],
  escape_potato: [['ولك هربت البطاطا!', 'The potato escaped!']],
  escape_eggplant: [['ولك راح الباذنجان!', 'The eggplant got away!']],
  escape_cauliflower: [['وين راحت الزهرة؟', 'Where did the cauliflower go?']],
  defeat: [['صحتين وعافية!', 'Bon appétit!'], ['يلا، المقلوبة جاهزة!', 'Come on, the Maqlouba is ready!']],
} as const;
export type LineKey = keyof typeof LINES;

const PRIORITY: Partial<Record<LineKey, number>> = { escape_potato: 3, escape_eggplant: 3, escape_cauliflower: 3, defeat: 3, start: 2, freeze: 2, detect: 2, fall: 2 };

export class Voice {
  onSubtitle: (ar: string, en: string, sec: number) => void = () => {};
  private busyUntil = 0;
  private lastKey = new Map<LineKey, number>();
  private files = new Set<string>();
  private buffers = new Map<string, AudioBuffer>();
  private arVoice: SpeechSynthesisVoice | null = null;

  constructor(private audio: AudioManager, private settings: Settings) {
    void this.loadManifest();
    if ('speechSynthesis' in window) {
      const pick = () => { this.arVoice = speechSynthesis.getVoices().find((v) => v.lang.startsWith('ar')) ?? null; };
      pick(); speechSynthesis.onvoiceschanged = pick;
    }
  }

  private async loadManifest() {
    try {
      const r = await fetch('./assets/audio/voice/ar-JO/lines.json');
      if (!r.ok) return;
      const list = (await r.json()) as string[];
      list.forEach((f) => this.files.add(f));
    } catch { /* no recordings yet */ }
  }

  apply(s: Settings) { this.settings = s; }

  // Say a line of this kind unless the chef is still talking (higher priority can interrupt).
  say(key: LineKey, opts: { force?: boolean; cooldown?: number } = {}) {
    const now = performance.now() / 1000;
    const pr = PRIORITY[key] ?? 1;
    if (!opts.force && now < this.busyUntil && pr < 2) return;
    if (!opts.force && now - (this.lastKey.get(key) ?? -99) < (opts.cooldown ?? 6)) return;
    this.lastKey.set(key, now);
    const options = LINES[key];
    // Prefer the team's own recordings: if any variant of this moment is recorded, pick among those.
    const recorded = options.map((_, i) => i).filter((i) => this.files.has(`${key}_${i + 1}.m4a`));
    const pool = recorded.length ? recorded : options.map((_, i) => i);
    const n = pool[Math.floor(Math.random() * pool.length)];
    const [ar, en] = options[n];
    const dur = 1.2 + ar.length * 0.07;
    this.busyUntil = now + dur + 0.6;
    this.onSubtitle(ar, en, dur + 0.8);

    const file = `${key}_${n + 1}.m4a`;
    if (this.files.has(file)) { void this.playFile(file); return; }
    if (this.settings.tts && this.arVoice && this.settings.voice > 0.01) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(ar);
      u.voice = this.arVoice; u.lang = this.arVoice.lang; u.pitch = 0.55; u.rate = 1.05;
      u.volume = Math.min(1, this.settings.voice * this.settings.master);
      speechSynthesis.speak(u);
      return;
    }
    this.audio.play('chefGrumble', { vol: 1 });
  }

  private async playFile(file: string) {
    const ctx = this.audio.ctx; if (!ctx) return;
    let b = this.buffers.get(file);
    if (!b) {
      try { const r = await fetch(`./assets/audio/voice/ar-JO/${file}`); b = await ctx.decodeAudioData(await r.arrayBuffer()); this.buffers.set(file, b); }
      catch { return; }
    }
    // level every recording to the same loudness
    let peak = 0; const d = b.getChannelData(0); for (let i = 0; i < d.length; i += 4) peak = Math.max(peak, Math.abs(d[i]));
    const g = ctx.createGain(); g.gain.value = peak > 0.01 ? Math.min(4, 0.9 / peak) : 1;
    const src = ctx.createBufferSource(); src.buffer = b; src.connect(g); g.connect(this.audio.buses.voice); src.start();
  }

  stop() { if ('speechSynthesis' in window) speechSynthesis.cancel(); this.busyUntil = 0; }
}
