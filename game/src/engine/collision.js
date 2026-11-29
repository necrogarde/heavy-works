// Collision detection and the contacts it produces.
//
// Every shape in this game is a box or a circle, so there are three cases: box against box (the
// separating axis test between two oriented rectangles), circle against box, and circle against
// circle.
//
// A collision produces a manifold: the normal that pushes the bodies apart, the depth of the
// overlap, and one or two contact points. One point is enough for a body resting on the ground;
// two points stop a body from rocking on a corner, which is what keeps a stack of blocks quiet.
//
// The box test follows the usual polygon algorithm. The reference box is the one whose face the
// contact lies on, the incident box is the one that pushed into it, and the incident face is
// clipped against the reference face to give the contact points. That order matters: choosing the
// separating axis by the smallest overlap alone would lay a block that rests on another on its
// side, and the stack would fall apart.

import { dot, rotate, rotateInverse, sub } from './vec2.js';
import { SHAPE_BOX, SHAPE_CIRCLE, bounds } from './body.js';

/** How many contact points a manifold keeps. */
export const MAX_CONTACTS = 2;

/** The separation allowed between two bodies before they are considered touching. */
export const CONTACT_SLOP = 0.5;

/** A contact point: where it is, and how deep the bodies overlap there. */
function makeContact(point, depth, id) {
  return { point, depth, id, normalImpulse: 0, tangentImpulse: 0 };
}

/** The two axes of a box, in world space. */
function axesOf(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return [
    { x: c, y: s },
    { x: -s, y: c },
  ];
}

/** How far a box reaches along an axis, from its centre. */
function projectionRadius(body, axis) {
  const [u, v] = axesOf(body);
  return Math.abs(dot(axis, u)) * body.width * 0.5 + Math.abs(dot(axis, v)) * body.height * 0.5;
}

/**
 * The corners of a box, in world space, in the order that makes the outward normal of an edge
 * read as its direction turned a quarter turn to the left: the world runs with y downwards, so
 * the corners wind clockwise on the screen.
 */
function cornersOf(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const hw = body.width * 0.5;
  const hh = body.height * 0.5;
  const local = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
  const out = [];
  for (const point of local) {
    out.push({ x: body.x + point.x * c - point.y * s, y: body.y + point.x * s + point.y * c });
  }
  return out;
}

/**
 * The outward normal of the edge from `current` to `next`, for a box whose corners wind the way
 * `cornersOf` gives them.
 */
function edgeNormal(current, next) {
  const edge = sub(next, current);
  const length = Math.sqrt(edge.x * edge.x + edge.y * edge.y);
  if (length < 1e-9) return { x: 0, y: 0 };
  return { x: edge.y / length, y: -edge.x / length };
}

/**
 * The face of a box whose outward normal points the closest to `normal`: the edge and its
 * normal.
 */
function findFace(corners, normal) {
  let bestIndex = 0;
  let bestDot = -Infinity;
  for (let index = 0; index < corners.length; index += 1) {
    const current = corners[index];
    const next = corners[(index + 1) % corners.length];
    const alignment = dot(edgeNormal(current, next), normal);
    if (alignment > bestDot) {
      bestDot = alignment;
      bestIndex = index;
    }
  }
  const current = corners[bestIndex];
  const next = corners[(bestIndex + 1) % corners.length];
  return { index: bestIndex, v1: current, v2: next, normal: edgeNormal(current, next) };
}

/**
 * The face of `reference` that the body `incident` runs into, and how far apart they are along
 * that face.
 *
 * For each face of the reference box, the deepest point of the incident box along the face's
 * inward normal is found: that is the point that comes closest to the face, and the distance from
 * it to the face is the separation. A positive separation is a gap and a negative one is an
 * overlap. The face with the greatest separation is the one the two boxes meet on, which is what
 * keeps a box resting on another box resting on it rather than on its side.
 */
