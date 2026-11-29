// A development helper: run each challenge through the real engine in Node and report whether
// its seeded build can win. Not part of the entry: it lives outside game/.
import { createWorld, STEP } from '../game/src/engine/world.js';
import { createBuild, materialisePiece, connectSpecialPieces } from '../game/src/game/build.js';
import { createGame } from '../game/src/game/game.js';
import { CHALLENGES } from '../game/src/game/challenges.js';
import { createRandom } from '../game/src/util/rng.js';
import { FIELD } from '../game/src/render/scene.js';

function makeGround(world) {
  world.addBody({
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
}

function makeWorld() {
  const world = createWorld();
  makeGround(world);
  return world;
}

for (let index = 0; index < CHALLENGES.length; index += 1) {
  const world = makeWorld();
  const build = createBuild();
  const game = createGame(world, build, createRandom(1), () => makeGround(world));
  const challenge = game.loadChallenge(index);
  game.startRun();
  const vehicle = [];
  for (let step = 0; step < Math.ceil(40 / STEP); step += 1) {
    world.step(STEP);
    game.watch(STEP);
    if (step === 180) {
      const chassis = world.bodies.find((body) => body.vehicleRole === 'chassis');
      if (chassis !== undefined) vehicle.push(`x=${chassis.x.toFixed(0)} a=${chassis.angle.toFixed(2)}`);
    }
  }
  const state = game.currentChallengeState();
  console.log(
    `${challenge.name.padEnd(14)} won=${state.won} lost=${state.lost} ` +
      `progress=${state.progress.toFixed(1)}/${challenge.target} ` +
      `t=${game.state.elapsed.toFixed(1)}  ${vehicle.join(' ')}`,
  );
}

// A block that is pushed and released must slide, then come to rest.
{
  const world = makeWorld();
  const block = world.addBody({
    x: 300,
    y: FIELD.groundY - 22,
    width: 44,
    height: 44,
    density: 0.7,
    friction: 0.68,
    restitution: 0.08,
    material: 'wood',
  });
  block.vx = 260;
  for (let step = 0; step < 60; step += 1) world.step(STEP);
  const at1s = block.x;
  for (let step = 0; step < 240; step += 1) world.step(STEP);
  console.log(
    `sliding block: x=300 -> ${at1s.toFixed(1)} (1s) -> ${block.x.toFixed(1)} (5s), ` +
      `vx=${block.vx.toFixed(2)}`,
  );
}
