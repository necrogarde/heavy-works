// The effects: what makes an impact look like an impact. Particles of dust and sparks, the
// shards a broken piece leaves behind, the screen shake a heavy hit gives, the streak a fast
// piece leaves, and the floating numbers that score a goal.
//
// Everything here is a plain pool of objects drawn on the canvas; there is no particle engine
// and nothing is loaded from anywhere.

import { createRandom } from '../util/rng.js';

/** How many particles can be alive at once. */
const MAX_PARTICLES = 900;

/** How long a particle lives, in seconds, at most. */
const MAX_LIFE = 2.4;

export function createEffects(random) {
  const rng = random ?? createRandom(1337);
  const particles = [];
  const debris = [];
  const streaks = [];
  const floaters = [];
  const rings = [];

  let shake = 0;
  let shakeX = 0;
  let shakeY = 0;
  let flash = 0;

  function spawnParticle(options) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    const life = options.life ?? 0.5 + rng() * 0.5;
    particles.push({
      x: options.x,
      y: options.y,
      vx: options.vx ?? 0,
      vy: options.vy ?? 0,
      size: options.size ?? 2 + rng() * 3,
      life,
      maxLife: life,
      color: options.color ?? '#ffd9a0',
      gravity: options.gravity ?? 420,
      drag: options.drag ?? 0.9,
      shape: options.shape ?? 'dot',
      spin: options.spin ?? 0,
      angle: options.angle ?? 0,
    });
  }

  /** The dust and sparks of an impact: the more force, the more of it. */
  function impact(x, y, force, color = '#ffd9a0', count = 10) {
    const strength = Math.min(1, force / 260);
    const total = Math.max(4, Math.round(count * (0.5 + strength)));
    for (let index = 0; index < total; index += 1) {
      const angle = rng() * Math.PI * 2;
      const speed = 50 + rng() * 220 * (0.4 + strength);
      // Most of the dust is the colour of the material, and a few sparks are bright.
      const spark = rng() < 0.2;
      spawnParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        size: spark ? 0.8 + rng() * 0.9 : 1.2 + rng() * 1.9,
        life: 0.2 + rng() * 0.38,
        color: spark ? '#fff0cf' : color,
        gravity: 280,
        drag: 0.86,
      });
    }
    // A short bright flash for the hardest hits.
    if (strength > 0.55) {
      rings.push({ x, y, radius: 4, max: 18 + strength * 30, life: 0.2, maxLife: 0.2, color: '#ffe9bd' });
    }
  }

  /** The pieces a shattering piece leaves behind. */
  function shatter(x, y, material, count = 10, speed = 190) {
    for (let index = 0; index < count; index += 1) {
      const angle = rng() * Math.PI * 2;
      const velocity = speed * (0.4 + rng() * 0.9);
      debris.push({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity - 60,
        size: 3 + rng() * 6,
        angle: rng() * Math.PI * 2,
        spin: (rng() - 0.5) * 12,
        life: 1.4 + rng() * 1.1,
        maxLife: 2.5,
        color: material.light,
        dark: material.dark,
      });
    }
  }

  /** A streak left behind a fast-moving piece, so speed can be seen. */
  function streak(x, y, vx, vy, color) {
    const speed = Math.hypot(vx, vy);
    if (speed < 260) return;
    streaks.push({ x, y, vx, vy, color, life: 0.22, maxLife: 0.22 });
  }

  /** A number that rises and fades, for a score or a goal. */
  function floater(x, y, text, color = '#ffc46b') {
    floaters.push({ x, y, text, color, life: 1.5, maxLife: 1.5 });
  }

  /** A ring that expands: a shockwave when something lands hard. */
  function shockwave(x, y, color = '#ffffff', max = 60) {
    rings.push({ x, y, radius: 3, max, life: 0.26, maxLife: 0.26, color });
  }

  /** The screen shake a force gives. */
  function addShake(amount) {
    shake = Math.min(26, shake + amount);
  }

  function addFlash(amount) {
    flash = Math.min(1, flash + amount);
  }

  function update(dt) {
    for (let index = particles.length - 1; index >= 0; index -= 1) {
      const particle = particles[index];
      particle.life -= dt;
      if (particle.life <= 0) {
        particles.splice(index, 1);
        continue;
      }
      particle.vy += particle.gravity * dt;
      particle.vx *= Math.pow(particle.drag, dt * 60);
      particle.vy *= Math.pow(particle.drag, dt * 60);
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.angle += particle.spin * dt;
    }

    for (let index = debris.length - 1; index >= 0; index -= 1) {
      const shard = debris[index];
      shard.life -= dt;
      if (shard.life <= 0) {
        debris.splice(index, 1);
        continue;
      }
      shard.vy += 700 * dt;
      shard.vx *= Math.pow(0.96, dt * 60);
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;
      shard.angle += shard.spin * dt;
    }

    for (let index = streaks.length - 1; index >= 0; index -= 1) {
      const item = streaks[index];
      item.life -= dt;
      if (item.life <= 0) streaks.splice(index, 1);
    }

    for (let index = floaters.length - 1; index >= 0; index -= 1) {
      const item = floaters[index];
      item.life -= dt;
      item.y -= 34 * dt;
      if (item.life <= 0) floaters.splice(index, 1);
    }

    for (let index = rings.length - 1; index >= 0; index -= 1) {
      const ring = rings[index];
      ring.life -= dt;
      ring.radius += (ring.max - ring.radius) * Math.min(1, dt * 9);
      if (ring.life <= 0) rings.splice(index, 1);
    }

    // The shake decays, and its direction changes so it never looks like a loop.
    if (shake > 0) {
      shake = Math.max(0, shake - shake * 6.5 * dt - 0.6 * dt);
      shakeX = (rng() - 0.5) * shake * 2;
      shakeY = (rng() - 0.5) * shake * 2;
    } else {
      shakeX = 0;
      shakeY = 0;
    }

    if (flash > 0) flash = Math.max(0, flash - dt * 3.4);
  }

  function clear() {
    particles.length = 0;
    debris.length = 0;
    streaks.length = 0;
    floaters.length = 0;
    rings.length = 0;
    shake = 0;
    flash = 0;
  }

  return {
    particles,
    debris,
    streaks,
    floaters,
    rings,
    update,
    impact,
    shatter,
    streak,
    floater,
    shockwave,
    addShake,
    addFlash,
    clear,
    get shakeX() {
      return shakeX;
    },
    get shakeY() {
      return shakeY;
    },
    get flash() {
      return flash;
    },
  };
}