function referenceFaceOf(reference, incident) {
  const referenceCorners = cornersOf(reference);
  const incidentCorners = cornersOf(incident);
  let best = null;
  let bestSeparation = -Infinity;
  for (let index = 0; index < referenceCorners.length; index += 1) {
    const v1 = referenceCorners[index];
    const v2 = referenceCorners[(index + 1) % referenceCorners.length];
    const outward = edgeNormal(v1, v2);
    // The point of the incident box that comes closest to the face: the corner that reaches
    // furthest along the face's inward normal.
    let deepest = incidentCorners[0];
    let deepestProjection = Infinity;
    for (const corner of incidentCorners) {
      const projection = dot(sub(corner, v1), outward);
      if (projection < deepestProjection) {
        deepestProjection = projection;
        deepest = corner;
      }
    }
    const separation = deepestProjection;
    if (separation > bestSeparation) {
      bestSeparation = separation;
      best = { v1, v2, normal: outward };
    }
  }
  if (best === null) return null;
  return { face: best, separation: bestSeparation };
}

/**
 * The separating axis test between two oriented boxes.
 *
 * Both boxes are tried as the reference, and the one that gives the greater separation wins:
 * that is the box whose face the contact lies on.
 */
function boxBox(a, b) {
  const asReference = referenceFaceOf(a, b);
  const bsReference = referenceFaceOf(b, a);

  if (asReference === null || bsReference === null) return null;

  // The two candidates: A's face against B, and B's face against A. The one with the greater
  // separation is the reference, because it is the face the two boxes meet on.
  const useA = asReference.separation >= bsReference.separation;
  const reference = useA ? a : b;
  const incident = useA ? b : a;
  const referenceFace = useA ? asReference.face : bsReference.face;
  const separation = useA ? asReference.separation : bsReference.separation;

  // The boxes have to overlap for them to meet at all.
  if (separation > CONTACT_SLOP) return null;

  // The incident face: the one of the incident box whose outward normal runs against the
  // reference face's, which is the face the two boxes meet on.
  const incidentFace = findFace(cornersOf(incident), { x: -referenceFace.normal.x, y: -referenceFace.normal.y });

  // The normal of the manifold points from A to B. The reference face's outward normal points
  // away from the reference box, so it points from A to B when the reference box is A and from B
  // to A when it is B.
  const normal = useA
    ? { x: referenceFace.normal.x, y: referenceFace.normal.y }
    : { x: -referenceFace.normal.x, y: -referenceFace.normal.y };

  // Clip the incident face against the side planes of the reference face.
  const tangent = { x: -referenceFace.normal.y, y: referenceFace.normal.x };
  const origin = { x: reference.x, y: reference.y };
  const start = dot(sub(referenceFace.v1, origin), tangent);
  const end = dot(sub(referenceFace.v2, origin), tangent);
  const lower = Math.min(start, end);
  const upper = Math.max(start, end);

  let points = [incidentFace.v1, incidentFace.v2];
  points = clipToLine(points, { x: -tangent.x, y: -tangent.y }, -lower, origin);
  if (points.length < 2) return null;
  points = clipToLine(points, tangent, upper, origin);
  if (points.length < 2) return null;

  // The two clips can emit the same corner twice. A duplicated contact applies its impulse
  // twice, which makes a resting stack creep sideways, so keep only distinct points.
  const unique = [];
  for (const point of points) {
    if (unique.some((kept) => Math.abs(kept.x - point.x) < 0.01 && Math.abs(kept.y - point.y) < 0.01)) {
      continue;
    }
    unique.push(point);
  }
  points = unique.slice(0, MAX_CONTACTS);
  if (points.length < 2) return null;

  // The contact points: those of the clipped incident face that are behind the reference face.
  const referenceSide = dot(sub(referenceFace.v1, origin), referenceFace.normal);
  const contacts = [];
  let depth = 0;
  for (const point of points) {
    const separation = dot(sub(point, origin), referenceFace.normal) - referenceSide;
    if (separation > CONTACT_SLOP) continue;
    contacts.push(makeContact(point, -separation, contacts.length));
    if (-separation > depth) depth = -separation;
  }
  if (contacts.length === 0) return null;

  return { normal, depth, contacts, reference, incident };
}

/**
 * Clip a list of points against a half-plane: keep the points whose projection on the axis is
 * below the limit, and cut the ones that cross it.
 */
function clipToLine(points, axis, limit, origin) {
  const out = [];
  const distance = (point) => dot(sub(point, origin), axis) - limit;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const dCurrent = distance(current);
    const dNext = distance(next);
    if (dCurrent <= 0) out.push(current);
    if (dCurrent * dNext < 0) {
      const t = dCurrent / (dCurrent - dNext);
      out.push({
        x: current.x + (next.x - current.x) * t,
        y: current.y + (next.y - current.y) * t,
      });
    }
  }
  return out;
}

