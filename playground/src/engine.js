/**
 * SpriteMaker Playground — game mechanics.
 *
 * Pure and asset-free: the world is in logical units (WORLD.width ×
 * WORLD.height), hitboxes never depend on an image's size, and nothing here
 * knows what a sprite, a sound or a language is. `stepGame` advances the
 * state and returns the events that happened (jump, pickup, hit, game over)
 * so the renderer and the audio layer can react. Swapping every asset
 * mid-run therefore cannot change how the game plays.
 */

/** The logical world. The renderer scales it to the canvas. */
export const WORLD = Object.freeze({
  width: 960,
  height: 360,
  groundY: 300,
});

/** Tuning constants, in logical units and seconds. */
export const TUNING = Object.freeze({
  gravity: 2600,
  jumpVelocity: 900,
  maxJumps: 2,
  startSpeed: 300,
  maxSpeed: 620,
  speedRamp: 6,
  playerX: 150,
  playerW: 44,
  playerH: 66,
  enemyW: 52,
  enemyH: 40,
  pickupSize: 34,
  lives: 3,
  invulnerableFor: 1.2,
  pickupScore: 25,
  enemyGap: [1.1, 2.4],
  pickupGap: [0.7, 1.6],
  // A swing lasts attackDuration; it hits between attackHitFrom and attackHitTo
  // seconds in, reaching attackReach past the hero's front edge. Players can
  // chain into the next combo swing once attackChainAfter seconds have elapsed.
  attackDuration: 0.26,
  attackHitFrom: 0.03,
  attackHitTo: 0.22,
  attackReach: 84,
  attackCooldown: 0,
  attackChainAfter: 0.16,
  // Enemies this close in front switch to their attack animation (looks only:
  // damage is still contact).
  enemyAttackRange: 190,
  // Length of the hero's collapse animation after losing the last life.
  deathDuration: 0.72,
  // Length of the hero's mid-air double-jump flip animation.
  doubleJumpDuration: 0.46,
});

/**
 * Seeded PRNG (mulberry32) so a run is reproducible in tests.
 *
 * @param {number} seed
 * @returns {() => number} uniform [0, 1)
 */
export function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @typedef {Object} Player
 * @property {number} x
 * @property {number} y        bottom edge (feet)
 * @property {number} vy
 * @property {boolean} onGround
 * @property {number} jumpsUsed
 * @property {number} invulnerable seconds left
 * @property {number} animTime  seconds spent in the current animation
 * @property {number} attackTime seconds into the current swing, or -1 when not attacking
 * @property {number} attackCooldown seconds before the next swing may start
 * @property {number} attackIndex rotating index of the active swing animation
 * @property {number} attackCount total swings started this run, used to rotate animations
 * @property {number} doubleJumpTime seconds into the double-jump flip, or -1 when not flipping
 * @property {number} deathTime seconds spent in the death animation once phase === 'over'
 */

/**
 * @typedef {Object} Enemy
 * @property {number} id
 * @property {number} x
 * @property {number} y        bottom edge
 * @property {number} w
 * @property {number} h
 * @property {number} walkSpeed extra leftward speed on top of the scroll
 * @property {'walk'|'attack'} mode  which animation it is in
 * @property {number} animTime  seconds in the current mode
 * @property {number} [variant] 0 = primary ground, 1 = alt ground, 2 = flying
 * @property {boolean} [flying] whether this enemy hovers above the ground
 * @property {number} [baseY]   baseline altitude for flying bob
 * @property {number} [phase]   bob phase for flying enemies
 */

/**
 * @typedef {Object} Pickup
 * @property {number} id
 * @property {number} x
 * @property {number} y        centre
 * @property {number} size
 * @property {number} phase    bob phase
 */

/**
 * @typedef {Object} GameState
 * @property {'ready'|'running'|'over'} phase
 * @property {number} time
 * @property {number} speed
 * @property {number} distance
 * @property {number} score
 * @property {number} pickups
 * @property {number} lives
 * @property {number} best
 * @property {Player} player
 * @property {Enemy[]} enemies
 * @property {Pickup[]} pickupsInWorld
 * @property {number} nextEnemyIn
 * @property {number} nextPickupIn
 * @property {number} nextId
 * @property {() => number} rng
 */

/**
 * @typedef {{ type: 'start'|'jump'|'attack'|'slash'|'pickup'|'stomp'|'hit'|'gameOver', x?: number, y?: number }} GameEvent
 */

/**
 * A fresh game, waiting for the first jump.
 *
 * @param {{ seed?: number, best?: number }} [options]
 * @returns {GameState}
 */
