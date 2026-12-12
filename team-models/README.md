# Team Potato's 3D models

Every model below was made by **Team Potato** for this game jam. Here you'll find the sources: Blender files,
build scripts, full-detail versions and previews. The lighter game-ready exports the game actually loads live in
`public/assets/` (listed in the table).

| Model | Where it is in the game | Game file | Sources here |
|---|---|---|---|
| **Potato** | Playable character | `public/assets/characters/potato/Potato_Team_Rigged.glb` | [`characters/potato/`](characters/potato/) (`potato.blend`, rigged; the earlier version is in `previous/`) |
| **Eggplant** | Playable character | `public/assets/characters/eggplant/Eggplant_Team_Toon.glb` | [`characters/eggplant/`](characters/eggplant/) (`eggplant.blend`; the earlier version is in `previous/`) |
| **Cauliflower** | Playable character | `public/assets/characters/cauliflower/Cauliflower_Team_Toon.glb` | [`characters/cauliflower/`](characters/cauliflower/) (`cauliflower.blend`; the earlier version is in `previous/`) |
| **Tatreez burlap bag** | The one escape bag (floor 2, then carried on your back) | `public/assets/models/hazards/escape_bag.glb` | [`burlap_bag/`](burlap_bag/) |
| **Golden rice** | Floor 1: the rice mounds you walk around, and loose grains | `public/assets/models/props/rice.glb` | [`rice/`](rice/) |
| **Salt** | Floor 2: salt spilled round the spice jars, and loose pinches | `public/assets/models/props/salt.glb` | [`salt/`](salt/) |
| **Salt chunks** | Floor 2: the salt that falls on you in the salt storm | `public/assets/models/hazards/salt_chunks.glb` | [`salt/`](salt/) |
| **Majlis room** | Behind the serving hatch, behind the chef | `public/assets/models/kitchen/majlis_room.glb` | [`majlis_room/`](majlis_room/) |
| **Maqluba dish** | On the majlis side table all game, and the dish revealed when the pot flips at the end | `public/assets/models/props/maqluba.glb` | [`maqluba/`](maqluba/) |
| **Cauliflower (low-poly, rigged)** | Not in the game yet: an alternative cauliflower with a simple bone rig | — | [`cauliflower-lowpoly-rig/`](cauliflower-lowpoly-rig/) |

## Previews

| | | |
|---|---|---|
| ![Potato](characters/potato/turnaround.png) | ![Eggplant](characters/eggplant/Eggplant_3D_Preview.png) | ![Cauliflower](characters/cauliflower/Maqlouba_Cauliflower_Preview.png) |
| ![Burlap bag](burlap_bag/preview.png) | ![Rice](rice/preview.png) | ![Salt](salt/preview.png) |
| ![Salt chunks](salt/chunks_preview.png) | ![Majlis room](majlis_room/preview.png) | ![Maqluba](maqluba/game_preview.png) |
| ![Low-poly cauliflower](cauliflower-lowpoly-rig/preview.png) | | |

## Rebuilding a model

The toon eggplant and cauliflower are exported with `characters/export_toon_character.py`:
`Blender -b eggplant.blend --python export_toon_character.py -- Eggplant_Team_Toon.glb`. It bakes the toon
colours into plain colours (glTF can't carry Blender's toon shader), so re-run it after changing a colour ramp.


The `build_*.py` scripts recreate each Blender scene. They clear the open scene first, so run them in a new file:
Blender → Scripting → open the script → Run. To get the game file again, export the parts named in the table
(File → Export → glTF 2.0, `.glb`). The game version of the maqluba is built by `maqluba/build_maqluba_game.py`.
