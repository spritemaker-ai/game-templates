#!/usr/bin/env node
/**
 * Turn SpriteMaker downloads into Playground packs + manifest.json.
 *
 *   node tools/build-packs.mjs <production-manifest.json> <runner-out-dir> <public-dir>
 *
 * <runner-out-dir> holds the files and log.json written by the game-asset-production
 * runner (one file per item id; a sheet's entry carries the `grid` it was drawn on). For every style in STYLES below it:
 *   - cuts each sprite sheet into its grid, crops every frame to the union of the
 *     frames' opaque bounds (so motion between frames survives), and lays them out
 *     as one horizontal strip with the feet on the bottom edge;
 *   - trims the ground to its opaque rows, so its top edge is the walkable line;
 *   - fits the sky, pickup and hero portrait to web sizes, as WebP;
 *   - re-encodes music and sound effects to MP3 (ffmpeg on PATH).
 * Then writes manifest.json, carrying each asset's prompt and model as provenance.
 *
 * Needs `sharp` (dev only; the game itself has no dependencies).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

const [productionPath, rawDir, publicDir] = process.argv.slice(2);
if (!productionPath || !rawDir || !publicDir) {
  console.error(
    'usage: build-packs.mjs <production-manifest.json> <runner-out-dir> <public-dir>'
  );
  process.exit(2);
}

/** Style id → display names. Item ids in the production manifest are `<key>_<slot>`. */
const STYLES = [
  {
    key: 'pixel',
    id: 'pixel',
    name: 'Pixel art',
    character: 'Fox adventurer',
    enemy: 'Slime',
    world: 'Sunny meadow',
    music: 'Chiptune',
    sfx: 'retro',
  },
  {
    key: 'cyberpunk',
    id: 'cyberpunk',
    name: 'Cyberpunk',
    character: 'Neon courier',
    enemy: 'Security bot',
    world: 'Neon skyline',
    music: 'Synthwave',
    sfx: 'retro',
  },
  {
    key: 'darkFantasy',
    id: 'dark-fantasy',
    name: 'Dark fantasy',
    character: 'Lantern knight',
    enemy: 'Ember imp',
    world: 'Haunted wood',
    music: 'Dark orchestral',
    sfx: 'cartoon',
  },
  {
    key: 'handDrawn',
    id: 'hand-drawn',
    name: 'Hand-drawn',
    character: 'Sketchbook explorer',
    enemy: 'Grumpy cactus',
    world: 'Sketchbook meadow',
    music: 'Acoustic',
    sfx: 'cartoon',
  },
  {
    key: 'clay',
    id: 'clay',
    name: '3D clay',
    character: 'Clay robot',
    enemy: 'Spiky snail',
    world: 'Candy diorama',
    music: 'Marimba bounce',
    sfx: 'cartoon',
  },
];
const ANIMATIONS = [
  { id: 'run', name: 'Run', item: 'hero_run', fps: 12 },
  { id: 'hop', name: 'Hop', item: 'hero_hop', fps: 10 },
];
const SFX_PACKS = [
  { id: 'retro', name: 'Retro blips' },
  { id: 'cartoon', name: 'Cartoon' },
];

const FRAME_H = 160;
const SKY_W = 1600;
const GROUND_W = 1600;
const PICKUP_H = 96;
const PORTRAIT_H = 256;
const ALPHA_MIN = 24;

const production = JSON.parse(fs.readFileSync(productionPath, 'utf8'));
const items = new Map(production.assets.map((a) => [a.id, a]));
const log = JSON.parse(
  fs.readFileSync(path.join(rawDir, 'log.json'), 'utf8')
).items;

function rawFile(id) {
  const entry = log[id];
  if (!entry || entry.status !== 'ok' || !entry.file)
    throw new Error(
      `${id}: not produced (status ${entry?.status ?? 'missing'})`
    );
  return path.isAbsolute(entry.file)
    ? entry.file
    : path.join(rawDir, entry.file);
}

function source(id) {
  const a = items.get(id);
  // The style an item ran under lives in its project's settings, not its prompt.
  const project = a.project ? production.projects?.[a.project] : null;
  const style = project
    ? [project.promptPrefix, project.promptSuffix].filter(Boolean).join(' · ')
    : undefined;
  return {
    prompt: a.prompt,
    model: a.model ?? production.defaults?.model,
    ...(style ? { style } : {}),
  };
}

/** Opaque bounding box of an RGBA buffer region, or null when empty. */
function opaqueBounds(data, width, x0, y0, w, h) {
  let l = Infinity,
    t = Infinity,
    r = -1,
    b = -1;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      if (data[(y * width + x) * 4 + 3] >= ALPHA_MIN) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
    }
  }
  return r < 0 ? null : { l: l - x0, t: t - y0, r: r - x0, b: b - y0 };
}

