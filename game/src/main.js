// The boot and the one loop. The game reads its input every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there.
//
// The screens are: the title, the build (the editor), the run (the simulation) and the result.
// The mode buttons in the top bar are part of the canvas, so the pointer is read against the
// drawn buttons.
//
// ?seed=N fixes the randomness. ?shot=title|build|play|result (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.

import { STEP } from './engine/world.js';
import { createRandom } from './util/rng.js';
import { createWorld } from './engine/world.js';
import { createAudio, SFX } from './audio/sfx.js';
import { createMusic } from './audio/music.js';
import { ACTION, createControls } from './input/controls.js';
import { createSceneRenderer, FIELD } from './render/scene.js';
import { createEffects } from './render/effects.js';
import { createHud, challengeCardRect } from './render/hud.js';
import { createPalette, PIECES, PIECE_KINDS } from './game/palette.js';
import { createBuild, dematerialisePiece, materialisePiece, connectSpecialPieces, seedStarterBuild } from './game/build.js';
import { CHALLENGES } from './game/challenges.js';
import { BREAK_IMPULSE, MODE, createGame } from './game/game.js';
import { materialOf } from './render/materials.js';
import { bindKit, stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const context = canvas.getContext('2d');

const random = createRandom(seed);
const world = createWorld();
const scene = createSceneRenderer(context);
const hud = createHud(context);
const effects = createEffects(createRandom(seed + 991));
const palette = createPalette();
const build = createBuild();
const audio = createAudio();
const music = createMusic(createRandom(seed + 7717));
const game = createGame(world, build, random, makeGround);

/** The view: the camera, which follows the action. */
const view = { x: 0, y: 0, scale: 1, camX: 0, camY: 0, shakeX: 0, shakeY: 0, zoom: 1 };

/** The state the HUD draws from. */
const hudState = {
  mode: MODE.TITLE,
  pieces: 0,
  elapsed: 0,
  hovered: -1,
  hoverButton: null,
};

/** The buttons of the top bar, in field coordinates; the pointer is tested against them. */
const BUTTONS = {
  goals: { x: 1000, y: 10, w: 82, h: 32 },
  reset: { x: 1092, y: 10, w: 82, h: 32 },
  play: { x: 1180, y: 10, w: 82, h: 32 },
};

/** The toolbar slots, in field coordinates, so the pointer can pick a piece. */
const TOOLBAR_SLOT = { x: 16, y: 70, size: 36, slot: 46 };

/** The challenge list, shown when the player picks an objective. */
let challengeListOpen = false;
let challengeListSelected = 0;

function resize() {
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(window.innerWidth * ratio);
  const height = Math.round(window.innerHeight * ratio);
  canvas.width = width;
  canvas.height = height;
  view.scale = Math.min(width / FIELD.width, height / FIELD.height);
  view.x = (width - FIELD.width * view.scale) * 0.5;
  view.y = (height - FIELD.height * view.scale) * 0.5;
  view.camX = view.x;
  view.camY = view.y;
}
resize();
window.addEventListener('resize', resize);

/**
 * The pointer's position in field coordinates. The interface is drawn in the unzoomed field,
 * so this is the same space the toolbar and the buttons are measured in.
 */
function fieldPoint() {
  return {
    x: (controls.pointer.x - view.x) / view.scale,
    y: (controls.pointer.y - view.y) / view.scale,
  };
}

/**
 * The pointer's position in world coordinates: where a piece would be put down. The camera's
 * zoom is taken into account, so the ghost lands exactly under the mouse.
 */
function worldPoint() {
  const scale = cameraScale();
  return {
    x: (controls.pointer.x - view.camX) / scale,
    y: (controls.pointer.y - view.camY) / scale,
  };
}

/** Whether a point is inside a rectangle, in field coordinates. */
function inside(point, rect) {
  return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
}

const controls = createControls(canvas);

/** The ground: the floor the world rests on. It is a static body, always there. */
function makeGround() {
  const ground = world.addBody({
    static: true,
    x: FIELD.width * 0.5,
    y: FIELD.groundY + 60,
    width: FIELD.width + 200,
    height: 120,
    friction: 0.92,
    restitution: 0.02,
    material: 'stone',
    kind: 'ground',
    tag: 'ground',
  });
  return ground;
}
makeGround();

/** Put the starter pieces of the sandbox into the world, so the editor is never empty. */
function seedSandbox() {
  seedStarterBuild(build);
  for (const piece of build.pieces) materialisePiece(world, piece);
}

/** The pieces the player has placed, mirrored into the world when the sandbox is loaded. */
function syncWorldToBuild() {
  game.syncWorld();
}

/**
 * The camera: it follows the action and zooms in on it, so a machine driving across the field
 * stays big enough to read, and the shot of a crash fills the frame.
 */
function updateCamera(dt) {
  let targetX = 0;
  let targetY = 0;
  let targetZoom = 1;

  if (game.state.mode === MODE.RUN) {
    // The focus is whatever is moving fastest: the vehicle, or the piece in the air.
    let focus = null;
    let bestSpeed = 0;
    for (const body of world.bodies) {
      if (body.tag === 'ground') continue;
      const speed = Math.hypot(body.vx, body.vy);
      if (speed > bestSpeed) {
        bestSpeed = speed;
        focus = body;
      }
    }
    if (focus !== null) {
      // The faster it goes, the closer the camera comes.
      targetZoom = 1.12 + Math.min(0.3, bestSpeed / 900);
      const targetScale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height) * targetZoom;
      targetX = canvas.width * 0.5 - focus.x * targetScale;
      targetY = canvas.height * 0.5 - focus.y * targetScale;
    }
  }

  // Keep the field covering the canvas: the camera never reveals the empty space beyond it.
  const minX = Math.min(0, canvas.width - FIELD.width * view.scale * view.zoom);
  const minY = Math.min(0, canvas.height - FIELD.height * view.scale * view.zoom);
  targetX = Math.max(minX, Math.min(0, targetX));
  targetY = Math.max(minY, Math.min(0, targetY));
  view.camX += (targetX - view.camX) * Math.min(1, dt * 3.4);
  view.camY += (targetY - view.camY) * Math.min(1, dt * 3.4);
  view.zoom += (targetZoom - view.zoom) * Math.min(1, dt * 2.2);
}

