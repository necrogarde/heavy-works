// The materials: what a piece is made of, and how it looks. Every material carries its physical
// properties (density, friction, restitution, how much it can take before it breaks) and a set of
// colours the renderer draws it with. The textures are drawn procedurally into small offscreen
// canvases, once per material, so nothing is loaded from anywhere: no images, no network.
//
// The textures are what make the scene look built rather than dumped: brushed metal, woven glass,
// rough concrete, the grain of wood, the ribbing of a tyre.

import { createRandom, hashString } from '../util/rng.js';

/**
 * The materials. Density is in the game's own units; the numbers are relative, so what matters
 * is the order: glass is light, stone is heavy, lead is the heaviest.
 */
export const MATERIALS = {
  wood: {
    name: 'wood',
    label: 'Wood',
    density: 0.7,
    friction: 0.68,
    restitution: 0.08,
    strength: 1.0,
    base: '#b07a41',
    dark: '#7d5228',
    light: '#d6a367',
    grain: true,
    texture: 'planks',
  },
  steel: {
    name: 'steel',
    label: 'Steel',
    density: 2.4,
    friction: 0.34,
    restitution: 0.16,
    strength: 3.2,
    base: '#8f9aa8',
    dark: '#5b6674',
    light: '#cfd8e3',
    texture: 'brushed',
  },
  stone: {
    name: 'stone',
    label: 'Stone',
    density: 1.6,
    friction: 0.78,
    restitution: 0.04,
    strength: 2.0,
    base: '#7f8894',
    dark: '#545c67',
    light: '#a9b2be',
    texture: 'rough',
  },
  glass: {
    name: 'glass',
    label: 'Glass',
    density: 0.5,
    friction: 0.18,
    restitution: 0.42,
    strength: 0.35,
    base: '#7fd4e8',
    dark: '#3f8ea6',
    light: '#d3f4fb',
    translucent: true,
    texture: 'woven',
  },
  rubber: {
    name: 'rubber',
    label: 'Rubber',
    density: 0.6,
    friction: 0.95,
    restitution: 0.16,
    strength: 0.9,
    base: '#3d434e',
    dark: '#242931',
    light: '#5b6472',
    texture: 'ribbed',
  },
  copper: {
    name: 'copper',
    label: 'Copper',
    density: 2.9,
    friction: 0.42,
    restitution: 0.12,
    strength: 2.6,
    base: '#c8794a',
    dark: '#8f4f2c',
    light: '#eda173',
    texture: 'brushed',
  },
  neon: {
    name: 'neon',
    label: 'Neon',
    density: 0.4,
    friction: 0.4,
    restitution: 0.2,
    strength: 0.6,
    base: '#7de3c3',
    dark: '#2f8f78',
    light: '#c9fff0',
    glow: true,
    texture: 'smooth',
  },
  sand: {
    name: 'sand',
    label: 'Sand',
    density: 1.1,
    friction: 0.85,
    restitution: 0.02,
    strength: 0.8,
    base: '#c9a978',
    dark: '#9c7f4f',
    light: '#e6cb9f',
    texture: 'grain',
  },
};

export const MATERIAL_NAMES = Object.keys(MATERIALS);

/** The colours of the game's whole look, from the sky to the ink on the panels. */
export const PALETTE = {
  skyTop: '#1b2739',
  skyBottom: '#33455e',
  skyGlow: '#6b7f9c',
  ground: '#2a3346',
  groundTop: '#3d4a63',
  grid: 'rgba(126, 152, 190, 0.16)',
  gridStrong: 'rgba(126, 152, 190, 0.32)',
  panel: 'rgba(16, 22, 34, 0.88)',
  panelEdge: 'rgba(140, 170, 210, 0.28)',
  text: '#e9eef7',
  muted: '#93a3bd',
  accent: '#ffc46b',
  accentDim: '#c98d3d',
  danger: '#ff7a6b',
  good: '#6ee7a8',
  ghost: 'rgba(255, 255, 255, 0.42)',
  shadow: 'rgba(0, 0, 0, 0.35)',
};

/**
 * Draw a material's texture into a small canvas. The texture is tiled across a piece, so it is
 * drawn once at a fixed size and repeated: the noise and the grain stay in the same place from
 * piece to piece, which is what real materials look like.
 */
