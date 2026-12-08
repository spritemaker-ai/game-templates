# SpriteMaker Game Templates

**Your coding agent can code. Now give it an art department.**

Open-source, zero-dependency game templates whose sprites, sprite sheets, parallax environments, UI icons, music, and sound effects were all generated with **[SpriteMaker](https://spritemaker.ai)** — either in the studio or directly from your AI coding agent over MCP.

[**Play the live demo →**](https://spritemaker.ai) · [**Start free (30 free credits)**](https://spritemaker.ai/register) · [**Docs & MCP setup**](https://spritemaker.ai/docs)

---

## Templates

### [`playground/`](./playground) — Swappable-Asset Endless Side-Scroller

The live playable game on the [spritemaker.ai](https://spritemaker.ai) homepage. Swap **any** character, enemy pack, 4-layer parallax world, locomotion animation, music loop, or SFX pack mid-run without touching game physics.

- **Zero dependencies, no build step** — pure ES modules + HTML5 Canvas running a **240Hz** fixed-timestep loop.
- **6 complete art styles included** — Pixel art, Cyberpunk, Dark fantasy, Hand-drawn, 3D clay, and Cel-shaded Anime.
- **Full animation sets** — 6-frame run & hop cycles, 3-hit rotating attack combos, mid-air double-jump flips, death collapses, and ground + flying enemy variations.
- **4-layer parallax + themed HUD UI** — sky, midground, walkable ground, foreground parallax strips, plus style-matched life hearts and attack badges.
- **Data-driven** — add a new character, enemy, or entire art style by adding files + an entry in `packs/manifest.json`.

#### Quick start

```bash
git clone https://github.com/spritemaker-ai/game-templates.git
cd game-templates/playground
npx serve .
# Open http://localhost:3000
```

**Controls:** `Space` / `↑` / `W` (or tap) to jump & double-jump · `X` / `F` / `J` to chain 3-hit attacks · `P` / `Esc` to pause & inspect styles.

---

## Build your own style with an AI agent (MCP)

Connect **[SpriteMaker](https://spritemaker.ai)** to **Claude Code**, **Cursor**, **Codex**, **claude.ai**, or **ChatGPT** via MCP (**Settings → Connect an AI agent** in SpriteMaker), then ask your agent to extend this repo:

> Using SpriteMaker, create a new style pack for `playground/` called "Watercolor Jungle": generate a hero portrait plus 6-frame run, hop, 3-attack combo, double-jump, and death sprite sheets, 2 ground enemies + 1 flying enemy, 4-layer parallax backgrounds, a collectible pickup, life heart & attack UI icons, and a 30-second music loop. Export them into `playground/packs/watercolor-jungle/` and register the style in `playground/packs/manifest.json`.

See [`playground/README.md`](./playground/README.md) for the full manifest schema, embedding API, and MCP tool mapping.

---

## License

Code is **MIT-licensed** (see [`LICENSE`](./LICENSE)). Sample asset packs were generated with [SpriteMaker](https://spritemaker.ai) (sound effects powered by Stability AI's Stable Audio Open).