/** The camera's zoom, applied when the field is drawn. */
function cameraScale() {
  const base = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
  return base * view.zoom;
}

/** What an impact does: it sounds, it shakes the screen, it throws dust. */
function reactToEvents(events) {
  for (const event of events) {
    if (event.type === 'impact') {
      // An impulse is measured against the weight of the body that took it, so a light panel
      // reacts to a tap while a beam needs a real hit.
      const reference = Math.max(1, (event.body?.mass ?? 1000) * 900 * STEP * 12);
      const strength = Math.min(1, event.impulse / reference);
      audio.play(SFX.IMPACT, strength);
      const material = materialOf(event.body?.material ?? 'wood');
      // The dust takes the colour of the material it came from, a shade darker than the piece.
      effects.impact(event.point.x, event.point.y, event.impulse, material.base, 6 + strength * 12);
      effects.addShake(strength * 9);
      if (strength > 0.62) effects.shockwave(event.point.x, event.point.y);
    }
  }
}

/** A piece under too much load breaks into shards. */
function checkBreakage() {
  for (const body of world.bodies) {
    if (body.static || body.broken) continue;
    const weight = Math.max(1, body.mass * 900 * STEP);
    const limit = BREAK_IMPULSE * (body.strength ?? 1.6) * weight;
    if (body.lastImpulse > limit) {
      body.broken = true;
      const material = materialOf(body.material);
      effects.shatter(body.x, body.y, material, 12, 200);
      audio.play(SFX.BREAK, 1);
      effects.addShake(4);
      world.removeBody(body);
    }
  }
}

