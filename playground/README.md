# SpriteMaker Playground

A tiny endless side-scroller where **every asset is swappable**: the
character, the enemy pack, the 4-layer parallax world, the animation, the
music, the sound effects, and the HUD icons. It's the live game on the
[SpriteMaker](https://spritemaker.ai) homepage, and every image and sound in
its 6 shipped styles (**Pixel art**, **Cyberpunk**, **Dark fantasy**,
**Hand-drawn**, **3D clay**, and **Anime**) was made with SpriteMaker.

[**Play live on spritemaker.ai →**](https://spritemaker.ai) · [**Start free (30 free credits)**](https://spritemaker.ai/register) · [**Connect your AI agent (MCP)**](https://spritemaker.ai/docs)

- No dependencies, no build step: plain ES modules and an HTML5 canvas running
  a **240Hz** fixed-timestep simulation loop.
- Mechanics are separate from assets. `engine.js` is a pure step function in
  logical units, so swapping a pack mid-run can't change how the game plays.
- Packs are described by one `manifest.json`. Adding a character or a whole
  new style is a data change, not a code change.
- Jump & double-jump with `Space`, `↑` or `W` (or tap the game); chain 3-hit
  attacks with `X`, `F` or `J` (or a touch button wired to `game.attack()`);
  pause anytime with `P` / `Esc` to inspect styles without dying.

## Run it

```bash
npx serve .          # any static server works
# open http://localhost:3000
```

`index.html` is a minimal page with style buttons, a select per asset,
**Remix everything** and a sound toggle. The SpriteMaker homepage uses the
same modules with its own UI.

## Layout

| File                       | What it does                                                                                                                           |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `src/engine.js`            | Game rules: running, double jump, 3-hit attack chaining, ground & flying enemies, stomping, pickups, lives, death state. Pure, seeded. |
| `src/manifest.js`          | Manifest schema, validation, style presets, remix, selection → assets.                                                                 |
| `src/renderer.js`          | Draws a game state with any loaded skin: 4-layer parallax (sky, midground, ground, foreground), crisp pixel mode, sprites.             |
| `src/assets.js`            | Lazy image loading: a pack downloads only when something picks it.                                                                     |
| `src/audio.js`             | Music and SFX. Silent until the player turns sound on; music crossfades.                                                               |
| `src/game.js`              | The 240Hz controller you embed: `createPlayground({ canvas, manifestUrl })` with `playAgain()` and live redraw while paused.           |
| `tools/build-packs.mjs`    | Turns SpriteMaker downloads into packs (cuts sheets into strips, trims, WebP).                                                         |
| `production-manifest.json` | Every prompt and model used to make the shipped packs.                                                                                 |

## The manifest

One list per swappable axis. A **style** is just a preset that picks one
entry per axis, so any combination is valid.

```jsonc
{
  "version": 1,
  "defaultStyle": "pixel",
  "animations": [
    { "id": "run", "name": "Run" },
    { "id": "hop", "name": "Hop" },
  ],
  "characters": [
    {
      "id": "pixel-hero",
      "name": "Fox adventurer",
      "style": "pixel",
      "portrait": { "src": "pixel/hero.webp", "width": 180, "height": 256 },
      // every character has every animation id: a horizontal strip, feet on the bottom edge
      "animations": {
        "run": {
          "src": "pixel/hero-run.webp",
          "frames": 6,
          "frameWidth": 120,
          "frameHeight": 160,
          "fps": 12,
        },
        "hop": {
          "src": "pixel/hero-hop.webp",
          "frames": 6,
          "frameWidth": 118,
          "frameHeight": 160,
          "fps": 10,
        },
      },
      // played once across each swing
      "attack": {
        "src": "pixel/hero-attack.webp",
        "frames": 6,
        "frameWidth": 150,
        "frameHeight": 160,
        "fps": 14,
      },
    },
  ],
  "enemies": [
    {
      "id": "pixel-enemy",
      "name": "Slime",
      "style": "pixel",
      "walk": {
        /* strip */
      },
      // looped while the enemy closes in on the hero
      "attack": {
        /* strip */
      },
    },
  ],
  "worlds": [
    {
      "id": "pixel-world",
      "name": "Sunny meadow",
      "style": "pixel",
      "sky": {
        /* image */
      },
      "ground": {
        /* image, top edge = walk line */
      },
      "pickup": {
        /* image */
      },
    },
  ],
  "music": [
    {
      "id": "pixel-music",
      "name": "Chiptune",
      "style": "pixel",
      "track": { "src": "pixel/music.mp3" },
    },
  ],
  "sfx": [
    {
      "id": "retro",
      "name": "Retro blips",
      "jump": { "src": "…" },
      "attack": { "src": "…" },
      "pickup": { "src": "…" },
      "hit": { "src": "…" },
    },
  ],
  "styles": [
    {
      "id": "pixel",
      "name": "Pixel art",
      "picks": {
        "character": "pixel-hero",
        "enemy": "pixel-enemy",
        "world": "pixel-world",
        "animation": "run",
        "music": "pixel-music",
        "sfx": "retro",
      },
    },
  ],
}
```

Any asset may carry `"source": { "prompt": "…", "model": "…", "style": "…" }`,
which the homepage shows under "See the prompts behind this mix".

### How the packs were prompted

Each style is its own SpriteMaker project, and the style lives in that
project's settings (prompt prefix and suffix), so every prompt describes only
the subject, for example `An original game hero: a small fox adventurer with
a green scarf and a tiny satchel, full body, side view facing right,
standing`. SpriteMaker composes the project style around it for every image
and sprite sheet. Prompts say what should be there, never what shouldn't.
`production-manifest.json` lists each project's style and every prompt.

## Embed it

```js
import { createPlayground } from './src/game.js';

const game = await createPlayground({
  canvas: document.querySelector('canvas'), // give it tabindex="0" for keyboard play
  manifestUrl: '/packs/manifest.json',
  onTick: (state) => updateHud(state), // score, best, lives, phase
});
game.start();

await game.applyStyle('cyberpunk'); // swap every axis
await game.select({ music: 'clay-music' }); // swap one axis
await game.remix(); // random everything; the run goes on
game.attack(); // same as X / F / J; wire a touch button to it
game.setSoundEnabled(true); // call from a click (autoplay rules)
game.pause(); // offscreen or hidden tab
```

## Make your own pack with SpriteMaker's MCP connector

Connect SpriteMaker to your AI agent (Claude, ChatGPT, Cursor and others; see
**Settings → Connect an AI agent** in SpriteMaker) and ask it to build a pack.
The connector's tools map onto the manifest one to one:

| Manifest entry                    | MCP tool                                                                                                                             |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| character portrait, enemy, pickup | `generate_image` with `category: character / enemy / item` and `transparentBackground: true`                                         |
| character animations              | `generate_image` with `spriteSheet: { type: "character", animation: "run_cycle", frames: 6 }` and the portrait as `referenceAssetId` |
| character attack                  | the same, with `animation: "attack_sequence"`                                                                                        |
| enemy walk and attack             | `generate_image` with `spriteSheet: { type: "enemy", animation: "patrol_walk" or "attack_sequence", frames: 4 }`                     |
| sky and ground                    | `generate_image` with `category: stage` and `aspectRatio: "16:9"` (ground with a transparent background)                             |
| music                             | `generate_music`                                                                                                                     |
| sound effects                     | `generate_sfx`                                                                                                                       |
| download everything               | `export_package` (engine `generic`), or `get_asset` for one file                                                                     |

First create a project for the new style in SpriteMaker and put the style in
its settings (prompt prefix and suffix, e.g. "loose watercolor painting" /
"soft bleeding washes, visible paper grain"). Then ask your agent:

> Using SpriteMaker, in my "Watercolor jungle" project, make a new Playground
> style: a monkey explorer (portrait plus 6-frame run, hop and attack sheets),
> a beetle enemy with 4-frame walk and attack sheets, a jungle sky, a mossy
> ground strip and a fruit pickup, plus a 30-second marimba loop. Describe
> only the subjects; the project carries the style. Download each result
> into `packs/watercolor-jungle/`, cut the sheets into single-row strips, and
> add the style to `packs/manifest.json` following the existing entries.

`tools/build-packs.mjs` is how the shipped packs were made, and a reference
for that last step: it reads a folder of SpriteMaker downloads plus a
`log.json` naming which file is which item (`{ "items": { "<id>": { "status":
"ok", "file": "…" } } }`), cuts each sheet into a strip with the feet on the
bottom edge, trims the ground so its top edge is the walk line, and writes
WebP, MP3 and the manifest with the prompts as provenance. It needs `sharp`
and `ffmpeg`.

## Licence

The code is MIT (see `LICENSE`). The sample packs were generated with
SpriteMaker for this template; the sound effects were made with Stable Audio
Open (powered by Stability AI).
