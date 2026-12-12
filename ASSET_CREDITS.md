# MAQLOUBA — Asset credits and licenses

Total asset budget: **$0**. Every runtime file is bundled locally (nothing is hotlinked). Free editions only; no purchases, no logins.
Licences were read on each source page; "free" was never assumed to mean "unrestricted".

## Team Potato (original)
Developers: **Yousef Odeh, Yara Abbadi, Shahed Alkaddoumi, Salma Deiranieh**.

| Asset | Local file | Usage |
|---|---|---|
| Potato | `characters/potato/Maqlouba_Potato_Game.glb` | Playable. Named parts re-hung on pivots for procedural animation; ink outline; cooking tint. HD source kept in `dev-assets/` (not shipped). |
| Eggplant | `characters/eggplant/Eggplant_Game_ColorFixed.glb` | Playable. Same treatment; painted face + blink lid. HD source in `dev-assets/`. |
| Cauliflower | `characters/cauliflower/Maqlouba_Cauliflower_Game.glb` | Playable. Same treatment; heavy upper lids droop to blink; default metallic material set to matte. HD source in `dev-assets/`. |
| Golden Arabic مقلوبة logo | `branding/maqlouba_logo.png` (original: `references/maqlouba_logo_original.webp`) | Primary branding on the loading screen and main menu. Background cut out (edge flood-fill), resized to 1000 px. |
| Key art (loading screen) | `branding/loading_keyart.webp` (original: `references/loading_keyart_original.webp`) | Full-bleed loading screen. Team-supplied; it appears to be AI-generated — check the jam's AI rules. It includes a framed portrait resembling a real person (the King of Jordan): per the original brief, confirm the team is happy to use that likeness. |
| Chef voice (Jordanian Arabic) | `audio/voice/ar-JO/*.m4a` (all 30 lines, listed in `lines.json`) | Recorded by Team Potato. Every chef line plays the team's recording (levelled; subtitled). The browser voice is only a fallback if a file fails to load. |
| Majlis room (behind the kitchen hatch) | `models/kitchen/majlis_room.glb` (source: `majlis_room.blend`, preview `references/majlis_room_preview.png`) | Team Potato's low-poly Blender scene. Exported to GLB with Blender 4 (lights/camera dropped, 331 objects merged into one: 22 materials, 5.5k triangles), scaled ×14 and lit by two warm in-game lights. |
| Sketches / previews | `references/*.png` | Modelling references (not shipped). |
| Map layout, three-floor cooker, game design | — | Team Potato. |