/** The wheels' rolling sound. */
function updateRollSound() {
  let fastest = 0;
  for (const body of world.bodies) {
    if (body.isWheel && body.tag !== 'ground') fastest = Math.max(fastest, Math.hypot(body.vx, body.vy));
  }
  audio.setRoll(fastest);
}

/** The index of the selected piece, for the HUD's numbered slots. */
function selectedIndex() {
  const index = PIECES.findIndex((piece) => piece.kind === palette.state.selected);
  return index >= 0 ? index : 0;
}

/** Handle the pointer: the toolbar, the buttons, and placing a piece. */
function handlePointer() {
  const point = fieldPoint();
  const { pressed, released } = controls.takePresses();

  // The list of objectives, when it is open: a click picks a challenge and starts it. It is
  // above everything else, so it is handled first.
  if (challengeListOpen) {
    if (pressed) {
      for (let index = 0; index < CHALLENGES.length; index += 1) {
        if (!inside(point, challengeCardRect(index))) continue;
        challengeListSelected = index;
        beginChallenge();
        return;
      }
      challengeListOpen = false;
    }
    return;
  }

  // On the title screen, the button under the objectives opens their list.
  if (pressed && game.state.mode === MODE.TITLE) {
    if (point.x >= 545 && point.x <= 735 && point.y >= 570 && point.y <= 610) {
      challengeListOpen = true;
      challengeListSelected = 0;
      audio.play(SFX.CLICK, 1);
      return;
    }
    startSandbox();
    return;
  }

  // The toolbar: hovering lights a slot, clicking picks a piece.
  hudState.hovered = -1;
  if (point.x >= TOOLBAR_SLOT.x && point.x <= TOOLBAR_SLOT.x + TOOLBAR_SLOT.size) {
    const index = Math.floor((point.y - TOOLBAR_SLOT.y) / TOOLBAR_SLOT.slot);
    if (index >= 0 && index < PIECES.length) hudState.hovered = index;
  }

  // The top bar's buttons.
  hudState.hoverButton = null;
  if (inside(point, BUTTONS.goals)) hudState.hoverButton = 'goals';
  else if (inside(point, BUTTONS.reset)) hudState.hoverButton = 'reset';
  else if (inside(point, BUTTONS.play)) hudState.hoverButton = 'play';

  if (pressed && hudState.hoverButton === 'goals') {
    challengeListOpen = !challengeListOpen;
    challengeListSelected = game.state.challengeIndex;
    audio.play(SFX.CLICK, 1);
    return;
  }
  if (pressed && hudState.hoverButton === 'reset') {
    doReset();
    return;
  }
  if (pressed && hudState.hoverButton === 'play') {
    togglePlay();
    return;
  }

  if (game.state.mode !== MODE.BUILD) return;

  // Clicking a slot picks that piece.
  if (pressed && hudState.hovered >= 0) {
    palette.selectIndex(hudState.hovered);
    audio.play(SFX.CLICK, 1);
    return;
  }

  // The ghost follows the mouse, in the world's own coordinates.
  const spot = worldPoint();
  const ghost = build.updateGhost(spot, palette.state.selected);
  build.checkValidity(world, spot);

  // The left button puts the piece down.
  if (pressed && controls.pointer.button === 0 && ghost.valid) {
    const piece = build.addPiece(palette.state.selected, ghost.x, ghost.y, build.state.angle);
    build.state.count = build.pieces.length;
    materialisePiece(world, piece);
    connectSpecialPieces(world, piece);
    audio.play(SFX.PLACE, 1);
    effects.impact(ghost.x, ghost.y, 30, materialOf(piece.material).light, 4);
  }

  // The right button takes a piece away.
  if (released && controls.pointer.button === 2) {
    const piece = build.pieceAt(point.x, point.y);
    if (piece !== null) {
      dematerialisePiece(world, piece);
      build.removePiece(piece);
      audio.play(SFX.REMOVE, 1);
    }
  }
}

/** Turn the ghost, or turn the piece the ghost is over. */
function rotateGhost() {
  build.rotate(1);
  audio.play(SFX.CLICK, 0.6);
}

