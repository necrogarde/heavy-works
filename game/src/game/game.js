// The game: the modes, the rules that tie the pieces to the objectives, and the state that
// moves between them. It owns the world, the build, the challenge and the score, and it is the
// only place that knows what "playing" means.
//
// Three screens: the title, the build (the editor) and the run (the simulation). The player
// builds in the editor, presses play, and the build turns into a live simulation; the objective
// watches what happens and the result is shown when it is won or lost.

import { buildVehicle, readVehicle, isVehicle } from './vehicle.js';
import { CHALLENGES, GOAL_KINDS, createChallengeState, updateChallenge } from './challenges.js';
import { connectSpecialPieces, materialisePiece } from './build.js';
import { FIELD } from '../render/scene.js';

export const MODE = { TITLE: 'title', BUILD: 'build', RUN: 'run', RESULT: 'result' };

/** How many times its own weight a piece can take before it breaks, times its material strength. */
export const BREAK_IMPULSE = 60;

/** The goal zone of the "drop" challenge: a ring on the ground. */
const ZONE = { x: 900, y: FIELD.groundY - 16, radius: 52 };

export function createGame(world, build, random, makeGround = null) {
  const state = {
    mode: MODE.TITLE,
    challengeIndex: 0,
    challenge: null,
    pieces: 0,
    elapsed: 0,
    score: 0,
    stars: 0,
    /** The vehicle that was last seen in the world, so its progress can be read. */
    vehicle: null,
    /** The stack of blocks a challenge watches. */
    stack: null,
    /** The goal zone of the drop challenge. */
    zone: ZONE,
    /** The message shown in the middle of the screen. */
    message: null,
    messageTime: 0,
  };

  /** The objective states, one per challenge, so the progress of each is remembered. */
  const challengeStates = CHALLENGES.map((challenge) => createChallengeState(challenge));

  function currentChallengeState() {
    return challengeStates[state.challengeIndex];
  }

  function setMessage(text, seconds = 2.2) {
    state.message = text;
    state.messageTime = seconds;
  }

  /**
   * Rebuild every body from the build. The ground belongs to the world, not to a run, so it is
   * put back first; the pieces are then made into bodies and their links connected.
   */
  function syncWorld() {
    world.bodies.length = 0;
    world.links.length = 0;
    if (makeGround !== null) makeGround();
    for (const piece of build.pieces) materialisePiece(world, piece);
    for (const piece of build.pieces) connectSpecialPieces(world, piece);
  }

  /** Load a challenge: clear the world, put its pieces down, and get ready to run. */
  function loadChallenge(index) {
    state.challengeIndex = Math.max(0, Math.min(CHALLENGES.length - 1, index));
    const challenge = CHALLENGES[state.challengeIndex];
    state.challenge = challenge;
    const challengeState = challengeStates[state.challengeIndex];
    challengeState.progress = 0;
    challengeState.elapsed = 0;
    challengeState.won = false;
    challengeState.lost = false;
    state.elapsed = 0;
    state.vehicle = null;
    state.stack = null;
    state.mode = MODE.BUILD;
    build.reset();
    seedChallenge(build, challenge);
    syncWorld();
    return challenge;
  }

  /** The pieces each challenge starts with: a setup the player improves on. */
  function seedChallenge(build, challenge) {
    if (challenge.kind === GOAL_KINDS.STAND || challenge.kind === GOAL_KINDS.TOPPLE) {
      // A stack of blocks that has to stand, or has to fall.
      for (let index = 0; index < 5; index += 1) {
        build.addPiece('block', 420, FIELD.groundY - 22 - index * 46, 0);
      }
      if (challenge.kind === GOAL_KINDS.TOPPLE) {
        // A weight held high: the player can aim it, or simply let it drop on the stack.
        build.addPiece('weight', 420, FIELD.groundY - 360, 0);
      }
    } else if (challenge.kind === GOAL_KINDS.DISTANCE) {
      // A vehicle with one motor: it rolls, and the player can add wheels to keep it upright.
      build.addPiece('beam', 260, FIELD.groundY - 60, 0);
      build.addPiece('wheel', 196, FIELD.groundY - 24, 0);
      build.addPiece('wheel', 324, FIELD.groundY - 24, 0);
      build.addPiece('motor', 260, FIELD.groundY - 66, 0);
    } else if (challenge.kind === GOAL_KINDS.LIFT) {
      // Two piers ninety units apart, with the span left for the player to build.
      build.addPiece('block', 540, FIELD.groundY - 22, 0);
      build.addPiece('block', 540, FIELD.groundY - 68, 0);
      build.addPiece('block', 630, FIELD.groundY - 22, 0);
      build.addPiece('block', 630, FIELD.groundY - 68, 0);
    } else if (challenge.kind === GOAL_KINDS.COUNT) {
      // A ball above the ring, with a shelf nearby: drop it in, or build a ramp to it.
      build.addPiece('ball', ZONE.x, FIELD.groundY - 250, 0);
      build.addPiece('plate', ZONE.x - 130, FIELD.groundY - 320, 0);
      build.addPiece('block', ZONE.x - 30, FIELD.groundY - 22, 0);
    }
  }

  /** Start a run: the world is rebuilt from the build, with the ground left in place. */
  function startRun() {
    syncWorld();
    state.elapsed = 0;
    state.vehicle = null;
    state.stack = null;
    state.mode = MODE.RUN;
    return state.mode;
  }

  /** Put the bodies back: the build is the truth, the world is rebuilt from it. */
  function stopRun() {
    state.mode = MODE.BUILD;
    state.elapsed = 0;
    state.vehicle = null;
    syncWorld();
  }

  /** Watch the challenge through the simulation and report what happened. */
  function watch(dt) {
    const challengeState = currentChallengeState();
    if (challengeState.won || challengeState.lost) {
      state.elapsed += dt;
      return;
    }
    state.elapsed += dt;

    const vehicle = readVehicle(world, state.vehicle);
    if (vehicle !== null) state.vehicle = vehicle;

    const context = {
      vehicle: state.vehicle,
      startX: state.vehicle?.startX ?? 0,
      tipped: state.vehicle?.tipped ?? false,
      tower: readTower(),
      stack: readStack(),
      span: readSpan(),
      ball: readBall(),
      zone: state.zone,
    };

    updateChallenge(challengeState, world, context, dt);
    if (challengeState.won) {
      state.mode = MODE.RESULT;
      state.score += 100;
      setMessage('OBJECTIVE MET', 3);
    } else if (challengeState.lost) {
      state.mode = MODE.RESULT;
      setMessage('THE BUILD FAILED', 3);
    }
  }

  /** The tower of the standing challenge: its height and whether anything fell. */
  function readTower() {
    const blocks = build.pieces.filter((piece) => piece.kind === 'block' || piece.kind === 'plate');
    if (blocks.length === 0) return null;
    let top = Infinity;
    let fallen = false;
    for (const piece of blocks) {
      const body = piece.body;
      if (body === null || body === undefined) continue;
      if (body.y < top) top = body.y;
      // A piece that has fallen is one that dropped well below where it was placed.
      if (body.y > piece.y + 70 || Math.abs(body.angle) > 0.8) fallen = true;
    }
    if (top === -Infinity) return null;
    return { top, fallen, height: FIELD.groundY - top };
  }

  /** The stack of the topple challenge: has it fallen over? */
  function readStack() {
    const blocks = build.pieces.filter((piece) => piece.kind === 'block');
    if (blocks.length === 0) return null;
    let toppled = false;
    let tallest = Infinity;
    for (const piece of blocks) {
      const body = piece.body;
      if (body === null || body === undefined) continue;
      if (Math.abs(body.angle) > 0.6) toppled = true;
      if (body.y < tallest) tallest = body.y;
    }
    return { toppled, tallest };
  }

  /** The span of the bridge challenge: does it hold the gap, or has it collapsed? */
  function readSpan() {
    const pieces = build.pieces.filter((piece) => piece.kind === 'beam' || piece.kind === 'plate');
    if (pieces.length === 0) return null;
    let holding = false;
    let collapsed = false;
    for (const piece of pieces) {
      const body = piece.body;
      if (body === null || body === undefined) continue;
      // A span that has dropped to the ground has collapsed.
      if (body.y > FIELD.groundY - 40) collapsed = true;
      // A span that is still up and is not touching the ground is holding.
      if (body.y < FIELD.groundY - 60 && Math.abs(body.angle) < 0.5) holding = true;
    }
    return { holding, collapsed };
  }

  /** The ball of the drop challenge. */
  function readBall() {
    for (const piece of build.pieces) {
      if (piece.kind !== 'ball') continue;
      const body = piece.body;
      if (body === null || body === undefined) continue;
      return { x: body.x, y: body.y, speed: Math.hypot(body.vx, body.vy) };
    }
    return null;
  }

  /** The score of a finished run: how well the build did. */
  function scoreOf(challengeState) {
    if (challengeState.won) return 100 + Math.round(challengeState.best);
    return 0;
  }

  return {
    state,
    challengeStates,
    currentChallengeState,
    syncWorld,
    loadChallenge,
    startRun,
    stopRun,
    watch,
    scoreOf,
    setMessage,
    isVehicle,
    buildVehicle,
    ZONE,
    random,
  };
}
