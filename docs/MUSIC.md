# Maqlouba: music and where it comes from

| When you hear it | Track | Made by | Source | Licence | File |
|---|---|---|---|---|---|
| Main menu | "DesertMystic — dynastic Egyptian theme" | PolygonDan | [OpenGameArt](https://opengameart.org/content/desertmystic-dynastic-egyptian-theme-cc0) | CC0 1.0 (public domain) | `public/assets/audio/music/desert_mystic.m4a` |
| During a match (gets faster as the pot heats up) | "Desert theme" | yd | [OpenGameArt](https://opengameart.org/content/desert-theme) | CC0 1.0 (public domain) | `public/assets/audio/music/caravan.m4a` |
| The last stretch before the pot boils | "(Cinematic) Arabian Princess" (2019): kanjira and djembe, strings, and the composer's own voice | Clement Panchout ([clementpanchout.com](http://www.clementpanchout.com/)) | [OpenGameArt](https://opengameart.org/content/cinematic-arabian-princess) | CC-BY 4.0 (credit required: "Clement Panchout") | `public/assets/audio/music/arabian_princess.m4a` |
| Match start and bag pickup jingles | Music Jingles (STEEL00, SAX06) | Kenney | [OpenGameArt](https://opengameart.org/content/85-short-music-jingles) | CC0 1.0 (public domain) | `public/assets/audio/sfx/kenney/jingle_start.m4a`, `jingle_bag.m4a` |
| Escape, win and success stingers | Music Jingles | Kenney | [OpenGameArt](https://opengameart.org/content/85-short-music-jingles) | CC0 1.0 (public domain) | `public/assets/audio/sfx/victory/*.m4a` |
| Defeat, lose and wrong-move stingers | Music Jingles | Kenney | [OpenGameArt](https://opengameart.org/content/85-short-music-jingles) | CC0 1.0 (public domain) | `public/assets/audio/sfx/failure/*.m4a` |

All the music above was made by people. If a music file can't load, the game falls back to a simple Hijaz
score generated in code ([`src/audio/Music.ts`](../src/audio/Music.ts)), so there is always music.

The recorded tracks were only converted to AAC `.m4a` with macOS `afconvert`; nothing else was changed. Every
other sound (sound effects, ambience, the chef's voice) is listed in [`ASSET_CREDITS.md`](../ASSET_CREDITS.md).
