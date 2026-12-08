/**
 * SpriteMaker Playground — music and sound effects.
 *
 * Silent until `setEnabled(true)` (browsers block autoplay, and a page
 * should never start making noise on its own). Nothing is downloaded until
 * sound is on: then the current track streams and the current SFX pack is
 * decoded. Swapping a track crossfades; swapping a pack decodes the new one
 * and switches when it is ready.
 */

const MUSIC_VOLUME = 0.45;
const SFX_VOLUME = 0.8;
const FADE_MS = 600;

/** Engine event → SFX slot. */
const SLOT_FOR_EVENT = {
  jump: 'jump',
  attack: 'attack',
  slash: 'pickup',
  pickup: 'pickup',
  stomp: 'pickup',
  hit: 'hit',
  gameOver: 'hit',
};

export function createAudio() {
  let enabled = false;
  /** @type {AudioContext | null} */
  let ctx = null;
  /** @type {HTMLAudioElement | null} */
  let music = null;
  let musicUrl = '';
  /** @type {Record<string, string>} */
  let sfxUrls = {};
  /** @type {Record<string, AudioBuffer>} */
  let sfxBuffers = {};
  const decoded = new Map();
  let paused = false;
  /** After destroy() nothing may start, fade up or allocate again. */
  let destroyed = false;
  /** The running fade per element, so a new fade replaces it instead of racing it. */
  const fades = new WeakMap();

  function context() {
    if (!ctx) ctx = new AudioContext();
    return ctx;
  }

  /** @param {string} url */
  function decode(url) {
    if (!decoded.has(url)) {
      const pending = fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error(`${url}: ${r.status}`);
          return r.arrayBuffer();
        })
        .then((bytes) => {
          // A fetch that lands after destroy() must not open a new AudioContext.
          if (destroyed) throw new Error('audio destroyed');
          return context().decodeAudioData(bytes);
        });
      // A failed load must not stick: drop it so the next setSfx/setEnabled retries.
      pending.catch(() => decoded.delete(url));
      decoded.set(url, pending);
    }
    return decoded.get(url);
  }

  function cancelFade(el) {
    const id = fades.get(el);
    if (id !== undefined) cancelAnimationFrame(id);
    fades.delete(el);
  }

  function fade(el, to, done) {
    cancelFade(el);
    const from = el.volume;
    const t0 = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / FADE_MS);
      el.volume = from + (to - from) * k;
      if (k < 1) {
        fades.set(el, requestAnimationFrame(tick));
      } else {
        fades.delete(el);
        done?.();
      }
    };
    fades.set(el, requestAnimationFrame(tick));
  }

  /** Whether `el` is still the track that should be audible right now. */
  function isLive(el) {
    return el === music && enabled && !paused && !destroyed;
  }

  function startMusic() {
    if (destroyed || !enabled || paused || !musicUrl) return;
    const el = new Audio(musicUrl);
    el.loop = true;
    el.volume = 0;
    el.play().then(
      () => {
        // Muted, paused, swapped or torn down while play() was pending: stay silent.
        if (!isLive(el)) {
          cancelFade(el);
          el.pause();
          return;
        }
        fade(el, MUSIC_VOLUME);
      },
      () => {} // blocked until a gesture; the next setEnabled(true) from a click retries
    );
    const old = music;
    music = el;
    if (old) fade(old, 0, () => old.pause());
  }

  async function loadSfx() {
    const urls = sfxUrls;
    const entries = await Promise.all(
      Object.entries(urls).map(async ([slot, url]) => [slot, await decode(url)])
    );
    if (urls === sfxUrls) sfxBuffers = Object.fromEntries(entries);
  }

  return {
    get enabled() {
      return enabled;
    },

    /** Turn sound on or off. Call from a user gesture the first time. */
    setEnabled(on) {
      if (destroyed) return;
      enabled = on;
      if (on) {
        context().resume();
        startMusic();
        loadSfx().catch(() => {});
      } else if (music) {
        const old = music;
        music = null;
        fade(old, 0, () => old.pause());
      }
    },

    /** @param {string} url */
    setMusic(url) {
      if (url === musicUrl) return;
      musicUrl = url;
      startMusic();
    },

    /** @param {{ jump: string, attack: string, pickup: string, hit: string }} urls */
    setSfx(urls) {
      sfxUrls = { ...urls };
      if (enabled) loadSfx().catch(() => {});
    },

    /** Play the sound for an engine event, if any. */
    play(eventType) {
      if (!enabled || paused) return;
      const buffer = sfxBuffers[SLOT_FOR_EVENT[eventType]];
      if (!buffer || !ctx) return;
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = SFX_VOLUME;
      src.buffer = buffer;
      src.connect(gain).connect(ctx.destination);
      src.start();
    },

    /** Pause everything while the game is offscreen or the tab is hidden. */
    setPaused(on) {
      if (destroyed) return;
      paused = on;
      if (on) {
        music?.pause();
        ctx?.suspend();
      } else if (enabled) {
        ctx?.resume();
        // The track may have changed while paused: resume only if it is still current.
        if (
          musicUrl &&
          music &&
          music.src === new URL(musicUrl, location.href).href
        )
          music.play().catch(() => {});
        else startMusic();
      }
    },

    destroy() {
      // Late calls (a swap or a fetch that finishes after teardown) become no-ops.
      destroyed = true;
      enabled = false;
      paused = true;
      if (music) cancelFade(music);
      music?.pause();
      music = null;
      ctx?.close();
      ctx = null;
    },
  };
}
