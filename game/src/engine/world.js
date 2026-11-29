// The simulation: the bodies, the contacts between them, the solver that pushes them apart, and
// the constraints that give the special pieces their behaviour (a spring stretches, a motor
// turns, a magnet pulls).
//
// The integration is a semi-implicit Euler step at a fixed rate: velocity first, then position.
// Contacts are found with a broad phase (bounding boxes) and a narrow phase (the SAT test), then
// resolved with impulses over several iterations, so a stack of blocks settles instead of jittering.

import { applyImpulse, bounds, createBody, SHAPE_CIRCLE, updateCorners, velocityAt } from './body.js';
import { collide, CONTACT_SLOP, overlapsBounds } from './collision.js';
import { clamp, cross, dot, sub } from './vec2.js';

/** The simulation's fixed step, in seconds. */
export const STEP = 1 / 60;

/** How many times the contacts are solved per step. */
export const SOLVER_ITERATIONS = 12;

/** How much of a contact's overlap is pushed out in one step. */
const BAUMGARTE = 0.16;

/** The most speed a body can reach, so nothing falls forever. */
const MAX_SPEED = 900;

/** The most a body can spin, in radians a second. */
const MAX_SPIN = 22;

/** The events the world reports back to the game. */
export const EVENT_IMPACT = 1;
export const EVENT_BROKE = 2;
export const EVENT_GOAL = 4;

/** One contact between two bodies, kept between steps so warm starting is possible. */
class Contact {
  constructor(a, b, manifold, previous = null) {
    this.a = a;
    this.b = b;
    this.normal = manifold.normal;
    this.depth = manifold.depth;
    this.points = manifold.contacts.map((contact, index) => ({
      ...contact,
      rA: { x: 0, y: 0 },
      rB: { x: 0, y: 0 },
      // A resting stack needs the impulses of the last step as its starting point: without
      // warm starting, every step re-solves the whole stack from zero and the stack creeps.
      normalImpulse: previous?.points[index]?.normalImpulse ?? 0,
      tangentImpulse: previous?.points[index]?.tangentImpulse ?? 0,
      massNormal: 0,
      massTangent: 0,
      bias: 0,
    }));
    this.friction = Math.sqrt(a.friction * b.friction);
    this.restitution = Math.max(a.restitution, b.restitution);
    this.key = `${a.id}:${b.id}`;
  }

  /** Re-apply the impulses carried over from the previous step before solving again. */
  warmStart() {
    const tangent = { x: -this.normal.y, y: this.normal.x };
    for (const point of this.points) {
      const ix = this.normal.x * point.normalImpulse + tangent.x * point.tangentImpulse;
      const iy = this.normal.y * point.normalImpulse + tangent.y * point.tangentImpulse;
      applyImpulse(this.a, { x: -ix, y: -iy }, point.point);
      applyImpulse(this.b, { x: ix, y: iy }, point.point);
    }
  }
}

/**
 * The world: everything that exists and everything that happens to it.
 *   bodies        every body, static and dynamic
 *   links         the constraints between bodies (springs, motors, magnets, welds)
 *   gravity       the acceleration, in world units a second squared
 */
