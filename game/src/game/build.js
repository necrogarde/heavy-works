// The build mode: the player chooses a piece from the toolbar, moves the mouse and places it in
// the scene. The piece to be placed follows the mouse as a translucent ghost; the left button
// puts it down, the right button takes one away, and R turns the ghost so a piece can be laid on
// its side.
//
// The mode keeps two lists: the pieces the player has placed (the build) and the bodies those
// pieces made in the world. Starting the simulation uses the bodies; going back to the editor
// puts the bodies back where the pieces say they are.

import { createBody, SHAPE_CIRCLE, updateCorners } from '../engine/body.js';
import { materialOf } from '../render/materials.js';
import { PIECE_KINDS, pieceOf } from './palette.js';
import { FIELD } from '../render/scene.js';

/** How much a turn rotates the ghost, in radians. */
export const ROTATION_STEP = Math.PI / 8;

/** The pieces the player has placed: where they are and how they are turned. */
export function createBuild() {
  const pieces = [];
  const state = {
    /** The ghost: the piece waiting to be placed. */
    ghost: null,
    /** The piece under the mouse, when there is one. */
    hovered: null,
    /** The number of pieces the player has placed. */
    count: 0,
    /** The index of the piece the player has selected in the toolbar. */
    selected: 0,
    /** The angle the ghost is turned to. */
    angle: 0,
    /** Set when the ghost cannot be placed where it is. */
    invalid: false,
  };

  function reset() {
    pieces.length = 0;
    state.ghost = null;
    state.hovered = null;
    state.count = 0;
    state.angle = 0;
  }

  /** A piece record: what was placed, where, and how it is turned. */
  function addPiece(kind, x, y, angle) {
    const piece = pieceOf(kind);
    const record = {
      kind,
      x,
      y,
      angle,
      width: piece.width,
      height: piece.height,
      material: piece.material,
      behaviour: piece.behaviour,
      body: null,
    };
    pieces.push(record);
    state.count = pieces.length;
    return record;
  }

  /** The piece nearest a point, within a radius. */
  function pieceAt(x, y) {
    let best = null;
    let bestDistance = Infinity;
    for (const piece of pieces) {
      const dx = piece.x - x;
      const dy = piece.y - y;
      const distance = Math.hypot(dx, dy);
      const reach = Math.max(piece.width, piece.height) * 0.6 + 10;
      if (distance < reach && distance < bestDistance) {
        bestDistance = distance;
        best = piece;
      }
    }
    return best;
  }

  /** Take a piece away. */
  function removePiece(piece) {
    const index = pieces.indexOf(piece);
    if (index >= 0) pieces.splice(index, 1);
    state.count = pieces.length;
  }

  /** Turn the ghost, or the piece under the mouse. */
  function rotate(direction = 1) {
    state.angle += ROTATION_STEP * direction;
    if (state.angle > Math.PI) state.angle -= Math.PI * 2;
    if (state.angle < -Math.PI) state.angle += Math.PI * 2;
    const hovered = pieceAt(state.ghost?.x ?? 0, state.ghost?.y ?? 0);
    if (hovered !== null) hovered.angle += ROTATION_STEP * direction;
  }

  /** The ghost, ready to be drawn. */
  function updateGhost(worldPoint, kind) {
    const piece = pieceOf(kind);
    const ghost = {
      x: worldPoint.x,
      y: worldPoint.y,
      angle: state.angle,
      width: piece.width,
      height: piece.height,
      material: piece.material,
      shape: piece.behaviour === 'wheel' ? SHAPE_CIRCLE : 'box',
      valid: true,
    };
    state.ghost = ghost;
    return ghost;
  }

  /** Whether the ghost is over a piece that is already there: it may not be placed then. */
  function checkValidity(world, worldPoint) {
    const ghost = state.ghost;
    if (ghost === null) return true;
    if (worldPoint.x < 8 || worldPoint.x > FIELD.width - 8 || worldPoint.y < 8 || worldPoint.y > FIELD.height - 8) {
      ghost.valid = false;
      return false;
    }
    for (const body of world.bodies) {
      if (body.tag === 'ground') continue;
      if (Math.abs(body.x - worldPoint.x) < (body.width + ghost.width) * 0.4 && Math.abs(body.y - worldPoint.y) < (body.height + ghost.height) * 0.4) {
        ghost.valid = false;
        return false;
      }
    }
    ghost.valid = true;
    return true;
  }

  return {
    state,
    pieces,
    reset,
    addPiece,
    removePiece,
    pieceAt,
    rotate,
    updateGhost,
    checkValidity,
  };
}

/**
 * Put a placed piece into the world as a body. Special pieces bring their behaviour with them:
 * a wheel becomes a circle, a motor and a magnet become links to the nearest piece, and a spring
 * becomes a launcher.
 */
