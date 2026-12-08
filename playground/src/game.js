/**
 * SpriteMaker Playground — the controller a page embeds.
 *
 *   const game = await createPlayground({ canvas, manifestUrl: '/playground/manifest.json' });
 *   game.start();
 *   await game.select({ character: 'clay-hero' });    // swap one axis
 *   await game.applyStyle('cyberpunk');                // swap every axis
 *   await game.remix();                                // random everything; the run goes on
 *   game.attack();                                     // same as X / F / J; for a touch button
 *
 * The run (score, lives, enemies on screen) lives in the engine state and is
 * never touched by a swap: only the skin and the audio change.
 */
import { createGame, stepGame } from './engine.js';
import { createRenderer } from './renderer.js';
import { createAudio } from './audio.js';
import { createAssetLoader } from './assets.js';
import {
  validateManifest,
  styleSelection,
  randomSelection,
  resolveSelection,
} from './manifest.js';

const JUMP_KEYS = new Set(['Space', 'ArrowUp', 'KeyW']);
const ATTACK_KEYS = new Set(['KeyX', 'KeyF', 'KeyJ']);
/** 240Hz fixed simulation step for crisp physics and full 240Hz display smoothness. */
const SIM_HZ = 240;
const SIM_DT = 1 / SIM_HZ;
/** Cap accumulated frame time so a backgrounded tab never spirals. */
const MAX_FRAME_DT = 1 / 20;

/**
 * @typedef {Object} PlaygroundOptions
 * @property {HTMLCanvasElement} canvas  should be focusable (tabindex="0") for keyboard play
 * @property {string} manifestUrl
 * @property {import('./manifest.js').PlaygroundManifest} [manifest]  skip the fetch when already loaded
 * @property {string} [style]  initial style id; the manifest's default otherwise
 * @property {(state: import('./engine.js').GameState) => void} [onTick]  after every frame, for a HUD
 * @property {(selection: import('./manifest.js').Selection) => void} [onSelection]  after every swap lands
 */

/**
 * @param {PlaygroundOptions} options
 */