export function createGame(options = {}) {
  const rng = createRng(options.seed ?? Date.now());
  return {
    phase: 'ready',
    time: 0,
    speed: TUNING.startSpeed,
    distance: 0,
    score: 0,
    pickups: 0,
    lives: TUNING.lives,
    best: options.best ?? 0,
    player: {
      x: TUNING.playerX,
      y: WORLD.groundY,
      vy: 0,
      onGround: true,
      jumpsUsed: 0,
      invulnerable: 0,
      animTime: 0,
      attackTime: -1,
      attackCooldown: 0,
      attackIndex: 0,
      attackCount: 0,
      doubleJumpTime: -1,
      deathTime: 0,
    },
    enemies: [],
    pickupsInWorld: [],
    nextEnemyIn: 1.6,
    nextPickupIn: 0.9,
    nextId: 1,
    rng,
  };
}

/**
 * Start over after a game over, keeping the best score and the RNG.
 *
 * @param {GameState} state
 * @returns {GameState}
 */
export function restartGame(state) {
  const fresh = createGame({ best: state.best });
  fresh.rng = state.rng;
  return fresh;
}

const between = (rng, [lo, hi]) => lo + (hi - lo) * rng();

/** Axis-aligned overlap of two boxes given as left/top/right/bottom. */
function overlaps(a, b) {
  return a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
}

/** Whether the hero is mid-swing. */
export function isAttacking(p) {
  return p.attackTime >= 0;
}

/** The reach of a swing: from the hero's centre to past its front edge. */
export function attackBox(p) {
  return {
    l: p.x,
    r: p.x + TUNING.playerW / 2 + TUNING.attackReach,
    t: p.y - TUNING.playerH - 12,
    b: p.y,
  };
}

/** The player's hitbox, a little narrower than its drawn sprite. */
export function playerBox(p) {
  return {
    l: p.x - TUNING.playerW / 2,
    r: p.x + TUNING.playerW / 2,
    t: p.y - TUNING.playerH,
    b: p.y,
  };
}

/**
 * Advance the game by `dt` seconds.
 *
 * @param {GameState} state  mutated in place
 * @param {number} dt        seconds; clamped to 1/20 so a stalled tab can't tunnel
 * @param {{ jump?: boolean, attack?: boolean, restart?: boolean }} input  edges: true on the frame the action was triggered
 * @returns {GameEvent[]}
 */
