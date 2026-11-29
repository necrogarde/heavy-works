// Rigid bodies: an oriented box with a position, an angle, a velocity, an angular velocity and a
// mass. Everything the engine needs to move a body lives here; the engine never touches a body
// directly, it goes through the functions below.
//
// A body's shape is a box of `width` x `height` around its centre of mass. Its four corners are
// recomputed from the angle whenever they are asked for, so a body can be rotated freely.
//
// Two kinds of body exist: static ones (ground, walls, a pinned part of a build) that never move,
// and dynamic ones, which are the pieces the player places. A body also carries the material it
// was made of, so the renderer knows how to draw it and the engine knows how it breaks.

import { add, cross, crossSV, dot, lengthSq, rotate, rotateInverse, sub, vec } from './vec2.js';

export const BODY_STATIC = 0;
export const BODY_DYNAMIC = 1;

/** Shapes a body can take. Boxes cover every piece in the palette; a circle covers wheels. */
export const SHAPE_BOX = 'box';
export const SHAPE_CIRCLE = 'circle';

let nextId = 1;

/**
 * A body.
 *   x, y          the position of the centre of mass, in world units
 *   angle         the rotation, radians
 *   width, height the box's size (or the circle's diameter for SHAPE_CIRCLE)
 *   density       kilograms per world unit squared; mass comes from it
 *   friction      how much it resists sliding
 *   restitution   how much it bounces (0 = dead, 1 = perfectly elastic)
 *   static        true when the body never moves
 */
export function createBody(options = {}) {
  const body = {
    id: nextId++,
    shape: options.shape ?? SHAPE_BOX,
    x: options.x ?? 0,
    y: options.y ?? 0,
    angle: options.angle ?? 0,
    width: options.width ?? 32,
    height: options.height ?? 32,
    vx: 0,
    vy: 0,
    angularVelocity: 0,
    density: options.density ?? 1,
    friction: options.friction ?? 0.6,
    restitution: options.restitution ?? 0.05,
    static: options.static === true,
    material: options.material ?? 'stone',
    kind: options.kind ?? 'block',
    // Gameplay data the engine ignores but the game and the renderer read.
    tag: options.tag ?? '',
    payload: options.payload ?? null,
    load: 0,
    broken: false,
    crackSeed: options.crackSeed ?? 0,
    // Set by the world each step: the last contact's impulse, for effects and sound.
    lastImpulse: 0,
    lastContactSpeed: 0,
  };
  body.mass = 0;
  body.invMass = 0;
  body.inertia = 0;
  body.invInertia = 0;
  computeMass(body);
  body.corners = [];
  body.radius = Math.sqrt(body.width * body.width + body.height * body.height) * 0.5;
  updateCorners(body);
  return body;
}

/** Recompute the mass and the rotational inertia from the area and the density. */
export function computeMass(body) {
  if (body.static) {
    body.mass = 0;
    body.invMass = 0;
    body.inertia = 0;
    body.invInertia = 0;
    return;
  }
  if (body.shape === SHAPE_CIRCLE) {
    const r = body.width * 0.5;
    body.mass = Math.PI * r * r * body.density;
    body.inertia = 0.5 * body.mass * r * r;
  } else {
    body.mass = body.width * body.height * body.density;
    body.inertia = (body.mass * (body.width * body.width + body.height * body.height)) / 12;
  }
  body.invMass = body.mass > 0 ? 1 / body.mass : 0;
  body.invInertia = body.inertia > 0 ? 1 / body.inertia : 0;
}

/** The four corners of a box body, in world space, in order. */
export function updateCorners(body) {
  const hw = body.width * 0.5;
  const hh = body.height * 0.5;
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const corners = body.corners;
  corners.length = 0;
  const local = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
  for (const point of local) {
    corners.push({ x: body.x + point.x * c - point.y * s, y: body.y + point.x * s + point.y * c });
  }
  return corners;
}

/** A point in the body's own frame. */
export function toLocal(body, worldPoint) {
  return rotateInverse(sub(worldPoint, { x: body.x, y: body.y }), body.angle);
}

/** A point in the body's frame put back into world space. */
export function toWorld(body, localPoint) {
  const r = rotate(localPoint, body.angle);
  return { x: body.x + r.x, y: body.y + r.y };
}

/** The body's axis-aligned box: what it occupies for broad-phase and for drawing. */
export function bounds(body) {
  if (body.shape === SHAPE_CIRCLE) {
    const r = body.width * 0.5;
    return { minX: body.x - r, maxX: body.x + r, minY: body.y - r, maxY: body.y + r };
  }
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const hw = body.width * 0.5;
  const hh = body.height * 0.5;
  const ex = Math.abs(c) * hw + Math.abs(s) * hh;
  const ey = Math.abs(s) * hw + Math.abs(c) * hh;
  return { minX: body.x - ex, maxX: body.x + ex, minY: body.y - ey, maxY: body.y + ey };
}

/** The body's velocity at a world point, from its linear and angular motion. */
export function velocityAt(body, point) {
  const r = sub(point, { x: body.x, y: body.y });
  const angular = crossSV(body.angularVelocity, r);
  return { x: body.vx + angular.x, y: body.vy + angular.y };
}

/** Apply a force at a point: the linear part and the torque it makes. */
export function applyForce(body, force, point) {
  if (body.static) return;
  body.vx += force.x * body.invMass;
  body.vy += force.y * body.invMass;
  const r = sub(point, { x: body.x, y: body.y });
  const torque = cross(r, force);
  body.angularVelocity += torque * body.invInertia;
}

/** Apply an impulse at a point (an impulse is a force times a time). */
export function applyImpulse(body, impulse, point) {
  if (body.static) return;
  body.vx += impulse.x * body.invMass;
  body.vy += impulse.y * body.invMass;
  const r = sub(point, { x: body.x, y: body.y });
  const torque = cross(r, impulse);
  body.angularVelocity += torque * body.invInertia;
}

/** How fast the body is moving, for sound and effects. */
export function speed(body) {
  return Math.sqrt(body.vx * body.vx + body.vy * body.vy);
}

/**
 * A body's world-space inertia tensor about a point that is not its centre: the parallel axis
 * theorem, needed when an impulse is applied off-centre and the body then spins about that point.
 */
export function inertiaAbout(body, point) {
  const r = sub(point, { x: body.x, y: body.y });
  return body.inertia + body.mass * lengthSq(r);
}

export function bodyDirection(body) {
  return { x: Math.cos(body.angle), y: Math.sin(body.angle) };
}

export function bodyPerpendicular(body) {
  return { x: -Math.sin(body.angle), y: Math.cos(body.angle) };
}

/** Whether a world point is inside the body. */
export function containsPoint(body, point) {
  const local = toLocal(body, point);
  if (body.shape === SHAPE_CIRCLE) {
    const r = body.width * 0.5;
    return local.x * local.x + local.y * local.y <= r * r;
  }
  return Math.abs(local.x) <= body.width * 0.5 + 1e-6 && Math.abs(local.y) <= body.height * 0.5 + 1e-6;
}

export { add, dot, sub, vec };
