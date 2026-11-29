// HEAVY WORKS — the entry's program.
//
// The game is this directory's game/ folder: plain static files a desktop browser loads offline
// (game/index.html and its ES modules, no library and no network request). This program hands it
// in. It copies game/ and screenshots/ from beside this file to /output, checks what it copied
// against the rules the entry is held to, and writes /output/dossier.json, the summary the judge
// reads, with the vendored make.fun library.
//
//   node serve.ts --port 8099     serve game/ at http://127.0.0.1:8099/
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output. Node 22, standard
// library only, no network, and the same bytes on every run.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/**
 * The scorer's own caps (reference/gate.json). Only text_max_bytes shapes the bytes; the others
 * refuse an entry the scorer would refuse: more than 4 screenshots, or one over 256 KiB; more than
 * 993 entries in game/ or 48 MiB of game files in all.
 */
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** The PNG signature, the first eight bytes of a PNG file. */
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Copy a directory's files, keeping their relative paths. */
function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const source = join(from, name);
    const target = join(to, name);
    if (statSync(source).isDirectory()) copyTree(source, target);
    else copyFileSync(source, target);
  }
}

// The game and its shots go out as they are: the game is static files a browser runs as they are.
copyTree(join(here, 'game'), join(out, 'game'));
copyTree(join(here, 'screenshots'), join(out, 'screenshots'));

// What the entry is held to, checked here so a break is read before it is submitted.
const problems = checkEntry(out);

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`heavy works: no dossier.json written: ${err.message}`);
  for (const line of problems) console.error(`  ${line}`);
  process.exitCode = 1;
}

if (problems.length > 0) {
  console.error('heavy works: the entry breaks a rule the scorer holds it to:');
  for (const line of problems) console.error(`  ${line}`);
  process.exitCode = 1;
}

const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.')).sort();
console.log(
  `heavy works: handed in game/ and ${shots.length} screenshots (${shots.join(', ')}); dossier.json written to ${out}`,
);

/**
 * Every rule the entry is held to that can be checked by reading the output directory.
 *
 * The list is short because the rules that matter are the ones a broken build shows: a missing
 * page, a screenshot that is not an image, a screenshot too big for the scorer, and a web address
 * in the game, which the scorer refuses and which never belongs in a game that runs offline.
 */
function checkEntry(dir: string): string[] {
  const found: string[] = [];

  const index = join(dir, 'game', 'index.html');
  if (!existsSync(index)) {
    found.push('game/index.html is missing (the page a browser opens, at game/\'s root)');
  } else if (statSync(index).size > 1024 * 1024) {
    found.push(`game/index.html is ${statSync(index).size} bytes (max ${1024 * 1024})`);
  }

  const shots = readdirSync(join(dir, 'screenshots'))
    .filter((n) => !n.startsWith('.'))
    .sort();
  if (shots.length === 0) {
    found.push('screenshots/ holds no image (the first by name is the cover)');
  }
  if (shots.length > DOSSIER_MAX_IMAGES) {
    found.push(`screenshots/ has ${shots.length} files (max ${DOSSIER_MAX_IMAGES})`);
  }
  for (const name of shots) {
    const path = join(dir, 'screenshots', name);
    const bytes = statSync(path).size;
    if (bytes > 262144) found.push(`screenshots/${name} is ${bytes} bytes (max ${262144})`);
    const head = readFileSync(path).subarray(0, 8);
    const isPng = head.equals(PNG_SIGNATURE);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) found.push(`screenshots/${name} is neither a PNG nor a JPEG`);
  }

  // A game that runs offline names no web address: the scorer refuses one that does, and a
  // reference to a host would mean the game needs the network to be complete.
  for (const file of gameFiles(join(dir, 'game'))) {
    const text = readFileSync(file, 'utf8');
    if (/https?:\/\//.test(text)) {
      found.push(`game/${file.slice(dir.length + 6)} names a web address (the game loads nothing over the network)`);
    }
  }

  return found;
}

/** Every file under a directory, by path. */
function gameFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...gameFiles(path));
    else out.push(path);
  }
  return out;
}