/** Start the simulation, or stop it and go back to the editor. */
function togglePlay() {
  if (game.state.mode === MODE.BUILD) {
    game.startRun();
    audio.play(SFX.START, 1);
    audio.resume();
  } else {
    // Stopping a run, or leaving a result, both return to the editor with the original build.
    doReset();
  }
}

/** Go back to the editor with everything as it was. */
function doReset() {
  game.stopRun();
  audio.play(SFX.CLICK, 1);
  status.textContent = 'Back in the editor. Move a piece and press play again.';
}

/** The keyboard's one-shot actions. */
function handleActions() {
  const actions = controls.takeActions();
  if (actions & ACTION.MUTE) {
    audio.toggle();
    music.setEnabled(audio.isEnabled());
    status.textContent = audio.isEnabled() ? 'Sound on.' : 'Sound off.';
  }
  if (actions & ACTION.PLAY) {
    if (game.state.mode === MODE.TITLE) startGame();
    else togglePlay();
  }
  if (actions & ACTION.CONFIRM) {
    if (game.state.mode === MODE.TITLE) startGame();
    else if (challengeListOpen) beginChallenge();
  }
  if (actions & ACTION.RESET) {
    if (challengeListOpen) {
      challengeListOpen = false;
    } else if (game.state.mode === MODE.RESULT || game.state.mode === MODE.RUN) {
      doReset();
    }
  }
  if (actions & ACTION.ROTATE && game.state.mode === MODE.BUILD) rotateGhost();
  if (actions & ACTION.DELETE && game.state.mode === MODE.BUILD) {
    const point = fieldPoint();
    const piece = build.pieceAt(point.x, point.y);
    if (piece !== null) {
      dematerialisePiece(world, piece);
      build.removePiece(piece);
      audio.play(SFX.REMOVE, 1);
    }
  }
  if (actions & ACTION.CLEAR && game.state.mode === MODE.BUILD) {
    build.reset();
    syncWorldToBuild();
    audio.play(SFX.REMOVE, 1);
  }

  // The number keys pick a piece.
  for (let index = 0; index < PIECES.length; index += 1) {
    if (controls.isDown(`Digit${index + 1}`) || controls.isDown(`Numpad${index + 1}`)) {
      palette.selectIndex(index);
    }
  }
}

/** Leave the title screen and open the sandbox. */
function startGame() {
  game.state.mode = MODE.BUILD;
  game.state.challenge = null;
  seedSandbox(build);
  syncWorldToBuild();
  audio.play(SFX.START, 1);
  audio.resume();
  music.start();
  status.textContent = 'Building. Pick a piece and place it.';
}

/**
 * The sandbox: the free build, with the first objective loaded so the panel on the right always
 * says what the player is trying to do. The player can swap it for another from the GOALS
 * button.
 */
function startSandbox() {
  game.loadChallenge(0);
  audio.play(SFX.START, 1);
  audio.resume();
  music.start();
  status.textContent = `Building. Objective: ${CHALLENGES[0].name}.`;
}

/** Take on an objective. */
function beginChallenge() {
  challengeListOpen = false;
  game.loadChallenge(challengeListSelected);
  audio.play(SFX.START, 1);
  status.textContent = `Objective: ${CHALLENGES[challengeListSelected].name}.`;
}

/** The mouse wheel turns the ghost. */
function handleWheel() {
  const delta = controls.takeWheel();
  if (delta !== 0 && game.state.mode === MODE.BUILD) build.rotate(delta > 0 ? 1 : -1);
}

