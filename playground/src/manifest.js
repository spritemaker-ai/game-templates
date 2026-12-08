/**
 * SpriteMaker Playground — the asset manifest.
 *
 * One list per swappable axis (characters, enemies, worlds, animations,
 * music, sfx). A style is only a preset that picks one entry per axis, so
 * adding a style or a single asset never multiplies the asset count, and any
 * combination is valid: every character carries every animation id.
 *
 * Paths in the manifest are relative to the manifest's own URL.
 */

/** The swappable axes, in the order the UI lists them. */
export const AXES = /** @type {const} */ ([
  'character',
  'enemy',
  'world',
  'animation',
  'music',
  'sfx',
]);

/**
 * @typedef {Object} Provenance  How SpriteMaker made the asset.
 * @property {string} [prompt]
 * @property {string} [model]
 * @property {string} [style]  the project style settings the prompt ran under
 */

/**
 * @typedef {Object} SheetRef  A horizontal strip of equally sized frames, feet on the bottom edge.
 * @property {string} src
 * @property {number} frames
 * @property {number} frameWidth
 * @property {number} frameHeight
 * @property {number} fps
 * @property {Provenance} [source]
 */

/**
 * @typedef {Object} ImageRef
 * @property {string} src
 * @property {number} width
 * @property {number} height
 * @property {Provenance} [source]
 */

/**
 * @typedef {Object} Character
 * @property {string} id
 * @property {string} name
 * @property {string} style
 * @property {ImageRef} portrait
 * @property {Record<string, SheetRef>} animations  locomotion, keyed by animation id
 * @property {SheetRef} attack  played once per swing
 * @property {SheetRef[]} [attacks]  rotating combo of attack strips (falls back to [attack])
 * @property {SheetRef} [doubleJump]  played once on the second mid-air jump
 * @property {SheetRef} [death]  played once on game over
 */

/**
 * @typedef {Object} EnemyVariant
 * @property {string} id
 * @property {string} name
 * @property {boolean} [flying]
 * @property {SheetRef} walk
 * @property {SheetRef} [attack]
 */

/**
 * @typedef {Object} Enemy
 * @property {string} id
 * @property {string} name
 * @property {string} style
 * @property {SheetRef} walk
 * @property {SheetRef} attack  looped while closing in on the hero
 * @property {EnemyVariant[]} [variants]  additional ground/flying enemy variations
 */

/**
 * @typedef {Object} World
 * @property {string} id
 * @property {string} name
 * @property {string} style
 * @property {ImageRef} sky
 * @property {ImageRef} [midground]  optional transparent parallax layer between sky and ground
 * @property {ImageRef} ground   cropped to the terrain; its top edge is the walkable line
 * @property {ImageRef} [foreground]  optional close-up parallax strip along the bottom edge
 * @property {ImageRef} pickup
 * @property {{ heart: ImageRef, attack: ImageRef }} [ui]  optional themed HUD icons
 */

/**
 * @typedef {Object} AudioRef
 * @property {string} src
 * @property {Provenance} [source]
 */

/**
 * @typedef {Object} Music
 * @property {string} id
 * @property {string} name
 * @property {string} style
 * @property {AudioRef} track
 */

/**
 * @typedef {Object} SfxPack
 * @property {string} id
 * @property {string} name
 * @property {AudioRef} jump
 * @property {AudioRef} pickup
 * @property {AudioRef} attack
 * @property {AudioRef} hit
 */

/**
 * @typedef {Object} Style
 * @property {string} id
 * @property {string} name
 * @property {Selection} picks
 */

/**
 * @typedef {Object} Selection  One id per axis.
 * @property {string} character
 * @property {string} enemy
 * @property {string} world
 * @property {string} animation
 * @property {string} music
 * @property {string} sfx
 */

/**
 * @typedef {Object} PlaygroundManifest
 * @property {1} version
 * @property {string} defaultStyle
 * @property {Style[]} styles
 * @property {{ id: string, name: string }[]} animations
 * @property {Character[]} characters
 * @property {Enemy[]} enemies
 * @property {World[]} worlds
 * @property {Music[]} music
 * @property {SfxPack[]} sfx
 */

/** The sound slots every SFX pack fills. */
export const SFX_SLOTS = /** @type {const} */ ([
  'jump',
  'attack',
  'pickup',
  'hit',
]);

/** Axis → manifest list. */
const LIST_OF = {
  character: 'characters',
  enemy: 'enemies',
  world: 'worlds',
  animation: 'animations',
  music: 'music',
  sfx: 'sfx',
};

/**
 * The entries one axis can choose from.
 *
 * @param {PlaygroundManifest} manifest
 * @param {typeof AXES[number]} axis
 * @returns {{ id: string, name: string, style?: string }[]}
 */
export function optionsFor(manifest, axis) {
  return manifest[LIST_OF[axis]];
}

/**
 * Check a manifest's shape and cross-references. Throws on the first problem
 * so a broken pack fails loudly at load, never mid-run.
 *
 * @param {unknown} raw
 * @returns {PlaygroundManifest}
 */
