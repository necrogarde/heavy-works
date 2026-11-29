// Vectors and small maths, written by hand: a 2D vector is a plain {x, y} and every operation
// returns a new one, so nothing is ever mutated by accident. The mutating forms used in the hot
// loop (addInto, scaleInto) write into a target object instead of allocating.

export const EPS = 1e-9;

export function vec(x = 0, y = 0) {
  return { x, y };
}

export function clone(a) {
  return { x: a.x, y: a.y };
}

export function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function mul(a, s) {
  return { x: a.x * s, y: a.y * s };
}

export function dot(a, b) {
  return a.x * b.x + a.y * b.y;
}

/** The z of the 2D cross product: positive when b is counter-clockwise from a. */
export function cross(a, b) {
  return a.x * b.y - a.y * b.x;
}

export function crossVS(a, s) {
  return { x: s * a.y, y: -s * a.x };
}

export function crossSV(s, a) {
  return { x: -s * a.y, y: s * a.x };
}

export function lengthSq(a) {
  return a.x * a.x + a.y * a.y;
}

export function length(a) {
  return Math.sqrt(a.x * a.x + a.y * a.y);
}

export function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

export function normalize(a) {
  const len = length(a);
  if (len < EPS) return { x: 0, y: 0 };
  return { x: a.x / len, y: a.y / len };
}

export function perpendicular(a) {
  return { x: -a.y, y: a.x };
}

/** Rotate a by `angle` radians (counter-clockwise in a y-up frame). */
export function rotate(a, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
}

/** Rotate a by -angle, which is how a world vector becomes a body's local one. */
export function rotateInverse(a, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: a.x * c + a.y * s, y: -a.x * s + a.y * c };
}

export function addInto(target, a) {
  target.x += a.x;
  target.y += a.y;
  return target;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

/** Wrap an angle into (-PI, PI]. */
export function wrapAngle(a) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x <= -Math.PI) x += Math.PI * 2;
  return x;
}

export function damp(current, target, smoothing, dt) {
  return lerp(current, target, 1 - Math.exp(-smoothing * dt));
}
