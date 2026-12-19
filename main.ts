// Harmattan Post hands in its game and screenshots: this program copies game/ and screenshots/
// from beside this file to the output directory (MAKEFUN_OUTPUT_DIR, or /output in the grader) and
// writes dossier.json with the kit's buildDossier. Node 22 or later, the standard library only.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: the same numbers the gate reads, so a local run refuses what the gate refuses.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function listFiles(dir: string, base = dir): string[] {
  const files: string[] = [];
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(path, base));
    else if (entry.isFile()) files.push(relative(base, path));
  }
  return files;
}

function directoryBytes(dir: string): number {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) total += directoryBytes(path);
    else if (entry.isFile()) total += statSync(path).size;
  }
  return total;
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const gameFiles = listFiles(join(out, 'game'));
const shotFiles = listFiles(join(out, 'screenshots'));
const index = join(out, 'game', 'index.html');
if (!existsSync(index) || !lstatSync(index).isFile()) {
  console.error('main.ts: game/index.html is missing, so the entry cannot be played');
  process.exitCode = 1;
}
if (shotFiles.length < 3 || shotFiles.length > 4) {
  console.error(`main.ts: screenshots/ holds ${shotFiles.length} images, the contest needs 3 or 4`);
  process.exitCode = 1;
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`main.ts: wrote ${join(out, 'dossier.json')} (${dossier.length} bytes)`);
  console.log(`main.ts: game/ ${gameFiles.length} files, ${directoryBytes(join(out, 'game'))} bytes`);
  for (const name of shotFiles.sort()) {
    console.log(`main.ts: screenshots/${name} (${statSync(join(out, 'screenshots', name)).size} bytes)`);
  }
  console.log(`main.ts: handed in Harmattan Post at ${out}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    console.error('main.ts: fix the refusal above and run this program again before submitting');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
