// Keyboard state by physical key (e.code), so WASD works on any layout, plus mouse look.
// Keys that scroll the page are swallowed so the itch.io iframe never scrolls.
const SWALLOW = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'Enter', 'PageUp', 'PageDown', 'Home', 'End', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyC', 'KeyE', 'KeyX']);

export class Input {
  private held = new Set<string>();
  private pressed = new Set<string>();
  private mx = 0; private my = 0;
  private dragging = false;
  anyKey = false;
  look = false;           // true while playing: mouse moves the camera

  constructor(canvas: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (t instanceof HTMLInputElement) return;     // typing a room code
      if (SWALLOW.has(e.code) || e.code.startsWith('Control')) e.preventDefault();
      if (!e.repeat) { this.pressed.add(e.code); this.anyKey = true; }
      this.held.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());
    window.addEventListener('pointerdown', (e) => {
      window.focus(); this.anyKey = true;
      if (!this.look || e.target !== canvas) return;
      // Pointer lock where allowed; otherwise drag to look (some iframes block the lock).
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {});
      this.dragging = true;
    });
    window.addEventListener('pointerup', () => (this.dragging = false));
    window.addEventListener('mousemove', (e) => {
      if (!this.look) return;
      if (document.pointerLockElement === canvas || this.dragging) { this.mx += e.movementX; this.my += e.movementY; }
    });
  }

  down(code: string) { return this.held.has(code); }
  hit(code: string) { return this.pressed.has(code); }
  hitAny(...codes: string[]) { return codes.some((c) => this.pressed.has(c)); }
  mouse() { const m = { x: this.mx, y: this.my }; this.mx = this.my = 0; return m; }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); this.dragging = false; }
  endFrame() { this.pressed.clear(); this.anyKey = false; }
}
