/**
 * SpriteMaker Playground — lazy image loading.
 *
 * Images load the first time a selection needs them and stay cached, so the
 * page downloads only the pack on screen; other packs arrive when a visitor
 * (or the showcase) picks them. `prepareSkin` resolves only once every image
 * of a selection is decoded, which is what lets a swap happen in one frame
 * instead of drawing half-loaded art.
 */
import { resolveSelection, imageSources } from './manifest.js';

/**
 * @param {string} manifestUrl  absolute or page-relative URL of manifest.json
 */
export function createAssetLoader(manifestUrl) {
  const base = new URL(
    manifestUrl,
    globalThis.location?.href ?? 'http://localhost/'
  );
  /** @type {Map<string, Promise<HTMLImageElement>>} */
  const cache = new Map();

  /** @param {string} src  manifest-relative path */
  function url(src) {
    return new URL(src, base).href;
  }

  /** @param {string} src */
  function image(src) {
    const href = url(src);
    if (!cache.has(href)) {
      const p = new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`failed to load ${href}`));
        img.src = href;
      });
      // A failed load must not poison the cache: drop it so a retry refetches.
      p.catch(() => cache.delete(href));
      cache.set(href, p);
    }
    return /** @type {Promise<HTMLImageElement>} */ (cache.get(href));
  }

  /**
   * Load and decode everything a selection draws.
   *
   * @param {import('./manifest.js').PlaygroundManifest} manifest
   * @param {import('./manifest.js').Selection} selection
   * @returns {Promise<import('./renderer.js').Skin>}
   */
  async function prepareSkin(manifest, selection) {
    const r = resolveSelection(manifest, selection);
    const [
      hero,
      heroAttackImages,
      enemy,
      enemyAttack,
      enemyVariantImages,
      sky,
      ground,
      pickup,
      heroDoubleJump,
      heroDeath,
      midground,
      foreground,
    ] = await Promise.all([
      image(r.hero.src),
      Promise.all(r.heroAttacks.map((a) => image(a.src))),
      image(r.enemy.walk.src),
      image(r.enemy.attack.src),
      Promise.all(
        (r.enemy.variants ?? []).map(async (v) => ({
          ...v,
          walkImg: await image(v.walk.src),
          attackImg: v.attack ? await image(v.attack.src) : null,
        }))
      ),
      image(r.world.sky.src),
      image(r.world.ground.src),
      image(r.world.pickup.src),
      r.heroDoubleJump ? image(r.heroDoubleJump.src) : Promise.resolve(null),
      r.heroDeath ? image(r.heroDeath.src) : Promise.resolve(null),
      r.world.midground ? image(r.world.midground.src) : Promise.resolve(null),
      r.world.foreground
        ? image(r.world.foreground.src)
        : Promise.resolve(null),
    ]);
    const heroPixel = r.character.style === 'pixel';
    const enemyPixel = r.enemy.style === 'pixel';
    const worldPixel = r.world.style === 'pixel';
    const heroAttacks = r.heroAttacks.map((a, i) => ({
      ...a,
      image: heroAttackImages[i],
      pixelated: heroPixel,
    }));
    return {
      hero: { ...r.hero, image: hero, pixelated: heroPixel },
      heroAttack: heroAttacks[0],
      heroAttacks,
      heroDoubleJump:
        r.heroDoubleJump && heroDoubleJump
          ? { ...r.heroDoubleJump, image: heroDoubleJump, pixelated: heroPixel }
          : null,
      heroDeath:
        r.heroDeath && heroDeath
          ? { ...r.heroDeath, image: heroDeath, pixelated: heroPixel }
          : null,
      enemy: { ...r.enemy.walk, image: enemy, pixelated: enemyPixel },
      enemyAttack: {
        ...r.enemy.attack,
        image: enemyAttack,
        pixelated: enemyPixel,
      },
      enemyVariants: enemyVariantImages.map((v) => ({
        flying: Boolean(v.flying),
        walk: { ...v.walk, image: v.walkImg, pixelated: enemyPixel },
        attack:
          v.attack && v.attackImg
            ? { ...v.attack, image: v.attackImg, pixelated: enemyPixel }
            : null,
      })),
      sky: { ...r.world.sky, image: sky, pixelated: worldPixel },
      midground:
        r.world.midground && midground
          ? { ...r.world.midground, image: midground, pixelated: worldPixel }
          : null,
      ground: { ...r.world.ground, image: ground, pixelated: worldPixel },
      foreground:
        r.world.foreground && foreground
          ? { ...r.world.foreground, image: foreground, pixelated: worldPixel }
          : null,
      pickup: { ...r.world.pickup, image: pickup, pixelated: worldPixel },
    };
  }

  return { manifestHref: base.href, url, image, prepareSkin };
}
