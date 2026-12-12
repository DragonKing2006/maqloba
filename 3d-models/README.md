# All 3D models in Maqlouba

Every 3D model the game uses, ready to download and open in Blender, Windows 3D Viewer, or any glTF viewer.

**See them in 3D in your browser:** [dragonking2006.github.io/maqloba/models.html](https://dragonking2006.github.io/maqloba/models.html)
(drag to turn, scroll to zoom).

![The characters](../docs/characters/characters_lineup.png)

| Folder | What's inside | Made by | Licence |
|---|---|---|---|
| [`characters/`](characters/) | Potato (bone-rigged), eggplant, cauliflower | Team Potato | Team Potato original |
| [`characters/fatty_chef_mustache.glb`](characters/fatty_chef_mustache.glb) | The chef (version 1.1) | ["Fatty Chef"](https://sketchfab.com/3d-models/fatty-chef-c6ce0d6f474d4a7da3ec39d3eca25598) by Chenchanchong, with a ["Mustache"](https://sketchfab.com/3d-models/mustache-e710efe4757c49089760d9a84d32fd7e) by Borgen; combined by Team Potato | CC-BY 4.0 (credit required) |
| [`team-props/`](team-props/) | Tatreez escape bag, maqluba dish, majlis room, golden rice, salt, falling salt chunks | Team Potato | Team Potato original |
| [`cookware/`](cookware/) | Wooden spoon, salt shaker, pots, kettle, bowls, pan, ladle, whisk… | MilkAndBanana ([Poly Pizza](https://poly.pizza/bundle/Cooking-Assets-FKGoA2lmGL)) | CC0 1.0 |
| [`kitchen/`](kitchen/) | Counters, cabinet, fridge, jars, crates, table, chair (`.gltf` + `.bin` + one shared texture) | Kay Lousberg, [KayKit Restaurant Bits](https://github.com/KayKit-Game-Assets/KayKit-Restaurant-Bits-1.0) | CC0 1.0 (see `kitchen/LICENSE.txt`) |

Version 1.0's chef isn't a model file: he is built in code ([`src/characters/Chef.ts`](../src/characters/Chef.ts)). In version 1.1
he only stands in while the chef model above loads.

These are copies of the files the game loads from `public/assets/`. The Blender sources, build scripts and
previews of the team's models are in [`team-models/`](../team-models/).
