// A development helper: it opens the game in Chromium, reports every console error and takes
// the screenshot scenes. Not part of the entry: it lives outside game/.
import { chromium } from '/tmp/opencode/shots/node_modules/playwright-core/index.mjs';
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] ?? '/tmp/opencode/shots/out';
const port = Number(process.argv[3] ?? 8099);
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ??
    '/home/ititekore/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-color-profile=srgb'],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const problems = [];
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') problems.push(`[${message.type()}] ${message.text()}`);
});
page.on('pageerror', (error) => problems.push(`[pageerror] ${error.message}\n${error.stack ?? ''}`));

async function shoot(name, query) {
  const url = `http://127.0.0.1:${port}/${query}`;
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 20000 });
  await page.waitForTimeout(250);
  const path = join(outDir, name);
  await page.screenshot({ path, type: 'jpeg', quality: 88 });
  console.log(`${name}: ${statSync(path).size} bytes  (${query})`);
}

/** The gate's own limits. */
const CAP_BYTES = 256 * 1024;

for (const [name, query] of [
  ['1-build.jpg', '?shot=build&seed=7'],
  ['2-play.jpg', '?shot=play&seed=7'],
  ['3-title.jpg', '?shot=title&seed=7'],
  ['4-result.jpg', '?shot=result&seed=7'],
]) {
  try {
    await shoot(name, query);
  } catch (error) {
    console.log(`${name}: FAILED ${error.message}`);
  }
}

// The live game: does it run without errors?
await page.goto(`http://127.0.0.1:${port}/?seed=7`, { waitUntil: 'load' });
await page.waitForTimeout(700);
await page.mouse.click(720, 400);
await page.waitForTimeout(500);
await page.keyboard.press('KeyP');
await page.waitForTimeout(1500);
await page.keyboard.press('KeyP');
await page.waitForTimeout(500);
await page.mouse.click(720, 400);
await page.waitForTimeout(400);
await page.keyboard.press('Digit5');
await page.waitForTimeout(200);
const live = '/tmp/opencode/shots/live.png';
await page.screenshot({ path: live });
console.log(`live: ${statSync(live).size} bytes`);

if (problems.length > 0) {
  console.log('\n--- PROBLEMS ---');
  for (const problem of problems) console.log(problem);
} else {
  console.log('\nno console errors');
}
await browser.close();
