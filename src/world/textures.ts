import * as THREE from 'three';

// Every decorative texture is drawn here in code: original artwork, no downloaded photos.
// (Jordanian cement tiles, the steamer-plate grate, flag, Arabic signs, woven cloth, stains, potato skin.)

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat !== 1) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
}

export const FONT = '"Cairo", "Segoe UI", system-ui, sans-serif';

// Levantine cement tile: eight-point star rosette inside a border, cream / teal / terracotta.
export function tileTexture(repeat = 10) {
  return canvas(256, 256, (g) => {
    g.fillStyle = '#e8d8bc'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#2f6f73'; g.lineWidth = 10; g.strokeRect(5, 5, 246, 246);
    g.fillStyle = '#b5542f';
    for (const [x, y] of [[0, 0], [256, 0], [0, 256], [256, 256]]) { g.beginPath(); g.arc(x, y, 46, 0, Math.PI * 2); g.fill(); }
    g.save(); g.translate(128, 128);
    for (let k = 0; k < 2; k++) { g.rotate(Math.PI / 4); g.fillStyle = k ? '#2f6f73' : '#d9a441'; g.fillRect(-58, -58, 116, 116); }
    g.fillStyle = '#e8d8bc'; g.beginPath(); g.arc(0, 0, 40, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#b5542f';
    for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.ellipse(0, -22, 7, 17, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#27343e'; g.beginPath(); g.arc(0, 0, 7, 0, Math.PI * 2); g.fill();
    g.restore();
    g.fillStyle = 'rgba(0,0,0,0.05)'; for (let i = 0; i < 400; i++) g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }, repeat);
}

// Steamer plate: brushed steel with round perforations (alpha) so you can see the chef through floors above.
export function grateTexture() {
  const color = canvas(512, 512, (g) => {
    const gr = g.createLinearGradient(0, 0, 512, 512);
    gr.addColorStop(0, '#9aa8b1'); gr.addColorStop(0.5, '#7d8e99'); gr.addColorStop(1, '#93a3ad');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
    g.globalAlpha = 0.08;
    for (let i = 0; i < 512; i += 2) { g.fillStyle = i % 4 ? '#fff' : '#000'; g.fillRect(0, i, 512, 1); }
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(30,40,48,0.55)'; g.lineWidth = 3;
    for (let y = 16; y < 512; y += 32) for (let x = (y / 32) % 2 ? 32 : 16; x < 512; x += 32) { g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.stroke(); }
  }, 1);
  const alpha = canvas(512, 512, (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#000';
    for (let y = 16; y < 512; y += 32) for (let x = (y / 32) % 2 ? 32 : 16; x < 512; x += 32) { g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); }
  }, 1);
  alpha.colorSpace = THREE.NoColorSpace;
  for (const t of [color, alpha]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 9); }
  return { color, alpha };
}

// Jordanian flag, drawn from its geometry (three stripes, red chevron, white seven-point star).
export function flagTexture() {
  return canvas(512, 256, (g) => {
    const s = ['#000000', '#ffffff', '#007a3d'];
    s.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, (i * 256) / 3, 512, 256 / 3 + 1); });
    g.fillStyle = '#ce1126'; g.beginPath(); g.moveTo(0, 0); g.lineTo(256, 128); g.lineTo(0, 256); g.closePath(); g.fill();
    g.fillStyle = '#fff'; g.beginPath();
    const cx = 86, cy = 128, R = 26, r = 11;
    for (let i = 0; i < 14; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 7, rr = i % 2 ? r : R; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    g.closePath(); g.fill();
  });
}

