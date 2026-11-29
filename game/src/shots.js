// The screenshot scenes. Each one puts the game into a real state and lets the real simulation
// run forward, so the frames are what the game actually looks like and not a drawing of it.
//
//   ?shot=title   the title screen, with the name of the game and the objectives
//   ?shot=build   the build mode: the toolbar, the ghost of a piece, a half-finished build
//   ?shot=play    the run: a vehicle hitting a tower, with debris and particles
//   ?shot=result  the end of a challenge, won or lost
//
// The same seed always gives the same frame, which is what makes the captures repeatable.

import { PIECES, PIECE_KINDS } from './game/palette.js';
import { CHALLENGES } from './game/challenges.js';
import { MODE } from './game/game.js';
import { FIELD } from './render/scene.js';
import { materialOf } from './render/materials.js';
import { STEP } from './engine/world.js';

/** How many seconds of simulation the play scene runs before it is captured. */
const PLAY_SECONDS = 2.05;

/** How many seconds the build scene settles before it is captured. */
const BUILD_SECONDS = 1.4;

/**
 * Stage a scene. `kit` is everything main.js owns: the world, the build, the game and the
 * effects. The scene is set up, the simulation is run forward, and the game is left in the state
 * the shot should show.
 */
export function stageShot(name, kit) {
  switch (name) {
    case 'build':
      stageBuild(kit);
      break;
    case 'play':
      stagePlay(kit);
      break;
    case 'result':
      stageResult(kit);
      break;
    default:
      stageTitle(kit);
      break;
  }

  // Let the effects settle so the frame is not full of first-frame noise.
  kit.effects.update(0.016);
}

/** The kit's own helpers, filled in by main.js: putting a piece into the world and the ground. */
export function bindKit(kit) {
  kit.makeGround = () => kit.makeGroundBody();
  kit.materialise = (worldRef, piece) => kit.materialisePiece(worldRef, piece);
  kit.connect = (worldRef, piece) => kit.connectPiece(worldRef, piece);
  return kit;
}

/** Empty the world and put the ground back. */
function resetWorld(kit) {
  const { world } = kit;
  world.bodies.length = 0;
  world.links.length = 0;
  kit.makeGround();
}

/** Put the build's pieces into the world. */
function buildWorld(kit) {
  for (const piece of kit.build.pieces) kit.materialise(kit.world, piece);
  for (const piece of kit.build.pieces) kit.connect(kit.world, piece);
}

/** The title screen. */
function stageTitle(kit) {
  const { game, build, world } = kit;
  game.state.mode = MODE.TITLE;
  game.state.challenge = null;
  game.state.message = null;
  build.reset();
  resetWorld(kit);

  // The title is shown over a workshop: a few pieces resting on the ground.
  const { addPiece } = build;
  addPiece(PIECE_KINDS.BLOCK, 200, FIELD.groundY - 22, 0);
  addPiece(PIECE_KINDS.BLOCK, 200, FIELD.groundY - 68, 0);
  addPiece(PIECE_KINDS.PLATE, 200, FIELD.groundY - 106, 0);
  addPiece(PIECE_KINDS.BEAM, 520, FIELD.groundY - 60, 0);
  addPiece(PIECE_KINDS.WHEEL, 470, FIELD.groundY - 24, 0);
  addPiece(PIECE_KINDS.WHEEL, 570, FIELD.groundY - 24, 0);
  addPiece(PIECE_KINDS.BLOCK, 900, FIELD.groundY - 22, 0);
  addPiece(PIECE_KINDS.BLOCK, 900, FIELD.groundY - 68, 0);
  buildWorld(kit);
  for (let index = 0; index < 60; index += 1) world.step(STEP);
}

/**
 * The build mode: a half-finished build, the toolbar, the ghost of a piece the player is about
 * to place, and the objective panel open on the right.
 */
function stageBuild(kit) {
  const { world, build, game, palette, controls, hudState } = kit;

  game.state.mode = MODE.BUILD;
  game.state.challenge = CHALLENGES[0];
  game.state.message = null;

  build.reset();
  resetWorld(kit);

  // A tower the player has started: a wide base of blocks, a plate, and a narrower stack on
  // top of it. It is the shape a real builder would try: a broad foot and a narrow top.
  for (const x of [270, 342]) {
    for (let level = 0; level < 3; level += 1) {
      build.addPiece(PIECE_KINDS.BLOCK, x, FIELD.groundY - 22 - level * 46, 0);
    }
  }
  build.addPiece(PIECE_KINDS.PLATE, 306, FIELD.groundY - 143, 0);
  for (let level = 0; level < 3; level += 1) {
    build.addPiece(PIECE_KINDS.BLOCK, 306, FIELD.groundY - 172 - level * 46, 0);
  }
  build.addPiece(PIECE_KINDS.PLATE, 306, FIELD.groundY - 293, 0);
  build.addPiece(PIECE_KINDS.BLOCK, 306, FIELD.groundY - 322, 0);

  // A vehicle being put together, a wheel waiting to be fixed on.
  build.addPiece(PIECE_KINDS.BEAM, 640, FIELD.groundY - 60, 0);
  build.addPiece(PIECE_KINDS.WHEEL, 572, FIELD.groundY - 24, 0);
  build.addPiece(PIECE_KINDS.WHEEL, 708, FIELD.groundY - 24, 0);

  // A glass panel and a plate, off to the side.
  build.addPiece(PIECE_KINDS.GLASS, 920, FIELD.groundY - 36, 0);
  build.addPiece(PIECE_KINDS.PLATE, 920, FIELD.groundY - 79, 0);

  buildWorld(kit);

  // The piece in hand: the mouse is over a spot where a plate is about to go.
  palette.select(PIECE_KINDS.PLATE);
  build.state.angle = 0;
  const ghostPoint = { x: 520, y: FIELD.groundY - 150 };
  build.updateGhost(ghostPoint, PIECE_KINDS.PLATE);
  build.checkValidity(world, ghostPoint);

  // The pointer sits over the field, so the ghost is drawn.
  if (controls !== undefined) controls.pointer.inside = true;
  hudState.hovered = PIECES.findIndex((piece) => piece.kind === PIECE_KINDS.PLATE);

  // The editor is frozen: the pieces stay where the builder put them.
}