export async function createPlayground(options) {
  const { canvas } = options;
  const loader = createAssetLoader(options.manifestUrl);
  const manifest = validateManifest(
    options.manifest ??
      (await fetch(loader.manifestHref).then((r) => {
        if (!r.ok) throw new Error(`manifest: ${r.status}`);
        return r.json();
      }))
  );
  const renderer = createRenderer(canvas);
  const audio = createAudio();

  let selection = styleSelection(
    manifest,
    options.style ?? manifest.defaultStyle
  );
  let skin = await loader.prepareSkin(manifest, selection);
  let state = createGame();
  let pendingJump = false;
  let pendingAttack = false;
  let pendingRestart = false;
  let running = false;
  let frame = 0;
  let last = 0;
  let accumulator = 0;
  /** Bumped by every swap so a slow, stale load can't land after a newer one. */
  let swapToken = 0;

  function applyAudio() {
    const r = resolveSelection(manifest, selection);
    audio.setMusic(loader.url(r.music.track.src));
    audio.setSfx({
      jump: loader.url(r.sfx.jump.src),
      attack: loader.url(r.sfx.attack.src),
      pickup: loader.url(r.sfx.pickup.src),
      hit: loader.url(r.sfx.hit.src),
    });
  }
  applyAudio();

  function loop(now) {
    if (!running) return;
    const rawDt = last
      ? Math.min(Math.max((now - last) / 1000, 0), MAX_FRAME_DT)
      : 0;
    last = now;
    accumulator += rawDt;

    /** @type {import('./engine.js').GameEvent[]} */
    const frameEvents = [];
    // Run at least one step when an edge input arrived, otherwise step at 240Hz.
    if (
      accumulator < SIM_DT &&
      (pendingJump || pendingAttack || pendingRestart)
    ) {
      const events = stepGame(state, accumulator, {
        jump: pendingJump,
        attack: pendingAttack,
        restart: pendingRestart,
      });
      accumulator = 0;
      pendingJump = false;
      pendingAttack = false;
      pendingRestart = false;
      for (const e of events) frameEvents.push(e);
    } else {
      while (accumulator >= SIM_DT) {
        const events = stepGame(state, SIM_DT, {
          jump: pendingJump,
          attack: pendingAttack,
          restart: pendingRestart,
        });
        pendingJump = false;
        pendingAttack = false;
        pendingRestart = false;
        accumulator -= SIM_DT;
        for (const e of events) frameEvents.push(e);
      }
    }

    for (const e of frameEvents) audio.play(e.type);
    renderer.draw(state, skin, frameEvents, rawDt);
    options.onTick?.(state);
    frame = requestAnimationFrame(loop);
  }

  const onKey = (/** @type {KeyboardEvent} */ e) => {
    if (e.repeat) return;
    if (JUMP_KEYS.has(e.code)) {
      e.preventDefault(); // keep Space from scrolling the page while the game has focus
      pendingJump = true;
    } else if (ATTACK_KEYS.has(e.code)) {
      e.preventDefault();
      pendingAttack = true;
    }
  };
  const onPointer = (/** @type {PointerEvent} */ e) => {
    if (e.button !== 0) return;
    pendingJump = true;
  };
  canvas.addEventListener('keydown', onKey);
  canvas.addEventListener('pointerdown', onPointer);
  const resizeObserver = new ResizeObserver(() => {
    renderer.resize();
    if (!running) renderer.draw(state, skin, [], 0);
  });
  resizeObserver.observe(canvas);

  /** @param {import('./manifest.js').Selection} next */
  async function swapTo(next) {
    const token = ++swapToken;
    resolveSelection(manifest, next); // throws on an unknown id before any work
    const nextSkin = await loader.prepareSkin(manifest, next);
    if (token !== swapToken) return selection;
    selection = next;
    skin = nextSkin;
    applyAudio();
    // Redraw immediately so style/asset swaps are visible even while paused.
    if (!running) renderer.draw(state, skin, [], 0);
    options.onSelection?.({ ...selection });
    return selection;
  }

  return {
    manifest,

    /** @returns {import('./manifest.js').Selection} */
    get selection() {
      return { ...selection };
    },

    get state() {
      return state;
    },

    get soundEnabled() {
      return audio.enabled;
    },

    start() {
      if (running) return;
      running = true;
      last = 0;
      accumulator = 0;
      audio.setPaused(false);
      frame = requestAnimationFrame(loop);
    },

    /** Stop the loop and the audio (offscreen, hidden tab). The run is kept. */
    pause() {
      running = false;
      cancelAnimationFrame(frame);
      audio.setPaused(true);
    },

    /** Same as pressing jump. */
    jump() {
      pendingJump = true;
    },

    /** Same as pressing attack (X, F or J); wire a touch button to it. */
    attack() {
      pendingAttack = true;
    },

    /** Restart immediately from game over into a fresh run. */
    playAgain() {
      pendingRestart = true;
    },

    /** Start over from the title state. */
    reset() {
      state = createGame({ best: state.best });
    },

    /** @param {Partial<import('./manifest.js').Selection>} partial */
    select(partial) {
      return swapTo({ ...selection, ...partial });
    },

    /** @param {string} styleId */
    applyStyle(styleId) {
      return swapTo(styleSelection(manifest, styleId));
    },

    remix(rng = Math.random) {
      return swapTo(randomSelection(manifest, selection, rng));
    },

    /** Warm the cache for a style without switching to it. */
    preloadStyle(styleId) {
      return loader
        .prepareSkin(manifest, styleSelection(manifest, styleId))
        .then(() => undefined);
    },

    /** Call from a click/tap the first time (autoplay rules). */
    setSoundEnabled(on) {
      audio.setEnabled(on);
    },

    destroy() {
      swapToken++; // a swap still loading must not land on a destroyed game
      running = false;
      cancelAnimationFrame(frame);
      canvas.removeEventListener('keydown', onKey);
      canvas.removeEventListener('pointerdown', onPointer);
      resizeObserver.disconnect();
      audio.destroy();
    },
  };
}

export { WORLD, TUNING } from './engine.js';
export { AXES, optionsFor, matchingStyle } from './manifest.js';