// Hand-painted kitchen sign with Arabic text.
export function signTexture(ar: string, en: string, bg = '#27343e', fg = '#ffc857') {
  return canvas(512, 256, (g) => {
    g.fillStyle = bg; g.beginPath(); g.roundRect(8, 8, 496, 240, 28); g.fill();
    g.strokeStyle = fg; g.lineWidth = 8; g.beginPath(); g.roundRect(22, 22, 468, 212, 20); g.stroke();
    g.fillStyle = fg; g.textAlign = 'center'; g.direction = 'rtl';
    g.font = `900 88px ${FONT}`; g.fillText(ar, 256, 130);
    g.direction = 'ltr'; g.font = `700 30px ${FONT}`; g.globalAlpha = 0.8; g.fillText(en, 256, 196);
  });
}

// Traditional woven runner (red / black / cream bands) for tablecloths and the stove mat.
export function wovenTexture(repeat = 2) {
  return canvas(256, 256, (g) => {
    const bands = ['#8e1b24', '#27343e', '#e8d8bc', '#8e1b24', '#d9a441', '#27343e'];
    bands.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * 43, 256, 43); });
    g.fillStyle = '#e8d8bc';
    for (let x = 0; x < 256; x += 32) for (const y of [43, 172]) { g.beginPath(); g.moveTo(x, y + 21); g.lineTo(x + 16, y + 6); g.lineTo(x + 32, y + 21); g.lineTo(x + 16, y + 36); g.fill(); }
  }, repeat);
}

// Chef apron: cream with stylised food stains and flour dust.
export function apronTexture() {
  return canvas(256, 512, (g) => {
    g.fillStyle = '#f1e9da'; g.fillRect(0, 0, 256, 512);
    const blot = (x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, rr = r * (0.7 + Math.random() * 0.5); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); };
    blot(70, 300, 26, 'rgba(176,74,40,0.55)'); blot(180, 380, 18, 'rgba(176,74,40,0.45)'); blot(150, 220, 14, 'rgba(120,90,30,0.4)');
    blot(90, 420, 12, 'rgba(160,110,40,0.5)'); blot(200, 160, 20, 'rgba(255,255,255,0.9)');
    g.fillStyle = 'rgba(255,255,255,0.6)'; for (let i = 0; i < 300; i++) g.fillRect(Math.random() * 256, Math.random() * 512, 2, 2);
    g.strokeStyle = 'rgba(80,60,40,0.25)'; g.lineWidth = 3; g.strokeRect(40, 250, 176, 120);
  });
}

// Potato skin: warm tan with rimmed spots and a few wrinkles (matches the team's sketch).
export function potatoSkin() {
  return canvas(512, 256, (g) => {
    g.fillStyle = '#b98a5f'; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${90 + Math.random() * 60},${55 + Math.random() * 40},30,0.12)`; g.fillRect(Math.random() * 512, Math.random() * 256, 3, 3); }
    const spot = (x: number, y: number, rx: number, ry: number) => {
      g.fillStyle = '#9a6c45'; g.beginPath(); g.ellipse(x, y, rx, ry, Math.random(), 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#3a2614'; g.lineWidth = 2.5; g.stroke();
    };
    for (const [x, y, rx, ry] of [[60, 150, 14, 10], [80, 162, 6, 5], [300, 190, 18, 14], [320, 206, 5, 4], [420, 80, 12, 16], [432, 104, 7, 9], [200, 60, 8, 6], [150, 210, 10, 8]]) spot(x, y, rx, ry);
    g.strokeStyle = 'rgba(58,38,20,0.55)'; g.lineWidth = 2;
    for (const [x, y] of [[250, 120], [380, 140], [110, 100]]) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 12, y + 18, x - 4, y + 34); g.stroke(); }
  });
}

// Soft radial glow sprite (bag, exit, warning lights).
export function glowTexture() {
  const t = canvas(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    // colour fades to black as well as to transparent, so additive glows can never show a hard square edge
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(120,120,120,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
  return t;
}

// Floor warning ring for salt: red/white hazard stripes.
export function warnTexture() {
  return canvas(256, 256, (g) => {
    g.translate(128, 128);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#e63946'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 128, (i * Math.PI) / 8, ((i + 1) * Math.PI) / 8); g.fill(); }
    g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(0, 0, 108, 0, Math.PI * 2); g.fill();
  });
}
