import { Game } from './core/Game';

// Load the bundled Cairo font first: canvas-drawn Arabic signs and textures need it before they render.
async function boot() {
  // Arabic-capable fonts (all SIL OFL, bundled locally): Cairo body, Changa headings and buttons,
  // Baloo Bhaijaan 2 for the مقلوبة title, Tajawal for the chef's subtitles.
  const faces = [
    new FontFace('Cairo', 'url(./assets/fonts/Cairo.ttf)', { weight: '200 1000' }),
    new FontFace('Changa', 'url(./assets/fonts/Changa.ttf)', { weight: '200 800' }),
    new FontFace('Baloo Bhaijaan 2', 'url(./assets/fonts/BalooBhaijaan2.ttf)', { weight: '400 800' }),
    new FontFace('Tajawal', 'url(./assets/fonts/Tajawal-Black.ttf)', { weight: '900' }),
    new FontFace('Tajawal', 'url(./assets/fonts/Tajawal-Bold.ttf)', { weight: '700' }),
  ];
  await Promise.all(faces.map((f) => f.load().then((l) => document.fonts.add(l)).catch(() => { /* system font fallback */ })));
  new Game(document.getElementById('game')!);
}
void boot();
