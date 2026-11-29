// A development helper: it runs the physics engine on its own, in Node, to check that blocks
// stack, wheels roll and a tower stands. Not part of the entry: it lives outside game/.
import { createWorld, STEP } from '../game/src/engine/world.js';
import { FIELD } from '../game/src/render/scene.js';

const world = createWorld();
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
console.log('ground top y =', ground.y - ground.height * 0.5, ' groundY =', FIELD.groundY);

// A stack of three blocks.
const blocks = [];
for (let i = 0; i < 3; i += 1) {
  blocks.push(world.addBody({
    x: 400,
    y: FIELD.groundY - 22 - i * 46,
    width: 44,
    height: 44,
    density: 0.7,
    friction: 0.68,
    restitution: 0.08,
    material: 'wood',
    kind: 'block',
  }));
}

for (let step = 0; step < 120; step += 1) {
  world.step(STEP);
  if (step % 30 === 29) {
    console.log(
      `t=${((step + 1) * STEP).toFixed(2)}s  ` +
        blocks.map((b) => `(${b.x.toFixed(1)},${b.y.toFixed(1)} a=${b.angle.toFixed(2)})`).join(' '),
    );
  }
}
console.log('--- after 2s ---');
console.log('expected block y: groundY-22 =', FIELD.groundY - 22);

// A wheel on the ground.
const wheel = world.addBody({
  shape: 'circle',
  x: 800,
  y: FIELD.groundY - 20,
  width: 40,
  height: 40,
  density: 0.6,
  friction: 1.05,
  restitution: 0.28,
  material: 'rubber',
  kind: 'wheel',
});
wheel.isWheel = true;
const start = wheel.x;
for (let step = 0; step < 180; step += 1) {
  wheel.vx = 200;
  world.step(STEP);
}
console.log('wheel rolled from', start.toFixed(1), 'to', wheel.x.toFixed(1), ' y=', wheel.y.toFixed(1), ' spin=', wheel.angularVelocity.toFixed(2));
