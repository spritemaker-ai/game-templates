/**
 * SpriteMaker Playground — canvas renderer.
 *
 * Draws a GameState with whatever skin is loaded. Sizes come from the
 * engine's logical hitboxes; images are fitted to them, so any asset pack
 * lines up without per-asset tuning. The renderer owns no game logic.
 */
import { WORLD, TUNING, isAttacking } from './engine.js';

/** How tall sprites draw relative to their hitbox (art has padding). */
const HERO_DRAW_H = TUNING.playerH * 1.45;
const ENEMY_DRAW_H = TUNING.enemyH * 1.6;
const SKY_PARALLAX = 0.1;
const MIDGROUND_PARALLAX = 0.38;
const MIDGROUND_DRAW_H = 175;
const FOREGROUND_PARALLAX = 1.32;
const FOREGROUND_DRAW_H = 48;
/** The narrowest slice of the world a canvas shows, so enemies stay visible in time. */
const MIN_VIEW_WIDTH = 560;

/**
 * @typedef {Object} LoadedSheet
 * @property {CanvasImageSource} image
 * @property {number} frames
 * @property {number} frameWidth
 * @property {number} frameHeight
 * @property {number} fps
 * @property {number} [drawScale]
 * @property {boolean} [pixelated]
 */

/**
 * @typedef {Object} LoadedLayer
 * @property {CanvasImageSource} image
 * @property {number} width
 * @property {number} height
 * @property {boolean} [pixelated]
 */

/**
 * @typedef {Object} Skin  The decoded images one selection draws.
 * @property {LoadedSheet} hero         the selected locomotion strip
 * @property {LoadedSheet} heroAttack   played once per swing
 * @property {LoadedSheet[]} [heroAttacks] rotating combo strips
 * @property {LoadedSheet | null} [heroDoubleJump] played on the second mid-air jump
 * @property {LoadedSheet | null} [heroDeath]  played once on game over
 * @property {LoadedSheet} enemy        walk strip
 * @property {LoadedSheet} enemyAttack  looped while an enemy closes in
 * @property {{ flying: boolean, walk: LoadedSheet, attack: LoadedSheet | null }[]} [enemyVariants]
 * @property {LoadedLayer} sky
 * @property {LoadedLayer | null} [midground]  optional parallax layer between sky and ground
 * @property {LoadedLayer} ground
 * @property {LoadedLayer | null} [foreground]  optional close-up parallax strip along the bottom edge
 * @property {LoadedLayer} pickup
 */

/**
 * @param {HTMLCanvasElement} canvas
 */