export function validateManifest(raw) {
  const m = /** @type {PlaygroundManifest} */ (raw);
  if (!m || m.version !== 1) throw new Error('manifest: version must be 1');
  for (const axis of AXES) {
    const list = m[LIST_OF[axis]];
    if (!Array.isArray(list) || list.length === 0)
      throw new Error(`manifest: ${LIST_OF[axis]} must be a non-empty list`);
    const ids = new Set();
    for (const entry of list) {
      if (!entry || typeof entry.id !== 'string' || ids.has(entry.id))
        throw new Error(
          `manifest: ${LIST_OF[axis]} has a missing or duplicate id`
        );
      ids.add(entry.id);
    }
  }
  for (const c of m.characters) {
    for (const a of m.animations) {
      if (!c.animations?.[a.id])
        throw new Error(`manifest: character ${c.id} lacks animation ${a.id}`);
    }
    if (!c.attack?.src)
      throw new Error(`manifest: character ${c.id} lacks an attack sheet`);
  }
  for (const e of m.enemies) {
    if (!e.walk?.src || !e.attack?.src)
      throw new Error(`manifest: enemy ${e.id} needs walk and attack sheets`);
  }
  for (const pack of m.sfx) {
    for (const slot of SFX_SLOTS) {
      if (!pack[slot]?.src)
        throw new Error(`manifest: sfx ${pack.id} lacks ${slot}`);
    }
  }
  if (!Array.isArray(m.styles) || m.styles.length === 0)
    throw new Error('manifest: styles must be a non-empty list');
  for (const s of m.styles) {
    for (const axis of AXES) {
      if (!findEntry(m, axis, s.picks?.[axis]))
        throw new Error(`manifest: style ${s.id} picks unknown ${axis}`);
    }
  }
  if (!m.styles.some((s) => s.id === m.defaultStyle))
    throw new Error('manifest: defaultStyle is not a style');
  return m;
}

/**
 * @param {PlaygroundManifest} manifest
 * @param {typeof AXES[number]} axis
 * @param {string | undefined} id
 */
export function findEntry(manifest, axis, id) {
  return optionsFor(manifest, axis).find((e) => e.id === id);
}

/**
 * The selection a style preset stands for.
 *
 * @param {PlaygroundManifest} manifest
 * @param {string} styleId
 * @returns {Selection}
 */
export function styleSelection(manifest, styleId) {
  const style = manifest.styles.find((s) => s.id === styleId);
  if (!style) throw new Error(`unknown style ${styleId}`);
  return { ...style.picks };
}

/**
 * The style a selection matches exactly, or null for a remix.
 *
 * @param {PlaygroundManifest} manifest
 * @param {Selection} selection
 * @returns {string | null}
 */
export function matchingStyle(manifest, selection) {
  const hit = manifest.styles.find((s) =>
    AXES.every((axis) => s.picks[axis] === selection[axis])
  );
  return hit ? hit.id : null;
}

/**
 * "Remix everything": a random pick on every axis, changing at least one.
 *
 * @param {PlaygroundManifest} manifest
 * @param {Selection} current
 * @param {() => number} [rng]
 * @returns {Selection}
 */
export function randomSelection(manifest, current, rng = Math.random) {
  for (let attempt = 0; attempt < 8; attempt++) {
    /** @type {Selection} */
    const next = /** @type {any} */ ({});
    for (const axis of AXES) {
      const list = optionsFor(manifest, axis);
      next[axis] = list[Math.floor(rng() * list.length)].id;
    }
    if (AXES.some((axis) => next[axis] !== current[axis])) return next;
  }
  // Every axis rolled the same as before eight times: step the character instead.
  const chars = manifest.characters;
  const i = chars.findIndex((c) => c.id === current.character);
  return { ...current, character: chars[(i + 1) % chars.length].id };
}

/**
 * The assets a selection needs, resolved against the manifest.
 *
 * @param {PlaygroundManifest} manifest
 * @param {Selection} selection
 */
export function resolveSelection(manifest, selection) {
  const character = /** @type {Character} */ (
    findEntry(manifest, 'character', selection.character)
  );
  const enemy = /** @type {Enemy} */ (
    findEntry(manifest, 'enemy', selection.enemy)
  );
  const world = /** @type {World} */ (
    findEntry(manifest, 'world', selection.world)
  );
  const music = /** @type {Music} */ (
    findEntry(manifest, 'music', selection.music)
  );
  const sfx = /** @type {SfxPack} */ (
    findEntry(manifest, 'sfx', selection.sfx)
  );
  if (
    !character ||
    !enemy ||
    !world ||
    !music ||
    !sfx ||
    !findEntry(manifest, 'animation', selection.animation)
  )
    throw new Error('selection names an asset the manifest does not have');
  const heroAttacks =
    character.attacks && character.attacks.length > 0
      ? character.attacks
      : [character.attack];
  return {
    character,
    hero: character.animations[selection.animation],
    heroAttack: character.attack,
    heroAttacks,
    heroDoubleJump: character.doubleJump ?? null,
    heroDeath: character.death ?? null,
    enemy,
    world,
    music,
    sfx,
  };
}

/**
 * Every image URL a selection draws, for preloading before a swap.
 *
 * @param {ReturnType<typeof resolveSelection>} resolved
 * @returns {string[]}
 */
export function imageSources(resolved) {
  const sources = [
    resolved.hero.src,
    ...resolved.heroAttacks.map((a) => a.src),
    resolved.enemy.walk.src,
    resolved.enemy.attack.src,
    resolved.world.sky.src,
    resolved.world.ground.src,
    resolved.world.pickup.src,
  ];
  for (const v of resolved.enemy.variants ?? []) {
    sources.push(v.walk.src);
    if (v.attack) sources.push(v.attack.src);
  }
  if (resolved.heroDoubleJump) sources.push(resolved.heroDoubleJump.src);
  if (resolved.heroDeath) sources.push(resolved.heroDeath.src);
  if (resolved.world.midground) sources.push(resolved.world.midground.src);
  if (resolved.world.foreground) sources.push(resolved.world.foreground.src);
  if (resolved.world.ui?.heart) sources.push(resolved.world.ui.heart.src);
  if (resolved.world.ui?.attack) sources.push(resolved.world.ui.attack.src);
  return sources;
}