/**
 * The run: a vehicle hitting a tower of blocks, with dust, debris and an impact. The scene is
 * set up and the real simulation is run forward, so the debris and the particles are what the
 * engine produced.
 */
function stagePlay(kit) {
  const { world, build, game, effects } = kit;

  game.state.mode = MODE.BUILD;
  game.state.challenge = CHALLENGES[1];
  game.state.message = null;
  build.reset();
  resetWorld(kit);

  // A vehicle: a beam chassis with two wheels, set up to drive to the right.
  build.addPiece(PIECE_KINDS.BEAM, 330, FIELD.groundY - 60, 0);
  build.addPiece(PIECE_KINDS.WHEEL, 262, FIELD.groundY - 24, 0);
  build.addPiece(PIECE_KINDS.WHEEL, 398, FIELD.groundY - 24, 0);

  // A tower of blocks in its way, with a plate on top: it is about to be hit.
  for (let level = 0; level < 5; level += 1) {
    build.addPiece(PIECE_KINDS.BLOCK, 640, FIELD.groundY - 22 - level * 46, 0);
  }
  build.addPiece(PIECE_KINDS.PLATE, 640, FIELD.groundY - 235, 0);

  // A second, taller stack further along, already hit and falling.
  for (let level = 0; level < 4; level += 1) {
    build.addPiece(PIECE_KINDS.BLOCK, 900, FIELD.groundY - 22 - level * 46, 0.05);
  }

  // A wrecking weight on a beam arm, up in the air, about to fall.
  build.addPiece(PIECE_KINDS.BEAM, 1090, FIELD.groundY - 330, 0.18);
  build.addPiece(PIECE_KINDS.WEIGHT, 1148, FIELD.groundY - 360, 0);

  buildWorld(kit);

  // Run the simulation forward until the vehicle has hit the tower.
  const limit = PLAY_SECONDS / STEP;
  for (let index = 0; index < limit; index += 1) {
    const events = world.step(STEP);
    for (const event of events) {
      if (event.type === 'impact') {
        const reference = Math.max(1, (event.body?.mass ?? 1000) * 900 * STEP * 12);
        const strength = Math.min(1, event.impulse / reference);
        const material = materialOf(event.body?.material ?? 'wood');
        effects.impact(event.point.x, event.point.y, event.impulse, material.base, 6 + strength * 12);
        effects.addShake(strength * 9);
        if (strength > 0.62) effects.shockwave(event.point.x, event.point.y);
      }
    }
    // The effects age with the simulation, so only the dust of the last moment is still there.
    effects.update(STEP);
    // The vehicle is pushed forward, so it drives into the tower.
    for (const body of world.bodies) {
      if (body.vehicleRole === 'chassis' || body.isWheel) body.vx = 190;
    }
  }

  game.state.mode = MODE.RUN;
  game.state.challengeIndex = 2;
  game.state.challenge = CHALLENGES[2];
  game.state.elapsed = PLAY_SECONDS;

  // The camera has followed the crash: it sits on the wreckage, with the HUD left in place.
  const zoom = 1.22;
  const scale = Math.min(kit.canvas.width / FIELD.width, kit.canvas.height / FIELD.height) * zoom;
  kit.view.zoom = zoom;
  kit.view.camX = Math.max(
    kit.canvas.width - FIELD.width * scale,
    Math.min(0, kit.canvas.width * 0.5 - 790 * scale),
  );
  kit.view.camY = Math.max(
    kit.canvas.height - FIELD.height * scale,
    Math.min(0, kit.canvas.height * 0.5 - 520 * scale),
  );
}

/** The end of a challenge: the result panel, over a scene that has just been won. */
function stageResult(kit) {
  const { world, build, game, effects } = kit;

  game.state.mode = MODE.BUILD;
  game.state.challenge = CHALLENGES[0];
  build.reset();
  resetWorld(kit);

  // A tower that is still standing after the clock ran out, set to the left of the result panel.
  for (let level = 0; level < 6; level += 1) {
    build.addPiece(PIECE_KINDS.BLOCK, 250, FIELD.groundY - 22 - level * 46, 0);
  }
  build.addPiece(PIECE_KINDS.PLATE, 250, FIELD.groundY - 281, 0);
  build.addPiece(PIECE_KINDS.BEAM, 720, FIELD.groundY - 60, 0);
  build.addPiece(PIECE_KINDS.WHEEL, 662, FIELD.groundY - 24, 0);
  build.addPiece(PIECE_KINDS.WHEEL, 778, FIELD.groundY - 24, 0);
  build.addPiece(PIECE_KINDS.WEIGHT, 960, FIELD.groundY - 23, 0);

  buildWorld(kit);
  for (let index = 0; index < BUILD_SECONDS / STEP; index += 1) world.step(STEP);

  // The challenge is won: the panel says so.
  const challengeState = game.currentChallengeState();
  challengeState.won = true;
  challengeState.progress = challengeState.challenge.target;
  challengeState.elapsed = challengeState.challenge.target;
  game.state.mode = MODE.RESULT;
  game.state.message = null;
}