/** A circle against an oriented box: the closest point on the box to the circle's centre. */
function circleBox(circle, box) {
  const local = rotateInverse(sub({ x: circle.x, y: circle.y }, { x: box.x, y: box.y }), box.angle);
  const hw = box.width * 0.5;
  const hh = box.height * 0.5;
  const radius = circle.width * 0.5;
  const clampedX = Math.max(-hw, Math.min(hw, local.x));
  const clampedY = Math.max(-hh, Math.min(hh, local.y));
  const inside = local.x === clampedX && local.y === clampedY;

  let localNormal;
  let depth;
  if (inside) {
    const dx = hw - Math.abs(local.x);
    const dy = hh - Math.abs(local.y);
    if (dx < dy) {
      localNormal = { x: local.x >= 0 ? 1 : -1, y: 0 };
      depth = radius + dx;
    } else {
      localNormal = { x: 0, y: local.y >= 0 ? 1 : -1 };
      depth = radius + dy;
    }
  } else {
    const dx = local.x - clampedX;
    const dy = local.y - clampedY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > radius) return null;
    localNormal = { x: dx / dist, y: dy / dist };
    depth = radius - dist;
  }

  // The normal points from the circle towards the box: it is the direction the circle has to be
  // pushed in to leave the box.
  const normal = rotate(localNormal, box.angle);
  const point = {
    x: box.x + clampedX * Math.cos(box.angle) - clampedY * Math.sin(box.angle),
    y: box.y + clampedX * Math.sin(box.angle) + clampedY * Math.cos(box.angle),
  };
  return { normal, depth, contacts: [makeContact(point, depth, 0)], reference: box, incident: circle };
}

/** A circle against a circle: they touch when the centres are closer than the radii add up. */
function circleCircle(a, b) {
  const delta = sub({ x: b.x, y: b.y }, { x: a.x, y: a.y });
  const dist = Math.sqrt(delta.x * delta.x + delta.y * delta.y);
  const radiusA = a.width * 0.5;
  const radiusB = b.width * 0.5;
  const overlap = radiusA + radiusB - dist;
  if (overlap <= 0) return null;
  const normal = dist > 1e-6 ? { x: delta.x / dist, y: delta.y / dist } : { x: 0, y: 1 };
  const point = { x: a.x + normal.x * radiusA, y: a.y + normal.y * radiusA };
  return { normal, depth: overlap, contacts: [makeContact(point, overlap, 0)], reference: a, incident: b };
}

/**
 * The manifold between two bodies, or null when they do not touch. The normal always points from
 * `a` to `b`, so the solver knows which body to push.
 */
export function collide(a, b) {
  let result = null;
  if (a.shape === SHAPE_BOX && b.shape === SHAPE_BOX) result = boxBox(a, b);
  else if (a.shape === SHAPE_CIRCLE && b.shape === SHAPE_CIRCLE) result = circleCircle(a, b);
  else if (a.shape === SHAPE_BOX && b.shape === SHAPE_CIRCLE) {
    // A is the box and B is the circle: the direction the circle has to be pushed in to leave
    // the box is the normal from A to B.
    const found = circleBox(b, a);
    if (found !== null) {
      result = { normal: found.normal, depth: found.depth, contacts: found.contacts, reference: a, incident: b };
    }
  } else {
    // A is the circle and B is the box: the normal has to point from the circle to the box.
    const found = circleBox(a, b);
    if (found !== null) {
      const normal = { x: -found.normal.x, y: -found.normal.y };
      result = {
        normal,
        depth: found.depth,
        contacts: found.contacts.map((contact) => ({ ...contact, normal })),
        reference: b,
        incident: a,
      };
    }
  }
  if (result === null) return null;
  return result;
}

/** A cheap test used by the broad phase: do the two bodies' bounding boxes overlap at all? */
export function overlapsBounds(a, b) {
  const ba = bounds(a);
  const bb = bounds(b);
  return ba.minX <= bb.maxX && bb.minX <= ba.maxX && ba.minY <= bb.maxY && bb.minY <= ba.maxY;
}

export { SHAPE_BOX, SHAPE_CIRCLE };