export function createWorld(options = {}) {
  const bodies = [];
  const links = [];
  const events = [];
  const gravity = options.gravity ?? { x: 0, y: 900 };
  /** The contacts of the last step, kept so their impulses can warm-start the next one. */
  let previousContacts = new Map();

  const state = {
    bodies,
    links,
    events,
    time: 0,
    impactImpulse: 0,
    impactPoint: null,
    impactBody: null,
    goalMet: false,
    brokeCount: 0,
  };

  /**
   * Add a body to the world. It takes the options a body is made of and builds the body itself,
   * so no caller has to remember to create one.
   */
  function addBody(options) {
    const body = options.corners !== undefined ? options : createBody(options);
    bodies.push(body);
    return body;
  }

  function removeBody(body) {
    const index = bodies.indexOf(body);
    if (index >= 0) bodies.splice(index, 1);
    for (let link = links.length - 1; link >= 0; link -= 1) {
      if (links[link].a === body || links[link].b === body) links.splice(link, 1);
    }
  }

  /** A link between two bodies: a spring, a motor, a magnet or a weld. */
  function addLink(link) {
    links.push({
      a: link.a,
      b: link.b,
      type: link.type ?? 'spring',
      restLength: link.restLength ?? 0,
      stiffness: link.stiffness ?? 40,
      damping: link.damping ?? 4,
      restAngle: link.restAngle ?? 0,
      maxForce: link.maxForce ?? Infinity,
      strength: link.strength ?? Infinity,
      localA: link.localA ?? { x: 0, y: 0 },
      localB: link.localB ?? { x: 0, y: 0 },
      powered: link.powered ?? false,
      power: link.power ?? 0,
      broken: false,
      strain: 0,
    });
    return links[links.length - 1];
  }

  function removeLink(link) {
    const index = links.indexOf(link);
    if (index >= 0) links.splice(index, 1);
  }

  /** Every body whose bounding box overlaps the given one, without the pair itself. */
  function nearby(body) {
    const list = [];
    for (const other of bodies) {
      if (other === body) continue;
      if (!overlapsBounds(body, other)) continue;
      list.push(other);
    }
    return list;
  }

  /** The solver's mass terms for a contact point, and its bias. */
  function prepareContact(contact) {
    const { a, b } = contact;
    for (const point of contact.points) {
      point.rA = sub(point.point, { x: a.x, y: a.y });
      point.rB = sub(point.point, { x: b.x, y: b.y });
      const rnA = cross(point.rA, contact.normal);
      const rnB = cross(point.rB, contact.normal);
      const kn = a.invMass + b.invMass + rnA * rnA * a.invInertia + rnB * rnB * b.invInertia;
      point.massNormal = kn > 0 ? 1 / kn : 0;

      const tangent = { x: -contact.normal.y, y: contact.normal.x };
      const rtA = cross(point.rA, tangent);
      const rtB = cross(point.rB, tangent);
      const kt = a.invMass + b.invMass + rtA * rtA * a.invInertia + rtB * rtB * b.invInertia;
      point.massTangent = kt > 0 ? 1 / kt : 0;

      const relative = sub(velocityAt(b, point.point), velocityAt(a, point.point));
      const separating = dot(relative, contact.normal);
      point.relativeVelocity = separating;
      // A body that is already moving apart keeps a little of its speed (restitution), unless it
      // was resting: restitution is dropped for slow contacts so blocks do not buzz on the ground.
      point.restitutionBias = separating < -70 && contact.restitution > 0 ? contact.restitution * separating : 0;
      point.bias = -BAUMGARTE * Math.max(0, contact.depth - CONTACT_SLOP) / STEP;
    }
  }

  /** Solve the contacts of one step: push the bodies apart, then slow them down where they rub. */
  function solveContacts(dt, contactCache) {
    for (const contact of contactCache) {
      const { a, b, normal } = contact;
      const tangent = { x: -normal.y, y: normal.x };

      // Normal impulses, one point at a time, with the accumulated impulse kept.
      for (const point of contact.points) {
        const relative = sub(velocityAt(b, point.point), velocityAt(a, point.point));
        const separating = dot(relative, normal);
        let lambda = -(separating + point.bias + point.restitutionBias) * point.massNormal;
        const old = point.normalImpulse;
        point.normalImpulse = Math.max(0, old + lambda);
        lambda = point.normalImpulse - old;
        const impulse = { x: normal.x * lambda, y: normal.y * lambda };
        applyImpulse(a, { x: -impulse.x, y: -impulse.y }, point.point);
        applyImpulse(b, impulse, point.point);
      }

      // Friction, along the tangent, limited by the friction cone.
      for (const point of contact.points) {
        const relative = sub(velocityAt(b, point.point), velocityAt(a, point.point));
        const tangentSpeed = dot(relative, tangent);
        let lambda = -tangentSpeed * point.massTangent;
        const maxFriction = contact.friction * point.normalImpulse;
        const old = point.tangentImpulse;
        point.tangentImpulse = clamp(old + lambda, -maxFriction, maxFriction);
        lambda = point.tangentImpulse - old;
        const impulse = { x: tangent.x * lambda, y: tangent.y * lambda };
        applyImpulse(a, { x: -impulse.x, y: -impulse.y }, point.point);
        applyImpulse(b, impulse, point.point);
      }
    }
  }

  /** The constraints: springs, motors, magnets and welds. */
  function solveLinks(dt) {
    for (const link of links) {
      if (link.broken) continue;
      const { a, b } = link;
      if (link.type === 'spring') {
        const pointA = { x: a.x + link.localA.x, y: a.y + link.localA.y };
        const pointB = { x: b.x + link.localB.x, y: b.y + link.localB.y };
        const delta = sub(pointB, pointA);
        const len = Math.sqrt(delta.x * delta.x + delta.y * delta.y);
        if (len < 1e-6) continue;
        const direction = { x: delta.x / len, y: delta.y / len };
        const relative = sub(velocityAt(b, pointB), velocityAt(a, pointA));
        const speed = dot(relative, direction);
        const stretch = len - link.restLength;
        const force = link.stiffness * stretch + link.damping * speed;
        const magnitude = clamp(force, -link.maxForce, link.maxForce);
        link.strain = Math.abs(stretch) / Math.max(1, link.restLength);
        if (link.strain > link.strength) {
          link.broken = true;
          events.push({ type: 'break', link });
          continue;
        }
        const impulse = { x: direction.x * magnitude * dt, y: direction.y * magnitude * dt };
        applyImpulse(a, { x: -impulse.x, y: -impulse.y }, pointA);
        applyImpulse(b, impulse, pointB);
      } else if (link.type === 'motor') {
        if (link.powered) {
          // A bolted motor drives its wheel towards a steady spin. The ground's friction turns
          // that spin into motion; the spring holding the wheel to the chassis pulls the rest.
          const response = Math.min(1, link.stiffness * dt);
          if (!b.static) b.angularVelocity += (link.power - b.angularVelocity) * response;
          // The spin is also felt by whatever the wheel carries: a steady, capped push in the
          // rolling direction, so a vehicle drives predictably instead of shaking itself apart.
          const carrier = b.chassisRef;
          if (carrier !== undefined && carrier !== null && !carrier.static && carrier.vx < 260) {
            carrier.vx += link.power * 32 * dt;
          }
          continue;
        }
        // A motor turns one body relative to the other, towards a wanted angle.
        let difference = link.restAngle - (b.angle - a.angle);
        while (difference > Math.PI) difference -= Math.PI * 2;
        while (difference < -Math.PI) difference += Math.PI * 2;
        const relative = b.angularVelocity - a.angularVelocity;
        const torque = difference * link.stiffness - relative * link.damping;
        const impulse = torque * dt;
        if (!a.static) a.angularVelocity -= impulse * a.invInertia;
        if (!b.static) b.angularVelocity += impulse * b.invInertia;
      } else if (link.type === 'axle') {
        // An axle holds a wheel at a fixed point of its chassis but lets it spin freely. Only
        // the linear motion is tied: the wheel's angular velocity is its own.
        const c = Math.cos(a.angle);
        const s = Math.sin(a.angle);
        const pointA = {
          x: a.x + link.localA.x * c - link.localA.y * s,
          y: a.y + link.localA.x * s + link.localA.y * c,
        };
        const total = a.invMass + b.invMass;
        if (total <= 0) continue;
        const raw = { x: b.x - pointA.x, y: b.y - pointA.y };
        // A hard limit on the correction keeps a big impact from launching the whole vehicle.
        const separation = Math.hypot(raw.x, raw.y);
        const cap = separation > 8 ? 8 / separation : 1;
        const delta = { x: raw.x * cap, y: raw.y * cap };
        const share = Math.min(0.5, Math.max(0, link.stiffness));
        a.x += delta.x * share * (a.invMass / total);
        a.y += delta.y * share * (a.invMass / total);
        b.x -= delta.x * share * (b.invMass / total);
        b.y -= delta.y * share * (b.invMass / total);
        updateCorners(a);
        updateCorners(b);
      } else if (link.type === 'magnet') {
        const pointA = { x: a.x + link.localA.x, y: a.y + link.localA.y };
        const pointB = { x: b.x + link.localB.x, y: b.y + link.localB.y };
        const delta = sub(pointB, pointA);
        const len = Math.sqrt(delta.x * delta.x + delta.y * delta.y);
        if (len > link.restLength * 3) continue;
        const direction = { x: delta.x / len, y: delta.y / len };
        const pull = clamp(link.stiffness * (link.restLength - len), -link.maxForce, 0);
        const impulse = { x: direction.x * pull * dt, y: direction.y * pull * dt };
        applyImpulse(a, impulse, pointA);
        applyImpulse(b, { x: -impulse.x, y: -impulse.y }, pointB);
      } else if (link.type === 'weld') {
        const pointA = { x: a.x + link.localA.x, y: a.y + link.localA.y };
        const pointB = { x: b.x + link.localB.x, y: b.y + link.localB.y };
        const relative = sub(velocityAt(b, pointB), velocityAt(a, pointA));
        const impulse = { x: -relative.x * b.invMass * 0.5, y: -relative.y * b.invMass * 0.5 };
        applyImpulse(a, { x: -impulse.x, y: -impulse.y }, pointA);
        applyImpulse(b, impulse, pointB);
      }
    }
  }

  /**
   * One step of the simulation. `dt` is the fixed step; the caller decides how many steps a
   * frame holds. Returns the events that happened (impact, break, goal) as an array.
   */
  function step(dt = STEP) {
    events.length = 0;
    state.time += dt;

    // 1. The forces: gravity, and the wheels that roll by friction against the ground.
    for (const body of bodies) {
      body.lastImpulse = 0;
      body.lastContactSpeed = 0;
      if (body.static) continue;
      body.vy += gravity.y * dt;
      body.vx += gravity.x * dt;
      // Air drag keeps the pieces from drifting forever.
      body.vx *= 1 - Math.min(0.5, 0.12 * dt);
      body.vy *= 1 - Math.min(0.5, 0.05 * dt);
      body.angularVelocity *= 1 - Math.min(0.5, 0.08 * dt);
    }

    // 2. The wheels: a wheel's spin comes from the ground pushing it, not from a motor. The
    // contact's own friction does most of the work; this only adds the rolling resistance that
    // a tyre has, so a wheel slows down instead of running on forever.
    for (const body of bodies) {
      if (body.static || body.shape !== SHAPE_CIRCLE) continue;
      if (!body.isWheel) continue;
      const ground = findGround(body);
      if (ground === null) continue;
      const contactPoint = { x: body.x, y: body.y + body.width * 0.5 };
      const surface = velocityAt(ground, contactPoint);
      // The slip between the tyre and the ground: how much the tyre is dragged sideways.
      const slip = surface.x - body.vx;
      if (Math.abs(slip) < 1e-4) continue;
      const grip = clamp(body.friction * 2.2, 0, 1);
      // The tyre is dragged along by the ground, and it spins to match.
      const push = slip * grip * 0.22;
      body.vx += push;
      body.angularVelocity += (push * body.width * 0.5 * body.invInertia) / Math.max(0.001, body.mass);
      if (Math.abs(slip) > 90) {
        events.push({ type: 'impact', body, impulse: Math.abs(slip) * body.mass * 0.5, point: contactPoint });
      }
    }

    // 3. Integrate: velocity first, then position (semi-implicit Euler).
    for (const body of bodies) {
      if (body.static) continue;
      const speedSq = body.vx * body.vx + body.vy * body.vy;
      if (speedSq > MAX_SPEED * MAX_SPEED) {
        const scale = MAX_SPEED / Math.sqrt(speedSq);
        body.vx *= scale;
        body.vy *= scale;
      }
      if (body.angularVelocity > MAX_SPIN) body.angularVelocity = MAX_SPIN;
      if (body.angularVelocity < -MAX_SPIN) body.angularVelocity = -MAX_SPIN;
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      body.angle += body.angularVelocity * dt;
      updateCorners(body);
    }

    // 4. The contacts: find them, then solve them.
    const contactCache = [];
    const currentContacts = new Map();
    for (let index = 0; index < bodies.length; index += 1) {
      const a = bodies[index];
      for (let other = index + 1; other < bodies.length; other += 1) {
        const b = bodies[other];
        if (a.static && b.static) continue;
        if (!overlapsBounds(a, b)) continue;
        const manifold = collide(a, b);
        if (manifold === null) continue;
        const key = `${a.id}:${b.id}`;
        const contact = new Contact(a, b, manifold, previousContacts.get(key));
        contactCache.push(contact);
        currentContacts.set(key, contact);
      }
    }
    previousContacts = currentContacts;

    for (const contact of contactCache) {
      prepareContact(contact);
      contact.warmStart();
    }

    // The impulses are solved over several iterations: the first pushes the bodies apart, the
    // later ones spread the push along a stack of blocks.
    for (let iteration = 0; iteration < SOLVER_ITERATIONS; iteration += 1) {
      solveContacts(dt, contactCache);
    }

    // 5. The constraints, after the contacts: a spring should not push a block out of its stack.
    solveLinks(dt);

    // 6. The report: the impacts worth hearing about and seeing.
    for (const contact of contactCache) {
      let total = 0;
      let speed = 0;
      for (const point of contact.points) {
        total += point.normalImpulse;
        speed = Math.max(speed, Math.abs(point.relativeVelocity));
      }
      contact.a.lastImpulse = Math.max(contact.a.lastImpulse, total);
      contact.b.lastImpulse = Math.max(contact.b.lastImpulse, total);
      contact.a.lastContactSpeed = Math.max(contact.a.lastContactSpeed, speed);
      contact.b.lastContactSpeed = Math.max(contact.b.lastContactSpeed, speed);
      if (total > 12 && speed > 55) {
        const point = contact.points[0].point;
        events.push({ type: 'impact', body: contact.b, other: contact.a, impulse: total, speed, point });
        if (total > state.impactImpulse) {
          state.impactImpulse = total;
          state.impactPoint = point;
          state.impactBody = contact.b;
        }
      }
    }

    for (const body of bodies) {
      body.load *= 0.9;
    }

    return events;
  }

  /** The static body a wheel is standing on, or null. */
  function findGround(body) {
    const bottom = { x: body.x, y: body.y + body.width * 0.5 + 2 };
    let best = null;
    let bestDistance = Infinity;
    for (const other of bodies) {
      if (other === body || !other.static) continue;
      const box = bounds(other);
      if (bottom.x < box.minX - 2 || bottom.x > box.maxX + 2) continue;
      const distance = Math.abs(box.maxY - bottom.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = other;
      }
    }
    return bestDistance < 6 ? best : null;
  }

  /** The bodies that moved a lot, for the load display. */
  function updateLoads() {
    for (const body of bodies) {
      if (body.static) continue;
      body.load = Math.min(1, body.lastImpulse / Math.max(1, body.mass * 900 * STEP * 10));
    }
  }

  return {
    state,
    // The lists are exposed directly as well as through state, so the game code can clear them
    // and read them without going through the state object.
    bodies,
    links,
    addBody,
    removeBody,
    addLink,
    removeLink,
    nearby,
    step,
    updateLoads,
    gravity,
  };
}