/** One frame of the game. */
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, MAX_FRAME);
  last = now;

  handleActions();
  handleWheel();
  handlePointer();

  if (game.state.mode === MODE.RUN) {
    // The world advances in fixed steps, however long the frame took.
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < 6) {
      const events = world.step(STEP);
      reactToEvents(events);
      checkBreakage();
      game.watch(STEP);
      accumulator -= STEP;
      steps += 1;
    }
    if (steps >= 6) accumulator = 0;
    world.updateLoads();
    updateRollSound();
    updateCamera(dt);
    if (game.state.mode === MODE.RESULT) {
      audio.play(game.currentChallengeState().won ? SFX.WIN : SFX.LOSE, 1);
    }
  } else {
    accumulator = 0;
    // The editor is frozen: a piece stays exactly where it was placed until Play is pressed.
    // Without this, a half-built tower would fall over while the player was still adding to it.
    view.camX += (view.x - view.camX) * Math.min(1, dt * 3.4);
    view.camY += (view.y - view.camY) * Math.min(1, dt * 3.4);
    view.zoom += (1 - view.zoom) * Math.min(1, dt * 2.2);
  }

  effects.update(dt);
  music.update(dt);

  draw();
}

/** The camera's shake, applied around the centre of the field. */
function draw() {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = '#070b13';
  context.fillRect(0, 0, canvas.width, canvas.height);

  const shakeX = effects.shakeX;
  const shakeY = effects.shakeY;
  const scale = cameraScale();

  context.setTransform(scale, 0, 0, scale, view.camX + shakeX * scale, view.camY + shakeY * scale);
  context.save();
  context.beginPath();
  context.rect(-view.camX / scale, -view.camY / scale, canvas.width / scale, canvas.height / scale);
  context.clip();

  scene.drawBackdrop(view.x, view.y);

  // The goal zone of the drop challenge.
  if (game.state.challenge?.kind === 'drop' || game.state.zone) {
    drawZone();
  }

  // The shadows, then the pieces, so a piece is always above its own shadow.
  for (const body of world.bodies) {
    if (body.tag === 'ground') continue;
    scene.drawShadow(body);
  }

  for (const body of world.bodies) {
    if (body.tag === 'ground') continue;
    scene.drawBody(body);
  }

  for (const link of world.links) {
    scene.drawLink(link, link.a, link.b);
  }

  // The ghost of the piece about to be placed.
  if (game.state.mode === MODE.BUILD && build.state.ghost !== null && controls.pointer.inside) {
    scene.drawGhost(build.state.ghost);
  }

  drawEffects();
  context.restore();

  // The interface. It is drawn in field coordinates without the camera's zoom, so the toolbar
  // and the panels stay where they are while the scene moves under them.
  context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
  hudState.mode = game.state.mode;
  hudState.pieces = build.pieces.length;
  hudState.elapsed = game.state.elapsed;
  if (game.state.mode === MODE.TITLE) {
    hud.drawTitle(CHALLENGES);
    if (challengeListOpen) hud.drawChallengeList(CHALLENGES, challengeListSelected);
  } else {
    hud.drawTopBar(hudState);
    if (game.state.mode === MODE.BUILD) {
      hud.drawToolbar(palette.state, selectedIndex());
      hud.drawHint(PIECES[selectedIndex()] ?? PIECES[0]);
    }
    if (game.state.challenge !== null) {
      hud.drawObjective(game.currentChallengeState());
    }
    if (game.state.mode === MODE.RESULT) drawResult();
    if (challengeListOpen) hud.drawChallengeList(CHALLENGES, challengeListSelected);
  }

  // The message in the middle.
  if (game.state.message !== null && game.state.messageTime > 0) {
    context.save();
    context.textAlign = 'center';
    context.font = `800 34px ${FONT_SAFE}`;
    context.fillStyle = 'rgba(255, 255, 255, 0.94)';
    context.shadowColor = 'rgba(0, 0, 0, 0.6)';
    context.shadowBlur = 12;
    context.fillText(game.state.message, 640, 300);
    context.restore();
  }
}

const FONT_SAFE = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

/** The goal zone: a ring on the ground that a ball has to land in. */
function drawZone() {
  const zone = game.state.zone;
  if (zone === null) return;
  context.save();
  context.strokeStyle = 'rgba(255, 196, 107, 0.65)';
  context.lineWidth = 3;
  context.setLineDash([9, 7]);
  context.beginPath();
  context.ellipse(zone.x, zone.y, zone.radius, zone.radius * 0.34, 0, 0, Math.PI * 2);
  context.stroke();
  context.setLineDash([]);
  context.fillStyle = 'rgba(255, 196, 107, 0.13)';
  context.fill();
  context.restore();
}

