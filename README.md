# مقلوبة — MAQLOUBA

**ONE BAG. ONE ESCAPE. ONLY ONE WINNER.** A 3D browser game by **Team Potato** (Yousef Odeh, Yara Abbadi, Shahed Alkaddoumi, Salma Deiranieh) for the **ONLY ONE** game jam.

Three vegetables wake up inside a giant pressure cooker in a Jordanian kitchen. A giant chef is making Maqlouba.
Climb three floors, grab the only escape bag, and jump through the golden ring before you're cooked.
Only the vegetable carrying the bag can escape — only one can win.

![Potato, Eggplant, Cauliflower and the Chef](docs/characters/characters_lineup.png)

| | |
|---|---|
| **Play** | [dragonking2006.github.io/maqloba](https://dragonking2006.github.io/maqloba/) |
| **Game Design Document** | [docs/Maqlouba_Game_Design_Document.pdf](docs/Maqlouba_Game_Design_Document.pdf) |
| **Characters** | [docs/characters/](docs/characters/) (potato, eggplant, cauliflower and the chef, transparent PNGs) |
| **All 3D models** | [view them in 3D online](https://dragonking2006.github.io/maqloba/models.html) · download them from [3d-models/](3d-models/) · Blender sources in [team-models/](team-models/) |
| **Music and its sources** | [docs/MUSIC.md](docs/MUSIC.md) |

## Run it

```bash
npm install
npm run dev        # game at http://localhost:5288
npm run server     # multiplayer server at ws://localhost:8790 (only needed for PLAY ONLINE)
npm run build      # production build in dist/ (typechecks client + server first)
npm run preview    # serve dist/
npm run zip        # dist/ → Maqlouba-Web.zip (index.html at the root, for itch.io)
                   # also adds launchers/ so the zip plays offline (see below)
npm run check      # headless rules check + real online check (starts its own servers)
```

Node 24+ is required (the server runs TypeScript directly).

## How to play

| Floor | Challenge | Rule |
|---|---|---|
| 1 · لا تتحرك | Don't move | Move only while the chef looks away. Moving while his eyes glow red sends you back to the start. |
| 2 · رشة ملح | Salt storm | Giant salt falls on the red circles. A hit stuns you and drops the bag. The bag spawns here. |
| 3 · المعلقة | Spoon sweep | LOW spoon: jump. HIGH spoon: crouch. A hit sends you back to floor 1. Heat never resets. |

Controls: **A/D** left-right · **W/S** in/out (on a ladder: W climbs) · **Space** jump · **Ctrl or X** crouch · **Shift** careful walk ·
**E** grab ladder · **C** steal the bag · **Esc** pause · **F** fullscreen · **R** play again (solo result screen).

The camera is a side-on 2D-style follow camera: it tracks the player left/right, scrolls up as they climb,
zooms per floor (floors above/below are darkened), and pulls back near the exit on floor 3 so the chef is in view.
A "CHEF CAM" inset shows his face while he watches or attacks your floor.

## The ONLY ONE rules (enforced by the shared Sim, and by the server online)
- One bag in the whole game; one holder at a time; never duplicated, destroyed or lost (it drops onto a floor or respawns on floor 2).
- One exit (the golden ring); only the bag holder can pass through it; the first valid escape ends the match.
- One shared heat clock (180 s). If it reaches 100 % before anyone escapes, everyone is cooked and nobody wins.
- One AI chef controls every hazard. All three vegetables have identical stats and collision size.

## Architecture

```
src/shared/   config.ts (all tuning numbers) · map.ts (analytic cooker geometry) · sim.ts (the whole match)
              protocol.ts (view snapshot + messages)   ← used by BOTH the browser and the server
src/game/     Match.ts (view → visuals/sound/HUD) · sources.ts (LocalSource = solo, NetSource = online) · CameraRig.ts
src/world/    Kitchen.ts (kitchen, stove, cooker, floors, ladders, exit) · Hazards.ts (salt, spoon, bag) · textures.ts
src/characters/ Veggie.ts (potato, eggplant GLB, cauliflower + procedural animation) · ChefModel.ts (the chef model, posed in code) · toon.ts (ink outlines)
src/audio/    AudioManager.ts (samples + synth fallbacks, spatial) · Music.ts (maqam Hijaz score) · Voice.ts (chef lines)
src/ui/       UI.ts + style.css (menus, lobby, HUD)        server/index.ts (authoritative rooms)
```

- **Single player** runs the `Sim` in the browser at a fixed 60 Hz — no server needed.
- **Online** runs the same `Sim` on the server (authoritative). Clients move their own vegetable with the same `move()`
  code and report poses at 20 Hz; the server validates them (speed, teleports, flying, ladder use) and alone decides
  hazard hits, pickups, steals, drops, escapes, heat and the winner. Hazard hits are judged ~150 ms in the past against
  each player's reported pose history, so a dodge that looked clean on your screen counts. Remote players render 100 ms
  behind with interpolation.

## Deploying

**Web build (itch.io / GitHub Pages):** set the server address, build, zip.
```bash
cp .env.example .env.production     # edit VITE_MULTIPLAYER_URL=wss://<your-server>
npm run build && npm run zip        # upload Maqlouba-Web.zip to itch.io as an HTML5 game
```
Without `VITE_MULTIPLAYER_URL` the build still plays solo; online shows "NO SERVER CONFIGURED". For testing,
any build accepts `?server=wss://host` in the page URL. Production never falls back to localhost.

**Playing the zip offline:** browsers block a game opened straight from a file (`file://`): the page shows with no
styles and the game never starts. So the zip also carries `Play on Windows.bat` (a tiny PowerShell web server, built into
Windows), `Play on Mac.command` (Python's web server) and `HOW TO PLAY.txt`, from `launcher/`. They serve the folder on
`localhost` only and open the browser. If someone still double-clicks `index.html`, the page shows how to start it instead.

**Multiplayer server:** itch.io and GitHub Pages only host static files. Deploy `server/` separately:
- Fly.io (`fly.toml` + `Dockerfile`, WebSockets supported): `flyctl launch --copy-config && flyctl deploy`.
- Render (`render.yaml`, free plan, WebSockets supported; free instances sleep when idle).
Env: `PORT`, `ALLOWED_ORIGINS` (comma list, `*.itch.zone` style wildcards), `HEAT_SECONDS`, `RECONNECT_GRACE`.
Public deployment has **not** been done (it needs the team's own Fly/Render account) — see TEST_REPORT.md.

## Team Potato's 3D models

All the team's models (characters, bag, rice, salt, majlis room, maqluba) with their Blender sources, previews and
where each one appears in the game: see [`team-models/`](team-models/).

## itch.io description

مقلوبة — MAQLOUBA
Three vegetables. One giant Jordanian chef. One escape bag.
You are trapped inside a boiling pressure cooker, and dinner is almost ready.
Freeze when the chef looks at you, dodge falling salt, steal the only escape bag, and survive the giant spoon as you climb toward freedom.
Play alone or compete against two friends in a chaotic race to escape.
Only the vegetable carrying the bag can leave. Only one can win.
Will you escape, or become Maqlouba?
Developed by Team Potato for the ONLY ONE Game Jam.

## Assets
```
public/assets/characters/   potato, eggplant, cauliflower (Team Potato GLBs), chef (Fatty Chef + moustache)
public/assets/models/       kitchen (KayKit), props (MilkAndBanana cookware), hazards (bag, wooden spoon, salt shaker), cooker (built in code)
public/assets/textures/pbr  Poly Haven / ambientCG 1k materials     public/assets/hdri   reflections
public/assets/particles/    Kenney particle atlas                    public/assets/ui     Kenney icons
public/assets/audio/        music, ambience, cooking, sfx, voice/ar-JO (team recordings go here)
public/assets/fonts/        Cairo, Changa, Baloo Bhaijaan 2, Tajawal  public/assets/branding  logo + loading key art
```
Credits and licenses: [ASSET_CREDITS.md](ASSET_CREDITS.md) (includes the list of assets that need a manual download).
Test results: [TEST_REPORT.md](TEST_REPORT.md).
