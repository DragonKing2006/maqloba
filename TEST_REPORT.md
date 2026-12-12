# MAQLOUBA — Test report (2026-12-11)

Legend: **PASS** verified · **PARTIAL** verified with limits stated · **NOT TESTED** not performed.

## Automated (re-run with `npm run check`)
`tests/sim.check.ts` — the real `Sim`, scripted inputs: **20/20 PASS**
ladder climb reaches floor 2 · moving while watched is detected / standing still is safe · low spoon hits a standing player, jumping clears it · high spoon hits a standing player, crouching clears it · spoon hit returns to floor 1 and the heat keeps going · simultaneous pickup: nearest wins, equal distance → lower seat · steal blocked during the 1.5 s protection, works in range after it, fails out of range · no bag → no escape ("YOU NEED THE BAG") · bag holder escapes and wins; nothing changes after the end · max heat → no winner · salt hit stuns and drops the bag · server rejects teleport reports · disconnect drops the bag.

`tests/online.check.ts` — starts the **real server** and connects real WebSocket clients that move with the browser's own `move()` code (plus an autopilot that freezes when watched, dodges salt circles, crouches/jumps the spoon): **22/22 PASS**
4-letter room code · bad code refused · 3 players join by code · 4th player refused (3/3) · unique vegetables · taken vegetable can't be picked · can't start before all ready · only the host can start · host starts a 3-player match · nobody joins a running match · all clients get authoritative snapshots · bag picked up online · every client sees the same result · exactly one end event · **one winner escaped through the ring after a real climb through all three floors with server-validated movement; nobody else escaped** · disconnect while carrying: the bag drops onto a floor · the other player picks up the same bag · steal (C) works online when close; ownership moves · steal protection holds (3 steals ≥ 1.5 s apart) · still exactly one bag with one valid holder · max heat: everyone cooked, no winner · room returns to the lobby for a rematch.

## In the browser (Chrome, dev build and production build)
| Check | Result |
|---|---|
| Loading screen → cinematic 3D menu (kitchen, steaming cooker, chef, vegetables peeking) | PASS |
| Character select with rendered portraits of all three vegetables — the team's potato, eggplant and cauliflower GLB models | PASS |
| Team potato / cauliflower models in game (side view, walking, idle facing camera) | PASS (potato seen in play; cauliflower seen in portrait) |
| Solo: walk floor 1 → climb ladder → take the bag on floor 2 → climb → jump through the golden ring → "YOU ESCAPED!" | PASS (driven with real key events at fixed 1/60 s steps; hazards paused for that traversal run) |
| Floor 1 warning "HE'S TURNING…", chef cam inset | PASS |
| Floor 2 salt: warning rings, falling crystals, hit → stun stars, "SALTED!", chef subtitle | PASS |
| Floor 3 high-spoon telegraph ("DUCK!"), chef hand on the stirring pole | PASS |
| Side-view follow camera: horizontal tracking, floor-based framing, other floors darkened, chef reveal near the exit | PASS |
| Max heat → "YOU BECAME MAQLOUBA!" | PASS |
| Pause (Esc) / resume | PASS (production build) |
| Online lobby UI in two tabs: create room, join by typed code, change vegetable, ready, host start, match runs, a move in one tab appears in the other | PASS (local server) |
| Production build: every asset request 200, no console errors, 4.9 MB | PASS |

## Art pass (real-world CC0 assets) — checked in the browser
| Check | Result |
|---|---|
| Menu with brushed-steel cooker (HDRI reflections), real tiles, plaster, wood, Poly Haven props, Levantine tile band | PASS |
| Floor 1 side view: character readable against the steel (inner wall darkened, rim light, contact shadow), pressure gauge on the back wall | PASS (after toning the wall down) |
| Floor 3 chef view with real props and gauge | PASS |
| Defeat finale: pot flips onto a brass tray and lifts to reveal the rice dome with the cooked vegetable | PASS |
| No console errors / all assets load | PASS |

## Asset-library integration pass — checked in the browser
| Check | Result |
|---|---|
| Chef: Poly Molly model was tried, then replaced by the built-in chef restyled to the team's key art (round rosy face, handlebar moustache, red neckerchief, toque) — seen on the menu | PASS |
| Loading screen shows the team's key art full-bleed with the progress bar | PASS |
| Golden Arabic logo on the main menu | PASS |
| Stylized KayKit kitchen (counters, sink, cabinets, fridge, jars, crates) + MilkAndBanana cookware | PASS |
| Quaternius escape bag with golden outline and glow on floor 2 | PASS |
| MilkAndBanana wooden spoon as the sweeping blade, bowl outward | PASS |
| Fonts: Baloo Bhaijaan 2 title, Changa buttons, Tajawal subtitles; Kenney icons on menu buttons | PASS |
| Recorded CC0 Arabic music (menu, gameplay) + Kenney cloth/metal-pot sounds | NOT LISTENED (loaded without errors; nobody listened in this session) |
| Rules check / online check after the pass | PASS (20/20, 22/22) |

Bugs fixed in this pass: Mixamo bone names lost their `:` in three.js (chef fell back silently); chef spine rotations accumulated every frame (folded in half); outline helper recursed into its own outline meshes (stack overflow on the bag/spoon); outline width ignored scales stored inside model nodes (spiky gold bag).

## Chef voice recordings
| Check | Result |
|---|---|
| No loading screen: the menu shows at once while models and sounds load behind it; pressing Play Solo before loading finishes shows LOADING… and continues by itself (1.8 s in the test) | PASS |
| All 33 chef voice recordings load and decode in the browser; every chef moment plays a recording (browser voice used 0 times) | PASS |
| New chef lines fire at their moments: "وين رايح؟" when a vegetable climbs a floor, "رجّع الكيس!" when the bag carrier reaches floor 3, "وينك؟" when a floor-1 watch ends with nobody caught | PASS |
| Listening to the mix with the music | NOT TESTED (no one listened in this session) |

## Fixed during testing
Camera stuck against the wall at spawn · yaw fallback bug (`atan2 = 0` treated as missing) · walking back into a ladder hole after climbing (guard rails added) · HUD portrait clash (`.me` class) · floor-shade overlay covering the whole screen when a point was behind the camera · salt crystals spawning at camera height · salt aimed at every player every volley (rebalanced: one aimed crystal per volley) · cauliflower model rendered dark (glTF default metallic material → matte) and its face hidden by a too-thick outline.

## NOT TESTED / limits
- **Listening to the audio**: sounds are triggered without console errors, but nobody listened to the mix in this session. Volume sliders are wired to the gain buses (code path only).
- **Human real-time play at full speed** (keyboard + reaction timing, difficulty balance): needs Team Potato playtesting. Timings are in `src/shared/config.ts`.
- **Frame rate**: not measured after the art pass either (HDRI env, 1k PBR maps, grade pass add GPU cost); (the test browser ran as a background pane). Low/high graphics settings exist; not profiled.
- **Reconnect after a page reload mid-match**: implemented (20 s grace, token), not tested.
- **Public online play**: the server was NOT deployed (needs the team's Fly.io/Render account). Only localhost multiplayer was tested. Do not claim public multiplayer works until it is deployed and tested remotely.
- Fullscreen, Windows Ctrl+W crouch caveat, Safari/Firefox, mobile: not tested (no touch controls).

## Known gaps vs. the brief
- Poly Molly chef, Kenney kits from kenney.nl, itch.io-only packs: not obtained (see ASSET_CREDITS.md). Procedural replacements used.
- No AI bots in single player (solo = you vs. the chef and the heat).