export function createRenderer(canvas) {
  const ctx = /** @type {CanvasRenderingContext2D} */ (
    canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d')
  );
  let scale = 1;
  /** World units visible across the canvas (see resize). */
  let viewWidth = WORLD.width;
  /** @type {{ x: number, y: number, age: number, kind: string }[]} */
  let bursts = [];

  /** Match the backing store to the element's CSS size × device pixels. */
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const cssW = Math.max(1, rect.width);
    // The element's CSS shape decides how much of the world shows: a taller
    // canvas (16:9 on phones) shows a narrower, bigger slice; 8:3 shows it all.
    const cssH =
      rect.height > 0 ? rect.height : (cssW * WORLD.height) / WORLD.width;
    viewWidth = Math.min(
      WORLD.width,
      Math.max(MIN_VIEW_WIDTH, (WORLD.height * cssW) / cssH)
    );
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round((cssW * dpr * WORLD.height) / viewWidth);
    scale = canvas.width / viewWidth;
  }

  /** Cover the world height with the sky and scroll it slowly, mirroring every other tile. */
  function drawSky(sky, distance, lift) {
    ctx.imageSmoothingEnabled = !sky.pixelated;
    const h = WORLD.height + 8;
    const w = (sky.width / sky.height) * h;
    const offset = (distance * SKY_PARALLAX) % (w * 2);
    const y = -4 + lift * 3;
    for (let x = -offset, i = 0; x < viewWidth; x += w, i++) {
      drawTile(sky.image, x, y, w, h, i % 2 === 1);
    }
  }

  /** Transparent midground parallax layer anchored just behind the ground walk line. */
  function drawMidground(midground, distance, lift) {
    if (!midground) return;
    ctx.imageSmoothingEnabled = !midground.pixelated;
    const h = MIDGROUND_DRAW_H;
    const w = (midground.width / midground.height) * h;
    const offset = (distance * MIDGROUND_PARALLAX) % (w * 2);
    const y = WORLD.groundY + 10 - h + lift * 6;
    for (let x = -offset, i = 0; x < viewWidth; x += w, i++) {
      drawTile(midground.image, x, y, w, h, i % 2 === 1);
    }
  }

  /** The ground's top edge sits on the walk line; tiles alternate mirrored so seams match. */
  function drawGround(ground, distance) {
    ctx.imageSmoothingEnabled = !ground.pixelated;
    const h = WORLD.height - WORLD.groundY + 14;
    const w = (ground.width / ground.height) * h;
    const offset = distance % (w * 2);
    for (let x = -offset, i = 0; x < viewWidth; x += w, i++) {
      drawTile(ground.image, x, WORLD.groundY - 12, w, h, i % 2 === 1);
    }
  }

  /** Fast-scrolling close-up foreground parallax strip hugging the bottom edge. */
  function drawForeground(foreground, distance) {
    if (!foreground) return;
    ctx.imageSmoothingEnabled = !foreground.pixelated;
    const h = FOREGROUND_DRAW_H;
    const w = (foreground.width / foreground.height) * h;
    const offset = (distance * FOREGROUND_PARALLAX) % (w * 2);
    const y = WORLD.height + 2 - h;
    for (let x = -offset, i = 0; x < viewWidth; x += w, i++) {
      drawTile(foreground.image, x, y, w, h, i % 2 === 1);
    }
  }

  /**
   * Draw one tile with a 1px horizontal overlap on both edges so mirrored and
   * non-mirrored neighbors never expose a subpixel hairline seam.
   */
  function drawTile(image, x, y, w, h, mirrored) {
    if (!mirrored) {
      ctx.drawImage(image, x - 1, y, w + 2, h);
      return;
    }
    ctx.save();
    ctx.translate(x + w + 1, y);
    ctx.scale(-1, 1);
    ctx.drawImage(image, 0, 0, w + 2, h);
    ctx.restore();
  }

  /**
   * One frame of a strip, bottom-centred on (cx, bottom), `drawH` tall.
   *
   * @param {LoadedSheet} sheet
   */
  function drawFrame(sheet, frame, cx, bottom, drawH, flip = false) {
    const f = ((frame % sheet.frames) + sheet.frames) % sheet.frames;
    const drawW = (sheet.frameWidth / sheet.frameHeight) * drawH;
    // Inset smoothed source rects by 0.5px so bilinear filtering cannot bleed
    // pixels from an adjacent frame in the strip.
    const inset = sheet.pixelated ? 0 : 0.5;
    ctx.save();
    ctx.imageSmoothingEnabled = !sheet.pixelated;
    ctx.translate(cx, bottom);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(
      sheet.image,
      f * sheet.frameWidth + inset,
      0,
      sheet.frameWidth - inset * 2,
      sheet.frameHeight,
      -drawW / 2,
      -drawH,
      drawW,
      drawH
    );
    ctx.restore();
  }

  /**
   * @param {import('./engine.js').GameState} state
   * @param {Skin} skin
   * @param {import('./engine.js').GameEvent[]} events  this frame's events, for feedback bursts
   * @param {number} dt
   */
  function draw(state, skin, events, dt) {
    for (const e of events) {
      if (
        e.type === 'pickup' ||
        e.type === 'stomp' ||
        e.type === 'slash' ||
        e.type === 'hit'
      )
        bursts.push({ x: e.x ?? 0, y: e.y ?? 0, age: 0, kind: e.type });
    }
    bursts = bursts.filter((b) => (b.age += dt) < 0.45);

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, viewWidth, WORLD.height);
    const p = state.player;
    const lift = Math.min(1, Math.max(0, (WORLD.groundY - p.y) / 160));
    drawSky(skin.sky, state.distance, lift);
    drawMidground(skin.midground, state.distance, lift);
    drawGround(skin.ground, state.distance);

    ctx.imageSmoothingEnabled = !skin.pickup.pixelated;
    for (const c of state.pickupsInWorld) {
      const bob = Math.sin(state.time * 4 + c.phase) * 5;
      const s = c.size * 1.25;
      const w = (skin.pickup.width / skin.pickup.height) * s;
      ctx.drawImage(skin.pickup.image, c.x - w / 2, c.y - s / 2 + bob, w, s);
    }

    for (const e of state.enemies) {
      const variantIdx = (e.variant ?? 0) - 1;
      const variant =
        variantIdx >= 0 ? skin.enemyVariants?.[variantIdx] : undefined;
      const sheet = variant
        ? e.mode === 'attack' && variant.attack
          ? variant.attack
          : variant.walk
        : e.mode === 'attack'
          ? skin.enemyAttack
          : skin.enemy;
      if (e.flying) {
        ctx.save();
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.ellipse(e.x, WORLD.groundY + 2, 18, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      const frame = Math.floor(e.animTime * sheet.fps);
      drawFrame(sheet, frame, e.x, e.y + 4, ENEMY_DRAW_H);
    }

    const blink =
      state.phase !== 'over' &&
      p.invulnerable > 0 &&
      Math.floor(p.invulnerable * 12) % 2 === 0;
    if (!blink) {
      const deathProgress =
        state.phase === 'over'
          ? Math.min(1, p.deathTime / TUNING.deathDuration)
          : 0;
      ctx.save();
      // A soft contact shadow keeps any art grounded on any terrain.
      ctx.globalAlpha = 0.28 * (1 - lift * 0.7);
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(
        p.x,
        WORLD.groundY + 2,
        (26 + deathProgress * 12) * (1 - lift * 0.4),
        6,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
      if (state.phase === 'over' && skin.heroDeath) {
        const sheet = skin.heroDeath;
        const frame = Math.min(
          sheet.frames - 1,
          Math.floor(deathProgress * sheet.frames)
        );
        drawFrame(
          sheet,
          frame,
          p.x,
          p.y + 6,
          HERO_DRAW_H * (sheet.drawScale ?? 1)
        );
      } else if (isAttacking(p)) {
        // One pass through the active swing strip in the hero's attack rotation.
        const attacks =
          skin.heroAttacks && skin.heroAttacks.length > 0
            ? skin.heroAttacks
            : [skin.heroAttack];
        const sheet = attacks[(p.attackIndex ?? 0) % attacks.length];
        const progress = p.attackTime / TUNING.attackDuration;
        const frame = Math.min(
          sheet.frames - 1,
          Math.floor(progress * sheet.frames)
        );
        drawFrame(
          sheet,
          frame,
          p.x,
          p.y + 6,
          HERO_DRAW_H * (sheet.drawScale ?? 1)
        );
      } else if (p.doubleJumpTime >= 0 && skin.heroDoubleJump) {
        const sheet = skin.heroDoubleJump;
        const progress = Math.min(
          1,
          p.doubleJumpTime / TUNING.doubleJumpDuration
        );
        const frame = Math.min(
          sheet.frames - 1,
          Math.floor(progress * sheet.frames)
        );
        drawFrame(
          sheet,
          frame,
          p.x,
          p.y + 6,
          HERO_DRAW_H * (sheet.drawScale ?? 1)
        );
      } else {
        const running = state.phase === 'running' || state.phase === 'ready';
        const frame = running ? Math.floor(p.animTime * skin.hero.fps) : 0;
        drawFrame(skin.hero, frame, p.x, p.y + 6, HERO_DRAW_H);
      }
    }

    for (const b of bursts) {
      const t = b.age / 0.45;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = b.kind === 'hit' ? '#ff5d5d' : '#fff4b8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(b.x, b.y - 10, 10 + 30 * t, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawForeground(skin.foreground, state.distance);
  }

  resize();
  return { resize, draw };
}