export function materialisePiece(world, piece) {
  const material = materialOf(piece.material);
  const isWheel = piece.behaviour === 'wheel';
  // A motor is bolted down: it is the fixed power source a vehicle turns around.
  const isMotor = piece.behaviour === 'motor';

  const body = world.addBody({
    shape: isWheel ? SHAPE_CIRCLE : 'box',
    static: isMotor,
    x: piece.x,
    y: piece.y,
    angle: piece.angle,
    width: piece.width,
    height: isWheel ? piece.width : piece.height,
    density: material.density,
    friction: material.friction,
    restitution: material.restitution,
    material: piece.material,
    kind: piece.kind,
    tag: 'piece',
    crackSeed: (piece.x * 31 + piece.y * 17) | 0,
  });
  body.isWheel = isWheel;
  body.behaviour = piece.behaviour;
  body.strength = material.strength;
  body.pieceRef = piece;
  // A wheel is part of a vehicle when there is a chassis near it; that is what the challenges
  // and the camera read to follow the machine the player built.
  if (isWheel) {
    body.vehicleRole = 'wheel';
    for (const other of world.bodies) {
      if (other === body || other.tag === 'ground') continue;
      if (Math.abs(other.y - body.y) < 70 && Math.abs(other.x - body.x) < 110) {
        body.vehicleRole = 'wheel';
        other.vehicleRole = other.vehicleRole ?? 'chassis';
        break;
      }
    }
  }
  piece.body = body;
  updateCorners(body);
  return body;
}

/**
 * The links that make the special pieces work: a magnet pulls the metal around it, a motor
 * turns what it is bolted to, and a spring holds whatever is put on it.
 */
export function connectSpecialPieces(world, piece) {
  const body = piece.body;
  if (body === undefined || body === null) return;

  if (piece.behaviour === 'magnet') {
    // A magnet reaches for the nearest metal piece.
    let best = null;
    let bestDistance = 220;
    for (const other of world.bodies) {
      if (other === body || other.tag === 'ground') continue;
      if (!['steel', 'copper'].includes(other.material)) continue;
      const distance = Math.hypot(other.x - body.x, other.y - body.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = other;
      }
    }
    if (best !== null) {
      world.addLink({
        a: body,
        b: best,
        type: 'magnet',
        restLength: bestDistance,
        stiffness: 900,
        maxForce: 420,
      });
      body.magnetTarget = best;
    }
  }

  if (piece.behaviour === 'wheel') {
    // A wheel is bolted to the nearest piece that can carry it: the spring is a suspension,
    // holding the wheel close while letting it turn freely.
    let best = null;
    let bestDistance = 130;
    for (const other of world.bodies) {
      if (other === body || other.tag === 'ground' || other.isWheel) continue;
      const distance = Math.hypot(other.x - body.x, other.y - body.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = other;
      }
    }
    if (best !== null) {
      // The mounting point is stored in the chassis's own frame, so the wheel follows a turning
      // chassis instead of sliding off it.
      const dx = body.x - best.x;
      const dy = body.y - best.y;
      const c = Math.cos(-best.angle);
      const s = Math.sin(-best.angle);
      world.addLink({
        a: best,
        b: body,
        type: 'axle',
        localA: { x: dx * c - dy * s, y: dx * s + dy * c },
        stiffness: 0.75,
      });
      body.chassisRef = best;
    }
  }

  if (piece.behaviour === 'motor') {
    // A motor drives every wheel it can reach, so a two-wheel chassis goes straight instead of
    // twisting around one spinning tyre. Without a wheel nearby it becomes a small hinge motor.
    const wheels = [];
    for (const other of world.bodies) {
      if (other === body || other.tag === 'ground' || other.static || !other.isWheel) continue;
      if (Math.hypot(other.x - body.x, other.y - body.y) < 130) wheels.push(other);
    }
    if (wheels.length > 0) {
      for (const wheel of wheels) {
        world.addLink({ a: body, b: wheel, type: 'motor', powered: true, power: 7.5, stiffness: 8 });
      }
      body.motorTarget = wheels[0];
    } else {
      let best = null;
      let bestDistance = 90;
      for (const other of world.bodies) {
        if (other === body || other.tag === 'ground' || other.static) continue;
        const distance = Math.hypot(other.x - body.x, other.y - body.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = other;
        }
      }
      if (best !== null) {
        world.addLink({ a: body, b: best, type: 'motor', powered: false, power: 7.5, restAngle: 0, stiffness: 8, damping: 4 });
        body.motorTarget = best;
      }
    }
  }
}

/** Remove a piece's body and its links from the world. */
export function dematerialisePiece(world, piece) {
  if (piece.body === null || piece.body === undefined) return;
  world.removeBody(piece.body);
  piece.body = null;
}

/**
 * A starter build for the sandbox: a small workshop of pieces the player can pick apart and
 * rebuild, so the sandbox is never an empty screen.
 */
export function seedStarterBuild(build) {
  build.reset();
  const column = (x, count) => {
    for (let index = 0; index < count; index += 1) {
      build.addPiece(PIECE_KINDS.BLOCK, x, FIELD.groundY - 22 - index * 46, 0);
    }
  };
  column(240, 3);
  column(300, 2);
  build.addPiece(PIECE_KINDS.BEAM, 520, FIELD.groundY - 60, 0);
  build.addPiece(PIECE_KINDS.WHEEL, 470, FIELD.groundY - 24, 0);
  build.addPiece(PIECE_KINDS.WHEEL, 570, FIELD.groundY - 24, 0);
  build.addPiece(PIECE_KINDS.PLATE, 760, FIELD.groundY - 300, 0);
  build.addPiece(PIECE_KINDS.GLASS, 760, FIELD.groundY - 262, 0);
  return build;
}