/** The particles, the shards, the streaks and the rings. */
function drawEffects() {
  for (const ring of effects.rings) {
    const fade = ring.life / ring.maxLife;
    context.save();
    context.globalAlpha = fade * fade * 0.3;
    context.strokeStyle = ring.color;
    context.lineWidth = 1 + fade * 2;
    context.beginPath();
    context.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  for (const item of effects.streaks) {
    context.save();
    context.globalAlpha = (item.life / item.maxLife) * 0.4;
    context.strokeStyle = item.color;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(item.x, item.y);
    context.lineTo(item.x - item.vx * 0.045, item.y - item.vy * 0.045);
    context.stroke();
    context.restore();
  }

  for (const particle of effects.particles) {
    const alpha = Math.max(0, particle.life / particle.maxLife);
    // The dust swells as it fades: a puff of dust spreads as it dies.
    const size = particle.size * (1.9 - alpha * 0.9);
    context.save();
    context.globalAlpha = alpha * alpha * 0.7;
    context.fillStyle = particle.color;
    context.beginPath();
    context.arc(particle.x, particle.y, size, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  for (const shard of effects.debris) {
    const alpha = Math.max(0, shard.life / shard.maxLife);
    context.save();
    context.globalAlpha = alpha;
    context.translate(shard.x, shard.y);
    context.rotate(shard.angle);
    context.fillStyle = shard.color;
    context.fillRect(-shard.size * 0.5, -shard.size * 0.5, shard.size, shard.size * 0.7);
    context.strokeStyle = shard.dark;
    context.lineWidth = 1;
    context.strokeRect(-shard.size * 0.5, -shard.size * 0.5, shard.size, shard.size * 0.7);
    context.restore();
  }

  for (const floater of effects.floaters) {
    const alpha = Math.max(0, floater.life / floater.maxLife);
    context.save();
    context.globalAlpha = alpha;
    context.font = `800 26px ${FONT_SAFE}`;
    context.textAlign = 'center';
    context.fillStyle = floater.color;
    context.fillText(floater.text, floater.x, floater.y);
    context.restore();
  }
}

/** The result of a run: won or lost, and what to do next. */
function drawResult() {
  const challengeState = game.currentChallengeState();
  const won = challengeState.won;
  const challenge = game.state.challenge;
  hud.drawPanel(
    won ? 'OBJECTIVE MET' : 'THE BUILD FAILED',
    [
      challenge?.name ?? '',
      won ? `You held the challenge with ${build.pieces.length} pieces.` : 'Try another arrangement: wider feet, lower centre of gravity.',
      won ? 'Press P to keep building, or click OBJECTIVES for another.' : 'Press ESC to go back and rebuild.',
    ],
    won ? 'PRESS P TO KEEP BUILDING' : 'PRESS ESC TO REBUILD',
    won ? '#6ee7a8' : '#ff7a6b',
  );
}

let accumulator = 0;
let last = performance.now();

/** The screenshot scenes: they stage a real state, paint it, and tell the shooter it is ready. */
function runShot(name) {
  const kit = bindKit({
    world,
    build,
    game,
    effects,
    palette,
    hud,
    hudState,
    controls,
    view,
    canvas,
    context,
    scene,
    audio,
    music,
    random,
    makeGroundBody: makeGround,
    materialisePiece: materialisePiece,
    connectPiece: connectSpecialPieces,
  });
  stageShot(name, kit);
  let painted = 0;
  function paint() {
    draw();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

// A read-only hook for local tests; it is only created when the page asks for it.
if (params.has('dev')) {
  window.__dev = { game, build, palette, world, view, controls, hudState, effects };
}

if (shot) {
  runShot(shot);
} else {
  requestAnimationFrame(frame);
  status.textContent = 'Heavy Works: a physics sandbox. Press Space or click to start.';
}