## Built in code for Maqlouba
Pressure cooker shell + hollow three-floor interior, steamer plates, ladders, rails, exit ledge and golden ring, stove and flames,
pressure gauges (Arabic numerals), maqlouba rice dome + serving tray (defeat finale), spice bowls, salt crystals and warning rings,
Jordanian flag (drawn from its geometry), Arabic signs, Levantine tile band, inline SVG HUD icons, the maqam Hijaz procedural score,
synthesized sound effects, the giant AI chef (restyled to match the team's key art: round rosy face, handlebar moustache, red neckerchief, puffy toque), fallback potato/cauliflower (used only if a model fails to load).

**AI-assisted production disclosure:** code, procedural models, textures, the procedural score and synth sounds were written with an
AI coding assistant (Anthropic Claude) under Team Potato's direction. No AI image/audio generator produced shipped assets, and no
third-party asset was used to train or fine-tune AI. Check the ONLY ONE jam's AI rules before submitting.

## Third-party assets (shipped)
| Asset | Creator | Source | Licence | Local files | Usage / changes |
|---|---|---|---|---|---|
| KayKit Restaurant Bits 1.0 | Kay Lousberg | https://github.com/KayKit-Game-Assets/KayKit-Restaurant-Bits-1.0 | CC0 1.0 | `models/kitchen/*.gltf/.bin`, `restaurantbits_texture.png`, `LICENSE.txt` | Counters (backsplash, sink), cabinets, fridge, paper-towel shelf, dish rack, jars, crates, table, chair, big pot, plate. Scaled ×12–18. |
| Cooking Assets (wooden spoon, salt shaker, stock pot, Dutch oven, kettle, mortar & pestle, rolling pin, mixing/serving bowls, frying pan, ladle, ceramic pot, whisk) | MilkAndBanana | https://poly.pizza/bundle/Cooking-Assets-FKGoA2lmGL | CC0 1.0 | `models/props/*.glb`, `models/hazards/wooden_spoon.glb`, `models/hazards/salt_shaker.glb` | Counter cookware; the giant stirring-spoon blade; the chef's salt shaker. Fitted by bounding box; outlined. |
| Bags | Quaternius | https://poly.pizza/m/gzvyAQ797z | CC0 1.0 | `models/hazards/escape_bag.glb` | The one escape bag: burlap tint, golden outline, glow, float, sparkles. |
| HDRI "warm_restaurant" (1k) | Poly Haven | https://polyhaven.com/a/warm_restaurant | CC0 1.0 | `hdri/warm_restaurant_1k.hdr` | Reflections only. |
| Brushed steel Metal012 (1k) | ambientCG | https://ambientcg.com/view?id=Metal012 | CC0 1.0 | `textures/pbr/steel_Metal012_*` | Cooker walls, rim, steamer plates, lid. |
| square_tiled_wall, floor_tiles_06, plastered_wall, fine_grained_wood, hessian_380 (1k) | Poly Haven | https://polyhaven.com/textures | CC0 1.0 | `textures/pbr/*` | Wall tiles, floor, plaster walls/ceiling, wood; hessian for the fallback sack. |
| Particle Pack | Kenney | https://kenney.nl/assets/particle-pack (OpenGameArt mirror) | CC0 1.0 | `particles/particle_atlas.png` (+LICENSE) | Steam, smoke, sparkles, flames, salt dust. |
| Game Icons | Kenney | https://opengameart.org/content/game-icons | CC0 1.0 | `ui/icons/*.png` (+LICENSE) | Menu button icons. |
| RPG Audio (metal pots, cloth, footsteps, creak) | Kenney | https://opengameart.org/content/50-rpg-sound-effects | CC0 1.0 | `audio/sfx/kenney/*.m4a`, `audio/sfx/footsteps/*` | Salt/spoon metal impacts, bag cloth sounds, footsteps. |
| Music Jingles (STEEL00, SAX06 + earlier set) | Kenney | https://opengameart.org/content/85-short-music-jingles | CC0 1.0 | `audio/sfx/kenney/jingle_*.m4a`, `audio/sfx/victory/*`, `audio/sfx/failure/*` | Match start, bag pickup, victory/defeat stingers. |
| Interface Sounds | Kenney | https://opengameart.org/content/interface-sounds | CC0 1.0 | `audio/sfx/ui/*` | Menu sounds. |
| "Desert theme" (caravan) | yd | https://opengameart.org/content/desert-theme | CC0 1.0 | `audio/music/caravan.m4a` | Gameplay music (speeds up with the heat). |
| "DesertMystic — dynastic Egyptian theme" | PolygonDan | https://opengameart.org/content/desertmystic-dynastic-egyptian-theme-cc0 | CC0 1.0 | `audio/music/desert_mystic.m4a` | Menu music. |
| Cooking / boiling / fire / bubbles / impact clips | TinyWorlds, AntumDeluge, BMacZero, rubberduck | OpenGameArt (see `audio/CREDITS.txt`) | CC0 1.0 | `audio/cooking/*`, `audio/sfx/interactions/*` | Boiling-oil bed, stove fire, bubbles, clangs. |
| "Kitchen Ambience, SFX" (fast chops excerpt) | DavidW | https://opengameart.org/content/kitchen-ambience-sfx | **CC-BY 3.0 — attribution required** | `audio/cooking/chops_fast.m4a` | Credited here and in-game. |
| Cairo, Changa, Baloo Bhaijaan 2, Tajawal | Google Fonts authors | https://github.com/google/fonts (ofl/…) | SIL OFL 1.1 | `fonts/*.ttf` + `*-OFL.txt` | Body / headings & buttons / مقلوبة title / chef subtitles. |

All audio was converted to AAC `.m4a` with macOS `afconvert` (no other edits). The procedural music and synth SFX are original.

## Downloaded but not used
KernelCAD "Chef NPC" (CC0) and Poly Molly "Baker" (Poly Molly Free License): tried; replaced by the built-in chef restyled to match the team's key art (Poly Molly's blocky style did not match). Neither file is shipped.
Poly Haven photoscanned props: replaced by stylized KayKit/MilkAndBanana props to keep one visual style.
Kenney UI Pack: only blue/green/grey/red/yellow skins exist; the custom kitchen-themed UI was kept and Kenney game icons used instead.

## Requested but NOT obtained — manual download needed (nothing was invented in their place)
| Asset | Why not | Manual URL | Destination if added |
|---|---|---|---|
| Tiny Treats — Charming Kitchen; Cozy Kitchen Bits; Low Poly Kitchen Vol. 2; Low Poly Kitchen Kit Free Sampler; Quaternius Fantasy Props MegaKit | itch.io downloads need an in-browser session; not automated | the itch.io pages in the brief | `public/assets/models/kitchen/` or `props/` |
| MorphCore Cooking Sound Library (Light); Outta This World "Free Kitchen Sounds" | itch.io session download | the itch.io pages in the brief | `public/assets/audio/cooking/` |
| Kenney Food Kit, Platformer Kit, Impact Sounds, Foley Sounds, Music Loops, UI Pack RPG Expansion, Fantasy UI Borders | kenney.nl's download endpoint returns 403 to scripts; not found on OpenGameArt | https://kenney.nl/assets/… ("Continue without donating") | `models/props/`, `audio/sfx/`, `audio/music/`, `ui/` |
| Pixabay sound effects / music | Cloudflare challenge (HTTP 403); each item's licence must be checked individually | https://pixabay.com/sound-effects/ | `audio/cooking/`, `audio/sfx/`, `audio/music/` |
| Freesound | Needs an account | https://freesound.org/ | `audio/sfx/` |
| Grab3D pressure cooker | The playable cooker must be hollow, so it is modelled in code | https://grab3d.com/models/food/pressure-cooker/ | `models/cooker/` (exterior decoration only) |