export function buildTexture(material, size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const random = createRandom(hashString(material.name));
  ctx.fillStyle = material.base;
  ctx.fillRect(0, 0, size, size);

  if (material.texture === 'planks') {
    // Wood: vertical planks with a grain line down each.
    const planks = 4;
    const plankWidth = size / planks;
    for (let index = 0; index < planks; index += 1) {
      const x = index * plankWidth;
      ctx.fillStyle = index % 2 === 0 ? material.base : material.dark;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(x, 0, plankWidth, size);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = material.dark;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, size);
      ctx.stroke();
      // The grain: a wavy line with a knot now and then.
      ctx.strokeStyle = material.light;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1;
      const grainX = x + plankWidth * 0.5 + (random() - 0.5) * plankWidth * 0.4;
      ctx.beginPath();
      for (let y = 0; y <= size; y += 4) {
        const wobble = Math.sin(y * 0.22 + index) * 1.6 + (random() - 0.5) * 0.6;
        if (y === 0) ctx.moveTo(grainX + wobble, y);
        else ctx.lineTo(grainX + wobble, y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  } else if (material.texture === 'brushed') {
    // Metal: fine horizontal scratches.
    for (let index = 0; index < size * 1.6; index += 1) {
      const y = random() * size;
      ctx.strokeStyle = random() < 0.5 ? material.light : material.dark;
      ctx.globalAlpha = 0.06 + random() * 0.1;
      ctx.lineWidth = random() < 0.8 ? 1 : 2;
      ctx.beginPath();
      ctx.moveTo(random() * size * 0.4, y);
      ctx.lineTo(size * (0.6 + random() * 0.4), y + (random() - 0.5) * 1.2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (material.texture === 'rough') {
    // Stone: speckles and a few darker patches.
    for (let index = 0; index < size * 3; index += 1) {
      const x = random() * size;
      const y = random() * size;
      const r = random() * 1.6 + 0.3;
      ctx.fillStyle = random() < 0.5 ? material.light : material.dark;
      ctx.globalAlpha = 0.12 + random() * 0.16;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (material.texture === 'woven') {
    // Glass: a woven crosshatch, drawn as light strokes.
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = material.light;
    ctx.lineWidth = 1;
    for (let offset = 0; offset < size; offset += 8) {
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, offset);
      ctx.lineTo(size, offset);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = material.dark;
    for (let offset = 4; offset < size; offset += 8) {
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset, size);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (material.texture === 'ribbed') {
    // Rubber: diagonal ribs.
    ctx.strokeStyle = material.light;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 3;
    for (let offset = -size; offset < size * 2; offset += 10) {
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + size, size);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (material.texture === 'grain') {
    // Sand: fine speckles.
    for (let index = 0; index < size * 5; index += 1) {
      const x = random() * size;
      const y = random() * size;
      ctx.fillStyle = random() < 0.5 ? material.light : material.dark;
      ctx.globalAlpha = 0.1 + random() * 0.2;
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.globalAlpha = 1;
  } else {
    // Smooth: a soft vertical sheen.
    const gradient = ctx.createLinearGradient(0, 0, 0, size);
    gradient.addColorStop(0, material.light);
    gradient.addColorStop(1, material.dark);
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    ctx.globalAlpha = 1;
  }

  return canvas;
}

/** The texture of every material, built once and kept. */
const textureCache = new Map();

export function textureOf(material) {
  const key = material.name;
  if (!textureCache.has(key)) textureCache.set(key, buildTexture(material));
  return textureCache.get(key);
}

/** The material a piece is made of. */
export function materialOf(name) {
  return MATERIALS[name] ?? MATERIALS.wood;
}

/**
 * The crack pattern a piece shows when it is close to breaking. The pattern is generated from
 * the body's own seed, so the same piece always cracks the same way.
 */
export function drawCracks(ctx, body, amount) {
  if (amount <= 0.01) return;
  const random = createRandom(body.crackSeed || 1);
  const halfW = body.width * 0.5;
  const halfH = body.height * 0.5;
  const branches = 3 + Math.floor(amount * 5);
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  ctx.strokeStyle = `rgba(20, 14, 10, ${0.35 + amount * 0.55})`;
  ctx.lineWidth = 1 + amount * 1.4;
  ctx.lineCap = 'round';
  for (let index = 0; index < branches; index += 1) {
    let x = (random() - 0.5) * halfW * 1.4;
    let y = (random() - 0.5) * halfH * 1.4;
    let angle = random() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segments = 3 + Math.floor(random() * 4);
    for (let step = 0; step < segments; step += 1) {
      angle += (random() - 0.5) * 1.1;
      const length = 3 + random() * (5 + amount * 6);
      x += Math.cos(angle) * length;
      y += Math.sin(angle) * length;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}