export function stepGame(state, dt, input = {}) {
  /** @type {GameEvent[]} */
  const events = [];
  const step = Math.min(Math.max(dt, 0), 1 / 20);
  const p = state.player;

  if (state.phase === 'over') {
    if (input.restart) {
      Object.assign(state, restartGame(state));
      state.phase = 'running';
      events.push({ type: 'start' });
      return events;
    }
    p.deathTime += step;
    if (!p.onGround) {
      p.vy += TUNING.gravity * step;
      p.y += p.vy * step;
      if (p.y >= WORLD.groundY) {
        p.y = WORLD.groundY;
        p.vy = 0;
        p.onGround = true;
      }
    }
    return events;
  }
  if (state.phase === 'ready') {
    // Attract mode: the world drifts by and the hero runs in place, no hazards.
    p.animTime += step;
    state.time += step;
    state.distance += TUNING.startSpeed * 0.5 * step;
    if (!input.jump && !input.attack) return events;
    state.time = 0;
    state.phase = 'running';
    events.push({ type: 'start' });
  }

  state.time += step;
  state.speed = Math.min(
    TUNING.maxSpeed,
    TUNING.startSpeed + TUNING.speedRamp * state.time
  );
  state.distance += state.speed * step;

  if (input.jump && p.jumpsUsed < TUNING.maxJumps) {
    const isDouble = p.jumpsUsed === 1;
    p.vy = -TUNING.jumpVelocity * (p.jumpsUsed === 0 ? 1 : 0.85);
    p.onGround = false;
    p.jumpsUsed += 1;
    if (isDouble) p.doubleJumpTime = 0;
    events.push({ type: 'jump', x: p.x, y: p.y });
  }

  p.vy += TUNING.gravity * step;
  p.y += p.vy * step;
  if (p.y >= WORLD.groundY) {
    p.y = WORLD.groundY;
    p.vy = 0;
    p.onGround = true;
    p.jumpsUsed = 0;
    p.doubleJumpTime = -1;
  }
  if (p.doubleJumpTime >= 0) {
    p.doubleJumpTime += step;
    if (p.doubleJumpTime >= TUNING.doubleJumpDuration) p.doubleJumpTime = -1;
  }
  p.animTime += step;
  p.invulnerable = Math.max(0, p.invulnerable - step);

  // Attacking: a swing runs for attackDuration, then a short cooldown.
  p.attackCooldown = Math.max(0, p.attackCooldown - step);
  if (isAttacking(p)) {
    p.attackTime += step;
    if (p.attackTime >= TUNING.attackDuration) {
      p.attackTime = -1;
      p.attackCooldown = TUNING.attackCooldown;
    }
  }
  const canStartAttack =
    (!isAttacking(p) && p.attackCooldown === 0) ||
    (isAttacking(p) && p.attackTime >= TUNING.attackChainAfter);
  if (input.attack && canStartAttack) {
    p.attackIndex = p.attackCount;
    p.attackCount += 1;
    p.attackTime = 0;
    events.push({ type: 'attack', x: p.x, y: p.y });
  }

  // Spawning: enemies patrol the ground or fly overhead, pickups float at jump height.
  state.nextEnemyIn -= step;
  if (state.nextEnemyIn <= 0) {
    const roll = state.rng();
    const variant = roll < 0.4 ? 0 : roll < 0.72 ? 1 : 2;
    const flying = variant === 2;
    const baseY = flying
      ? WORLD.groundY - 72 - 36 * state.rng()
      : WORLD.groundY;
    state.enemies.push({
      id: state.nextId++,
      x: WORLD.width + 60,
      y: baseY,
      baseY,
      w: TUNING.enemyW,
      h: TUNING.enemyH,
      walkSpeed: (flying ? 55 : 30) + 50 * state.rng(),
      mode: 'walk',
      animTime: 0,
      variant,
      flying,
      phase: state.rng() * Math.PI * 2,
    });
    const pace = TUNING.startSpeed / state.speed;
    state.nextEnemyIn =
      between(state.rng, TUNING.enemyGap) * (0.6 + 0.4 * pace);
  }
  state.nextPickupIn -= step;
  if (state.nextPickupIn <= 0) {
    const high = state.rng() < 0.45;
    state.pickupsInWorld.push({
      id: state.nextId++,
      x: WORLD.width + 40,
      y: WORLD.groundY - (high ? 170 : 70) - 20 * state.rng(),
      size: TUNING.pickupSize,
      phase: state.rng() * Math.PI * 2,
    });
    state.nextPickupIn = between(state.rng, TUNING.pickupGap);
  }

  const box = playerBox(p);

  for (const e of state.enemies) {
    e.x -= (state.speed + e.walkSpeed) * step;
    if (e.flying) {
      e.y = (e.baseY ?? e.y) + Math.sin(state.time * 5 + (e.phase ?? 0)) * 9;
    }
    e.animTime += step;
    const gap = e.x - p.x;
    const mode = gap > -20 && gap < TUNING.enemyAttackRange ? 'attack' : 'walk';
    if (mode !== e.mode) {
      e.mode = mode;
      e.animTime = 0;
    }
  }
  state.enemies = state.enemies.filter((e) => e.x > -80);

  // A swing in its hit window defeats every enemy it reaches.
  if (
    isAttacking(p) &&
    p.attackTime >= TUNING.attackHitFrom &&
    p.attackTime <= TUNING.attackHitTo
  ) {
    const reach = attackBox(p);
    state.enemies = state.enemies.filter((e) => {
      const eb = { l: e.x - e.w / 2, r: e.x + e.w / 2, t: e.y - e.h, b: e.y };
      if (!overlaps(reach, eb)) return true;
      events.push({ type: 'slash', x: e.x, y: e.y - e.h / 2 });
      state.score += TUNING.pickupScore * 2;
      return false;
    });
  }

  for (const e of state.enemies) {
    const eb = { l: e.x - e.w / 2, r: e.x + e.w / 2, t: e.y - e.h, b: e.y };
    if (p.invulnerable > 0 || !overlaps(box, eb)) continue;
    // Landing on top defeats the enemy and bounces, the genre's oldest rule.
    if (p.vy > 0 && box.b - eb.t < 22) {
      events.push({ type: 'stomp', x: e.x, y: e.y - e.h });
      e.x = -999;
      p.vy = -TUNING.jumpVelocity * 0.7;
      p.jumpsUsed = 1;
      state.score += TUNING.pickupScore * 2;
      continue;
    }
    state.lives -= 1;
    p.invulnerable = TUNING.invulnerableFor;
    events.push({ type: 'hit', x: p.x, y: p.y });
    if (state.lives <= 0) {
      state.phase = 'over';
      p.invulnerable = 0;
      p.attackTime = -1;
      p.doubleJumpTime = -1;
      p.deathTime = 0;
      state.best = Math.max(state.best, Math.floor(state.score));
      events.push({ type: 'gameOver' });
      return events;
    }
  }
  state.enemies = state.enemies.filter((e) => e.x > -80);

  for (const c of state.pickupsInWorld) c.x -= state.speed * step;
  state.pickupsInWorld = state.pickupsInWorld.filter((c) => {
    if (c.x < -40) return false;
    const half = c.size / 2;
    const cb = { l: c.x - half, r: c.x + half, t: c.y - half, b: c.y + half };
    if (!overlaps(box, cb)) return true;
    state.pickups += 1;
    state.score += TUNING.pickupScore;
    events.push({ type: 'pickup', x: c.x, y: c.y });
    return false;
  });

  state.score += (state.speed * step) / 10;
  return events;
}
