// A development helper: drive the live game with real mouse and keyboard events and check the
// editor, the run and the objectives. Not part of the entry: it lives outside game/.
import { chromium } from '/tmp/opencode/shots/node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: '/home/ititekore/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
await page.goto('http://127.0.0.1:8099/?dev=1&seed=3', { waitUntil: 'load' });
await page.waitForTimeout(200);

function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? `  ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
}

const read = () => page.evaluate(() => ({
  mode: window.__dev.game.state.mode,
  challenge: window.__dev.game.state.challengeIndex,
  selected: window.__dev.palette.state.selected,
  count: window.__dev.build.pieces.length,
  angle: window.__dev.build.state.angle,
  ground: window.__dev.world.bodies.filter((b) => b.tag === 'ground').length,
  lastKind: window.__dev.build.pieces.at(-1)?.kind ?? null,
}));

check('starts on the title', (await read()).mode === 'title');
await page.mouse.click(640, 400);
await page.waitForTimeout(150);
let state = await read();
check('click starts a build', state.mode === 'build', `mode=${state.mode}`);
check('the sandbox is seeded', state.count > 3, `pieces=${state.count}`);
const countBeforePlace = state.count;

// Pick the wheel in the toolbar (slot 4 at y = 70 + 3*46).
await page.mouse.click(34, 226);
await page.waitForTimeout(120);
state = await read();
check('toolbar selects a piece', state.selected === 'wheel', `selected=${state.selected}`);

// Place it in an empty part of the field.
await page.mouse.move(1050, 400);
await page.waitForTimeout(80);
await page.mouse.click(1050, 400);
await page.waitForTimeout(120);
state = await read();
check('mouse places the selected piece', state.count === countBeforePlace + 1 && state.lastKind === 'wheel', `count=${state.count} last=${state.lastKind}`);

// Rotate it with R.
const before = state.angle;
await page.keyboard.press('KeyR');
await page.waitForTimeout(100);
state = await read();
check('R rotates the ghost', state.angle !== before, `${before.toFixed(2)} -> ${state.angle.toFixed(2)}`);

// Right click removes a piece.
const countBefore = state.count;
await page.mouse.click(1050, 400, { button: 'right' });
await page.waitForTimeout(150);
state = await read();
check('right click deletes a piece', state.count === countBefore - 1, `${countBefore} -> ${state.count}`);

// Play and reset.
await page.keyboard.press('KeyP');
await page.waitForTimeout(400);
state = await read();
check('P starts the simulation', state.mode === 'run', `mode=${state.mode}`);
check('the ground survives a run', state.ground === 1, `grounds=${state.ground}`);
await page.keyboard.press('KeyP');
await page.waitForTimeout(200);
state = await read();
check('P stops and returns to the editor', state.mode === 'build', `mode=${state.mode}`);
check('the ground survives a reset', state.ground === 1, `grounds=${state.ground}`);

// Goals panel: pick the third objective.
await page.mouse.click(1041, 26);
await page.waitForTimeout(120);
await page.mouse.click(640, 386);
await page.waitForTimeout(200);
state = await read();
check('the goals list starts an objective', state.challenge === 2, `challenge=${state.challenge}`);

// Play the objective: the falling weight should topple the stack.
await page.keyboard.press('KeyP');
await page.waitForTimeout(4000);
const result = await page.evaluate(() => ({
  mode: window.__dev.game.state.mode,
  won: window.__dev.game.challengeStates[2].won,
}));
check('the objective can be won', result.won === true, `mode=${result.mode} won=${result.won}`);

check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close();
