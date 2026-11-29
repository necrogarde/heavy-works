// The vehicle: a chassis with wheels that actually roll. The player assembles one from the same
// pieces as everything else (a beam for the chassis, wheels for the tyres), and the vehicle
// module knows how to read one out of the world: where it is, how fast it is going, and whether
// it has tipped over.
//
// It also builds a ready-made vehicle, which is what the challenges and the screenshot scenes
// start from, so a player can play at once instead of assembling from nothing.

import { PIECE_KINDS, pieceOf } from './palette.js';
import { SHAPE_CIRCLE } from '../engine/body.js';
import { materialOf } from '../render/materials.js';
import { FIELD } from '../render/scene.js';

/** The pieces that make up a vehicle: the chassis and its wheels. */
export const VEHICLE_PARTS = [
  { kind: PIECE_KINDS.BEAM, role: 'chassis', offsetX: 0, offsetY: 0 },
  { kind: PIECE_KINDS.WHEEL, role: 'wheel', offsetX: -62, offsetY: 30 },
  { kind: PIECE_KINDS.WHEEL, role: 'wheel', offsetX: 62, offsetY: 30 },
];

/** How far a vehicle may tip before it counts as fallen over. */
export const TIP_ANGLE = 0.9;

/**
 * A body that belongs to a vehicle: the chassis and the wheels are grouped so the vehicle can be
 * read as one thing.
 */
export function tagVehicle(body, role) {
  body.vehicleRole = role;
  return body;
}

/**
 * Build a vehicle in the world: a chassis and its wheels, with the wheels held to the chassis by
 * a motor link so they roll with it and the whole thing tips as one.
 */
export function buildVehicle(world, options = {}) {
  const x = options.x ?? FIELD.width * 0.3;
  const y = options.y ?? FIELD.groundY - 60;
  const scale = options.scale ?? 1;
  const chassisPiece = pieceOf(PIECE_KINDS.BEAM);
  const wheelPiece = pieceOf(PIECE_KINDS.WHEEL);

  const chassis = world.addBody({
    shape: 'box',
    x,
    y,
    width: chassisPiece.width * scale,
    height: chassisPiece.height * scale,
    density: materialOf(chassisPiece.material).density,
    friction: chassisPiece.material === 'steel' ? 0.4 : 0.5,
    restitution: 0.05,
    material: chassisPiece.material,
    kind: 'chassis',
    tag: 'vehicle',
  });
  tagVehicle(chassis, 'chassis');

  const wheels = [];
  const offsets = [-0.48, 0.48];
  for (let index = 0; index < offsets.length; index += 1) {
    const wheel = world.addBody({
      shape: SHAPE_CIRCLE,
      x: x + offsets[index] * chassisPiece.width * scale,
      y: y + (chassisPiece.height * 0.5 + wheelPiece.width * 0.5 + 2) * scale,
      width: wheelPiece.width * scale,
      height: wheelPiece.width * scale,
      density: materialOf(wheelPiece.material).density,
      friction: 1.05,
      restitution: 0.28,
      material: wheelPiece.material,
      kind: 'wheel',
      tag: 'vehicle',
    });
    wheel.isWheel = true;
    tagVehicle(wheel, 'wheel');
    wheels.push(wheel);

    // The link that holds the wheel to the chassis: it lets the wheel turn and the chassis
    // roll, but keeps them together.
    world.addLink({
      a: chassis,
      b: wheel,
      type: 'motor',
      restAngle: 0,
      stiffness: 26,
      damping: 3.2,
    });
  }

  return { chassis, wheels, bodies: [chassis, ...wheels], startX: x };
}

/**
 * Read the vehicle out of a world: the chassis that carries the tag, its wheels, and the state
 * the challenges watch (how far it has gone, whether it has tipped).
 */
export function readVehicle(world, previous) {
  let chassis = null;
  const wheels = [];
  for (const body of world.bodies) {
    // Player-built pieces carry the role too: a tag would only recognise a ready-made vehicle.
    if (body.vehicleRole === 'chassis') chassis = body;
    else if (body.vehicleRole === 'wheel') wheels.push(body);
  }
  if (chassis === null) return null;

  const startX = previous?.startX ?? chassis.x;
  const tipped = Math.abs(chassis.angle) > TIP_ANGLE;
  const speed = Math.hypot(chassis.vx, chassis.vy);

  return {
    chassis,
    wheels,
    x: chassis.x,
    y: chassis.y,
    angle: chassis.angle,
    startX,
    distance: Math.max(0, chassis.x - startX),
    speed,
    tipped,
    flipped: Math.abs(chassis.angle) > Math.PI * 0.75,
  };
}

/**
 * A catapult: a spring that fires what it holds. It is the piece that makes a vehicle launch,
 * and it is what the "drop" challenge is built around.
 */
export function buildCatapult(world, options = {}) {
  const x = options.x ?? FIELD.width * 0.7;
  const y = options.y ?? FIELD.groundY - 40;
  const springPiece = pieceOf(PIECE_KINDS.SPRING);
  const body = world.addBody({
    shape: 'box',
    x,
    y,
    width: springPiece.width,
    height: springPiece.height,
    density: materialOf(springPiece.material).density,
    friction: 0.5,
    restitution: 0.1,
    material: springPiece.material,
    kind: 'spring',
    tag: 'catapult',
  });
  return body;
}

/**
 * The parts a player must place for a vehicle to count as one: at least one wheel and something
 * to carry it. This is what the build mode checks.
 */
export function isVehicle(bodies) {
  let wheels = 0;
  let chassis = 0;
  for (const body of bodies) {
    if (body.kind === 'wheel' || body.kind === 'ball') wheels += 1;
    else chassis += 1;
  }
  return wheels >= 1 && chassis >= 1;
}
