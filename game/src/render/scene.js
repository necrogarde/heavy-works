// The scene renderer: the world as it is seen. The background (a gradient sky, distant hills and a
// parallax layer), the ground, the pieces with their materials and their textures, the ghost of
// the piece about to be placed, the load lines that show the force in a piece, and the effects.
//
// The playfield is a fixed 1280x720 area scaled to the window, so nothing in the rules depends on
// the screen's size.

import { bounds, SHAPE_CIRCLE, updateCorners } from '../engine/body.js';
import { PALETTE, drawCracks, materialOf, textureOf } from './materials.js';
import { STEP } from '../engine/world.js';

export const FIELD = { width: 1280, height: 720, groundY: 560 };

/** How much the distant hills move when the view does: the parallax factor of each layer. */
const PARALLAX = { far: 0.12, near: 0.3 };

/** The font stack the game draws its text with. */
export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

/** The screen shake is applied around the centre of the field. */
export function createSceneRenderer(context) {
  // The sky and the hills are drawn once into an offscreen canvas and reused: they are static
  // relative to the field, so there is no reason to redraw them every frame.
  let backdrop = null;

  function buildBackdrop() {
    const canvas = document.createElement('canvas');
    canvas.width = FIELD.width;
    canvas.height = FIELD.height;
    const ctx = canvas.getContext('2d');
    const random = createHillRandom();

    const sky = ctx.createLinearGradient(0, 0, 0, FIELD.groundY + 40);
    sky.addColorStop(0, '#141d2e');
    sky.addColorStop(0.4, '#1e2c42');
    sky.addColorStop(0.78, '#33455e');
    sky.addColorStop(1, '#43597a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);

    // A soft glow where the sun sits, so the sky has a light source.
    const glow = ctx.createRadialGradient(1030, 120, 10, 1030, 120, 460);
    glow.addColorStop(0, 'rgba(255, 208, 148, 0.34)');
    glow.addColorStop(0.4, 'rgba(255, 190, 140, 0.12)');
    glow.addColorStop(1, 'rgba(255, 190, 140, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);

    // The stars of the evening: a few small dots high up.
    ctx.fillStyle = 'rgba(220, 232, 255, 0.5)';
    for (let index = 0; index < 60; index += 1) {
      const x = random() * FIELD.width;
      const y = random() * 200;
      const size = random() * 1.2 + 0.3;
      ctx.globalAlpha = 0.15 + random() * 0.5;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // The far hills: a soft silhouette, drawn twice at different heights.
    ctx.fillStyle = '#24344c';
    drawHills(ctx, random, FIELD.groundY - 96, 86, 0.55);
    ctx.fillStyle = '#1b283c';
    drawHills(ctx, random, FIELD.groundY - 34, 58, 0.8);

    // The gantry of the workshop behind the field: girders and hanging lamps.
    drawGantry(ctx, random);

    // The ground: the workshop floor, seen from the side.
    ctx.fillStyle = PALETTE.ground;
    ctx.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    const groundGradient = ctx.createLinearGradient(0, FIELD.groundY, 0, FIELD.height);
    groundGradient.addColorStop(0, 'rgba(96, 118, 154, 0.62)');
    groundGradient.addColorStop(0.22, 'rgba(52, 65, 90, 0.5)');
    groundGradient.addColorStop(1, 'rgba(8, 12, 20, 0.8)');
    ctx.fillStyle = groundGradient;
    ctx.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);

    ctx.strokeStyle = PALETTE.groundTop;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, FIELD.groundY + 1.5);
    ctx.lineTo(FIELD.width, FIELD.groundY + 1.5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 214, 160, 0.26)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, FIELD.groundY + 5);
    ctx.lineTo(FIELD.width, FIELD.groundY + 5);
    ctx.stroke();

    // The floor plates: big panels with a seam between them, seen from above.
    ctx.strokeStyle = 'rgba(120, 152, 196, 0.13)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= FIELD.width; x += 160) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, FIELD.groundY + 6);
      ctx.lineTo(x + 0.5, FIELD.height);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(120, 152, 196, 0.09)';
    for (let y = FIELD.groundY + 26; y <= FIELD.height; y += 26) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(FIELD.width, y + 0.5);
      ctx.stroke();
    }

    // The rivets along the edge of the floor: a line of small studs.
    ctx.fillStyle = 'rgba(160, 188, 226, 0.3)';
    for (let x = 20; x < FIELD.width; x += 40) {
      ctx.beginPath();
      ctx.arc(x, FIELD.groundY + 13, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Spare parts lying on the floor: they make the place look used.
    drawScrap(ctx, random);

    return canvas;
  }

  /**
   * The spare parts lying on the workshop floor: plates, a coil of cable, a crate. They are
   * drawn flat and dark, so they read as part of the floor rather than as pieces.
   */
  function drawScrap(ctx, random) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    for (let index = 0; index < 9; index += 1) {
      const x = 40 + random() * (FIELD.width - 120);
      const y = FIELD.groundY + 34 + random() * 84;
      const kind = Math.floor(random() * 3);
      ctx.strokeStyle = 'rgba(132, 162, 204, 0.22)';
      ctx.fillStyle = 'rgba(30, 40, 60, 0.55)';
      ctx.lineWidth = 1.5;
      if (kind === 0) {
        // A plate lying flat.
        const w = 34 + random() * 40;
        ctx.fillRect(x, y, w, 9);
        ctx.strokeRect(x, y, w, 9);
      } else if (kind === 1) {
        // A coil of cable.
        ctx.beginPath();
        ctx.ellipse(x, y, 22 + random() * 10, 8, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(x, y, 13, 5, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // A crate.
        ctx.fillRect(x, y, 26, 16);
        ctx.strokeRect(x, y, 26, 16);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 26, y + 16);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /**
   * The gantry behind the field: the girders of the workshop and the lamps that hang from them.
   * It is drawn dark and soft, so it gives the scene a place without taking the eye.
   */
  function drawGantry(ctx, random) {
    const top = FIELD.groundY - 210;
    ctx.strokeStyle = 'rgba(112, 142, 182, 0.16)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.lineTo(FIELD.width, top);
    ctx.stroke();

    // The uprights.
    ctx.lineWidth = 5;
    for (let x = 90; x < FIELD.width; x += 240) {
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, FIELD.groundY - 40);
      ctx.stroke();
      // The braces between the uprights.
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, top + 30);
      ctx.lineTo(x + 240, top + 90);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 240, top + 30);
      ctx.lineTo(x, top + 90);
      ctx.stroke();
      ctx.lineWidth = 5;
    }

    // The lamps hanging from the gantry, each with a small pool of light.
    for (let x = 170; x < FIELD.width; x += 240) {
      const y = top + 26;
      ctx.strokeStyle = 'rgba(112, 142, 182, 0.2)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 214, 160, 0.5)';
      ctx.beginPath();
      ctx.moveTo(x - 13, y + 11);
      ctx.lineTo(x + 13, y + 11);
      ctx.lineTo(x + 7, y);
      ctx.lineTo(x - 7, y);
      ctx.closePath();
      ctx.fill();
      const pool = ctx.createRadialGradient(x, y + 12, 4, x, y + 12, 92);
      pool.addColorStop(0, 'rgba(255, 210, 150, 0.16)');
      pool.addColorStop(1, 'rgba(255, 210, 150, 0)');
      ctx.fillStyle = pool;
      ctx.fillRect(x - 92, y - 60, 184, 172);
    }
    void random;
  }

  function createHillRandom() {
    let a = 20240513;
    return function next() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function drawHills(ctx, random, baseY, amplitude, step) {
    ctx.beginPath();
    ctx.moveTo(0, FIELD.height);
    let x = 0;
    let y = baseY;
    ctx.lineTo(0, y);
    while (x < FIELD.width) {
      const nextX = x + step * (60 + random() * 90);
      const nextY = baseY - random() * amplitude;
      ctx.quadraticCurveTo(x + step * 40, y - amplitude * 0.5 * random(), nextX, nextY);
      x = nextX;
      y = nextY;
    }
    ctx.lineTo(FIELD.width, FIELD.height);
    ctx.closePath();
    ctx.fill();
  }

  /** The background, with the parallax layers shifted by the camera. */
  function drawBackdrop(cameraX, cameraY) {
    if (backdrop === null) backdrop = buildBackdrop();
    context.save();
    context.translate(-cameraX * PARALLAX.far, -cameraY * PARALLAX.far);
    context.drawImage(backdrop, 0, 0);
    context.restore();
  }

  /** A body's shadow on the ground: an ellipse whose size follows how high the body is. */
  function drawShadow(body) {
    const box = bounds(body);
    const height = FIELD.groundY - box.maxY;
    if (height < 0 || height > 260) return;
    const fade = 1 - height / 260;
    const centre = (box.minX + box.maxX) * 0.5;
    const width = (box.maxX - box.minX) * 0.5 * (0.6 + fade * 0.4);
    context.save();
    context.globalAlpha = 0.34 * fade;
    context.fillStyle = '#050810';
    context.beginPath();
    context.ellipse(centre, FIELD.groundY + 3, Math.max(4, width), Math.max(2, width * 0.16), 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  /** One piece, drawn with its material's texture, its edge and its highlights. */
  function drawBody(body) {
    const material = materialOf(body.material);
    const texture = textureOf(material);

    context.save();
    context.translate(body.x, body.y);
    context.rotate(body.angle);

    const halfW = body.width * 0.5;
    const halfH = body.height * 0.5;

    if (body.shape === SHAPE_CIRCLE) {
      drawCircle(body, material, texture);
    } else {
      drawBox(body, material, texture, halfW, halfH);
    }

    context.restore();

    // The cracks of a piece under stress, and the load lines that show the force in it.
    const strain = Math.min(1, body.load);
    if (strain > 0.12) {
      drawCracks(context, body, strain);
      drawLoadLines(context, body, strain, material);
    }
    if (body.broken) drawBroken(context, body, material);
  }

  function drawBox(body, material, texture, halfW, halfH) {
    // The texture, clipped to the box, repeated so the grain stays the same size.
    context.save();
    context.beginPath();
    context.rect(-halfW, -halfH, body.width, body.height);
    context.clip();
    context.globalAlpha = material.translucent ? 0.72 : 1;
    const pattern = context.createPattern(texture, 'repeat');
    context.fillStyle = pattern;
    context.fillRect(-halfW, -halfH, body.width, body.height);
    context.globalAlpha = 1;

    // A shading pass: dark on the lower right, light on the upper left, so the box has a body.
    const shade = context.createLinearGradient(-halfW, -halfH, halfW, halfH);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    shade.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
    context.fillStyle = shade;
    context.fillRect(-halfW, -halfH, body.width, body.height);
    context.restore();

    // The edge: a dark line with a bright top edge, the way a real edge catches the light.
    context.lineWidth = 1.6;
    context.strokeStyle = material.dark;
    context.strokeRect(-halfW, -halfH, body.width, body.height);
    context.beginPath();
    context.moveTo(-halfW + 1, -halfH + 1);
    context.lineTo(halfW - 1, -halfH + 1);
    context.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    context.lineWidth = 1.4;
    context.stroke();

    // The kind of piece is drawn on it, so a wheel and a block never look the same.
    drawMark(body, material);
  }

  function drawCircle(body, material, texture) {
    const radius = body.width * 0.5;
    context.save();
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = context.createPattern(texture, 'repeat');
    context.fillRect(-radius, -radius, body.width, body.height);

    // A wheel: a hub, spokes and a rim, so its rotation is visible.
    const spokeCount = 6;
    context.strokeStyle = material.dark;
    context.lineWidth = Math.max(2, radius * 0.16);
    context.beginPath();
    context.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
    context.stroke();
    context.lineWidth = Math.max(1.5, radius * 0.1);
    for (let index = 0; index < spokeCount; index += 1) {
      const angle = (index / spokeCount) * Math.PI * 2;
      context.beginPath();
      context.moveTo(Math.cos(angle) * radius * 0.2, Math.sin(angle) * radius * 0.2);
      context.lineTo(Math.cos(angle) * radius * 0.7, Math.sin(angle) * radius * 0.7);
      context.stroke();
    }
    const shade = context.createRadialGradient(-radius * 0.35, -radius * 0.4, radius * 0.1, 0, 0, radius);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
    shade.addColorStop(0.6, 'rgba(0, 0, 0, 0)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
    context.fillStyle = shade;
    context.fillRect(-radius, -radius, body.width, body.height);
    context.restore();

    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.strokeStyle = material.dark;
    context.lineWidth = 2;
    context.stroke();

    // The hub: a bright cap that shows which way the wheel is turning.
    context.beginPath();
    context.arc(0, 0, Math.max(2, radius * 0.2), 0, Math.PI * 2);
    context.fillStyle = material.light;
    context.fill();
  }

  /** The mark on a piece that says what it is: a motor's arrow, a magnet's poles, a spring's coil. */
  function drawMark(body, material) {
    const halfW = body.width * 0.5;
    const halfH = body.height * 0.5;
    const kind = body.kind;
    context.save();
    if (kind === 'motor') {
      context.strokeStyle = '#ffe6b0';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(0, 0, Math.min(halfW, halfH) * 0.62, -Math.PI * 0.5, Math.PI * 1.1);
      context.stroke();
      context.fillStyle = '#ffe6b0';
      context.beginPath();
      const tip = Math.min(halfW, halfH) * 0.62;
      const angle = -Math.PI * 0.5;
      context.moveTo(Math.cos(angle) * tip, Math.sin(angle) * tip);
      context.lineTo(Math.cos(angle + 2.5) * tip, Math.sin(angle + 2.5) * tip);
      context.lineTo(Math.cos(angle - 2.5) * tip, Math.sin(angle - 2.5) * tip);
      context.closePath();
      context.fill();
    } else if (kind === 'magnet') {
      context.fillStyle = '#0d3b33';
      context.fillRect(-halfW * 0.7, -halfH * 0.85, body.width * 0.7, body.height * 0.42);
      context.fillRect(halfW * 0.0, -halfH * 0.85, body.width * 0.7, body.height * 0.42);
      context.fillStyle = '#d9fff4';
      context.fillRect(-halfW * 0.7, -halfH * 0.85, body.width * 0.7, body.height * 0.2);
    } else if (kind === 'spring') {
      context.strokeStyle = '#ffdca8';
      context.lineWidth = 2;
      context.beginPath();
      const coils = 4;
      for (let index = 0; index <= coils * 8; index += 1) {
        const t = index / (coils * 8);
        const x = -halfW + t * body.width;
        const y = Math.sin(t * coils * Math.PI * 2) * halfH * 0.6;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    } else if (kind === 'rail') {
      context.strokeStyle = 'rgba(255, 236, 200, 0.6)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(-halfW + 4, 0);
      context.lineTo(halfW - 4, 0);
      context.stroke();
    }
    context.restore();
  }

  /** The load lines: bright strokes across a piece under load, showing the force in it. */
  function drawLoadLines(context, body, strain, material) {
    context.save();
    context.translate(body.x, body.y);
    context.rotate(body.angle);
    const halfW = body.width * 0.5;
    const halfH = body.height * 0.5;
    context.globalAlpha = 0.18 + strain * 0.6;
    context.strokeStyle = strain > 0.75 ? PALETTE.danger : material.light;
    context.lineWidth = 1 + strain * 2;
    const lines = Math.round(1 + strain * 4);
    for (let index = 0; index < lines; index += 1) {
      const t = (index + 1) / (lines + 1);
      const y = -halfH + t * body.height;
      context.beginPath();
      context.moveTo(-halfW + 2, y);
      context.lineTo(halfW - 2, y);
      context.stroke();
    }
    context.restore();
  }

  /** A piece that broke: shown as an outline, hollow, with its cracks wide. */
  function drawBroken(context, body, material) {
    context.save();
    context.translate(body.x, body.y);
    context.rotate(body.angle);
    context.globalAlpha = 0.35;
    context.setLineDash([4, 4]);
    context.strokeStyle = material.light;
    context.lineWidth = 1.5;
    context.strokeRect(-body.width * 0.5, -body.height * 0.5, body.width, body.height);
    context.setLineDash([]);
    context.restore();
  }

  /** The ghost of the piece about to be placed: translucent, with a dashed outline. */
  function drawGhost(ghost) {
    const material = materialOf(ghost.material);
    context.save();
    context.translate(ghost.x, ghost.y);
    context.rotate(ghost.angle);
    context.globalAlpha = 0.42;
    context.fillStyle = material.base;
    if (ghost.shape === SHAPE_CIRCLE) {
      context.beginPath();
      context.arc(0, 0, ghost.width * 0.5, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillRect(-ghost.width * 0.5, -ghost.height * 0.5, ghost.width, ghost.height);
    }
    context.globalAlpha = 0.95;
    context.setLineDash([6, 4]);
    context.strokeStyle = ghost.valid ? PALETTE.accent : PALETTE.danger;
    context.lineWidth = 2;
    if (ghost.shape === SHAPE_CIRCLE) {
      context.beginPath();
      context.arc(0, 0, ghost.width * 0.5, 0, Math.PI * 2);
      context.stroke();
    } else {
      context.strokeRect(-ghost.width * 0.5, -ghost.height * 0.5, ghost.width, ghost.height);
    }
    context.setLineDash([]);
    context.restore();
  }

  /** The link between two linked bodies: a spring drawn as a coil, a magnet drawn as a field. */
  function drawLink(link, a, b) {
    const pointA = { x: a.x + link.localA.x, y: a.y + link.localA.y };
    const pointB = { x: b.x + link.localB.x, y: b.y + link.localB.y };
    context.save();
    if (link.type === 'spring') {
      const deltaX = pointB.x - pointA.x;
      const deltaY = pointB.y - pointA.y;
      const len = Math.hypot(deltaX, deltaY) || 1;
      const coils = 9;
      context.strokeStyle = link.broken ? '#ff7a6b' : '#e9b06a';
      context.lineWidth = 2.4;
      context.beginPath();
      for (let index = 0; index <= coils * 8; index += 1) {
        const t = index / (coils * 8);
        const x = pointA.x + deltaX * t;
        const y = pointA.y + deltaY * t;
        const offset = Math.sin(t * coils * Math.PI * 2) * 7 * (1 - Math.abs(t - 0.5) * 0.6);
        const normalX = -deltaY / len;
        const normalY = deltaX / len;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x + normalX * offset, y + normalY * offset);
      }
      context.stroke();
    } else if (link.type === 'magnet') {
      context.strokeStyle = 'rgba(125, 227, 195, 0.55)';
      context.lineWidth = 1.6;
      context.setLineDash([5, 5]);
      context.beginPath();
      context.moveTo(pointA.x, pointA.y);
      context.lineTo(pointB.x, pointB.y);
      context.stroke();
      context.setLineDash([]);
    }
    context.restore();
  }

  return {
    FIELD,
    drawBackdrop,
    drawShadow,
    drawBody,
    drawGhost,
    drawLink,
    updateCorners,
    STEP,
  };
}