/**
 * Cut a sheet into frames (the rows×cols grid the runner logged for the item,
 * a single row when none), crop all to the union bounds, and lay them out left
 * to right, each FRAME_H tall.
 */
async function buildStrip(id, out) {
  const file = rawFile(id);
  const shape = log[id].grid ?? { rows: 1, cols: items.get(id).frames };
  const frames = log[id].grid?.frames ?? items.get(id).frames;
  const img = sharp(file).ensureAlpha();
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const cellW = Math.floor(info.width / shape.cols);
  const cellH = Math.floor(info.height / shape.rows);
  const cells = [];
  for (let i = 0; i < frames; i++) {
    const cx = (i % shape.cols) * cellW;
    const cy = Math.floor(i / shape.cols) * cellH;
    const bounds = opaqueBounds(data, info.width, cx, cy, cellW, cellH);
    if (!bounds) throw new Error(`${file}: frame ${i} is empty`);
    cells.push({ cx, cy, bounds });
  }
  const u = cells.reduce(
    (acc, c) => ({
      l: Math.min(acc.l, c.bounds.l),
      t: Math.min(acc.t, c.bounds.t),
      r: Math.max(acc.r, c.bounds.r),
      b: Math.max(acc.b, c.bounds.b),
    }),
    { l: Infinity, t: Infinity, r: -1, b: -1 }
  );
  const srcW = u.r - u.l + 1;
  const srcH = u.b - u.t + 1;
  const frameW = Math.round((srcW / srcH) * FRAME_H);
  const parts = await Promise.all(
    cells.map(async (c, i) => ({
      input: await sharp(data, { raw: info })
        .extract({
          left: c.cx + u.l,
          top: c.cy + u.t,
          width: srcW,
          height: srcH,
        })
        .resize(frameW, FRAME_H)
        .png()
        .toBuffer(),
      left: i * frameW,
      top: 0,
    }))
  );
  await sharp({
    create: {
      width: frameW * frames,
      height: FRAME_H,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(parts)
    .webp({ quality: 86, alphaQuality: 90 })
    .toFile(out);
  return { frames, frameWidth: frameW, frameHeight: FRAME_H };
}

/** Trim to opaque bounds and fit to a height. */
async function buildCutout(file, height, out) {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const b = opaqueBounds(data, info.width, 0, 0, info.width, info.height);
  if (!b) throw new Error(`${file}: empty image`);
  const w = b.r - b.l + 1;
  const h = b.b - b.t + 1;
  const width = Math.round((w / h) * height);
  await sharp(data, { raw: info })
    .extract({ left: b.l, top: b.t, width: w, height: h })
    .resize(width, height)
    .webp({ quality: 86, alphaQuality: 90 })
    .toFile(out);
  return { width, height };
}

/** Ground: keep the opaque rows, so the top edge is the walk line. */
async function buildGround(file, out) {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // The walk line is where most columns turn opaque, not the tallest tuft.
  const tops = [];
  for (let x = 0; x < info.width; x += 8) {
    for (let y = 0; y < info.height; y++) {
      if (data[(y * info.width + x) * 4 + 3] >= ALPHA_MIN) {
        tops.push(y);
        break;
      }
    }
  }
  if (tops.length < 10) throw new Error(`${file}: ground has no terrain`);
  tops.sort((a, b) => a - b);
  const walk = tops[Math.floor(tops.length * 0.2)];
  const top = Math.max(0, walk - Math.round(info.height * 0.02));
  const h = info.height - top;
  // Drop the art's own left/right edges (an outline or a rounded end) so the
  // mirrored tiles meet on terrain, not on a drawn border.
  const inset = Math.round(info.width * 0.05);
  const w = info.width - inset * 2;
  const height = Math.round((h / w) * GROUND_W);
  await sharp(data, { raw: info })
    .extract({ left: inset, top, width: w, height: h })
    .resize(GROUND_W, height)
    .webp({ quality: 84, alphaQuality: 90 })
    .toFile(out);
  return { width: GROUND_W, height };
}

async function buildSky(file, out) {
  const meta = await sharp(file).metadata();
  const height = Math.round((meta.height / meta.width) * SKY_W);
  await sharp(file)
    .resize(SKY_W, height)
    .removeAlpha()
    .webp({ quality: 80 })
    .toFile(out);
  return { width: SKY_W, height };
}

function buildAudio(file, out, { music }) {
  const args = ['-y', '-loglevel', 'error', '-i', file];
  if (!music)
    args.push(
      '-af',
      'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse',
      '-ac',
      '1'
    );
  args.push('-codec:a', 'libmp3lame', '-b:a', music ? '112k' : '64k', out);
  execFileSync('ffmpeg', args);
}

const rel = (p) => path.relative(publicDir, p).split(path.sep).join('/');
const manifest = {
  version: 1,
  $comment:
    'Generated by tools/build-packs.mjs. Every image and sound here was made with SpriteMaker.',
  defaultStyle: 'pixel',
  styles: [],
  animations: ANIMATIONS.map(({ id, name }) => ({ id, name })),
  characters: [],
  enemies: [],
  worlds: [],
  music: [],
  sfx: [],
};

for (const s of STYLES) {
  const dir = path.join(publicDir, s.id);
  fs.mkdirSync(dir, { recursive: true });
  const id = (slot) => `${s.key}_${slot}`;
  const characterId = `${s.id}-hero`;

  const portraitOut = path.join(dir, 'hero.webp');
  const portrait = await buildCutout(
    rawFile(id('hero')),
    PORTRAIT_H,
    portraitOut
  );
  const animations = {};
  for (const a of ANIMATIONS) {
    const out = path.join(dir, `hero-${a.id}.webp`);
    const strip = await buildStrip(id(a.item), out);
    animations[a.id] = {
      src: rel(out),
      ...strip,
      fps: a.fps,
      source: source(id(a.item)),
    };
  }
  manifest.characters.push({
    id: characterId,
    name: s.character,
    style: s.id,
    portrait: {
      src: rel(portraitOut),
      ...portrait,
      source: source(id('hero')),
    },
    animations,
    attack: await (async () => {
      const out = path.join(dir, 'hero-attack.webp');
      const strip = await buildStrip(id('hero_attack'), out);
      return {
        src: rel(out),
        ...strip,
        fps: 14,
        source: source(id('hero_attack')),
      };
    })(),
  });

  const walkOut = path.join(dir, 'enemy-walk.webp');
  const walk = await buildStrip(id('enemy_walk'), walkOut);
  manifest.enemies.push({
    id: `${s.id}-enemy`,
    name: s.enemy,
    style: s.id,
    walk: {
      src: rel(walkOut),
      ...walk,
      fps: 8,
      source: source(id('enemy_walk')),
    },
    attack: await (async () => {
      const out = path.join(dir, 'enemy-attack.webp');
      const strip = await buildStrip(id('enemy_attack'), out);
      return {
        src: rel(out),
        ...strip,
        fps: 9,
        source: source(id('enemy_attack')),
      };
    })(),
  });

  const skyOut = path.join(dir, 'sky.webp');
  const groundOut = path.join(dir, 'ground.webp');
  const pickupOut = path.join(dir, 'pickup.webp');
  manifest.worlds.push({
    id: `${s.id}-world`,
    name: s.world,
    style: s.id,
    sky: {
      src: rel(skyOut),
      ...(await buildSky(rawFile(id('sky')), skyOut)),
      source: source(id('sky')),
    },
    ground: {
      src: rel(groundOut),
      ...(await buildGround(rawFile(id('ground')), groundOut)),
      source: source(id('ground')),
    },
    pickup: {
      src: rel(pickupOut),
      ...(await buildCutout(rawFile(id('pickup')), PICKUP_H, pickupOut)),
      source: source(id('pickup')),
    },
  });

  const musicOut = path.join(dir, 'music.mp3');
  buildAudio(rawFile(id('music')), musicOut, { music: true });
  manifest.music.push({
    id: `${s.id}-music`,
    name: s.music,
    style: s.id,
    track: { src: rel(musicOut), source: source(id('music')) },
  });

  manifest.styles.push({
    id: s.id,
    name: s.name,
    picks: {
      character: characterId,
      enemy: `${s.id}-enemy`,
      world: `${s.id}-world`,
      animation: 'run',
      music: `${s.id}-music`,
      sfx: s.sfx,
    },
  });
  console.log(`built ${s.id}`);
}

for (const p of SFX_PACKS) {
  const dir = path.join(publicDir, 'sfx', p.id);
  fs.mkdirSync(dir, { recursive: true });
  const pack = { id: p.id, name: p.name };
  for (const slot of ['jump', 'attack', 'pickup', 'hit']) {
    const itemId = `sfx_${p.id}_${slot}`;
    const out = path.join(dir, `${slot}.mp3`);
    buildAudio(rawFile(itemId), out, { music: false });
    pack[slot] = { src: rel(out), source: source(itemId) };
  }
  manifest.sfx.push(pack);
}

fs.writeFileSync(
  path.join(publicDir, 'manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n'
);
console.log('wrote', path.join(publicDir, 'manifest.json'));
