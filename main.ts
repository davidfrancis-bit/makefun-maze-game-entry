// The Cartographer's Descent — make.fun entry point (Node 22, stdlib only).
//
// The game itself is the static site in game/: a canvas maze crawler that
// plays offline in a desktop browser with no build step and no network
// requests. This program's only job is the hand-in: copy game/ and
// screenshots/ beside this file into the output directory and write
// dossier.json there using the kit's vendored buildDossier, which is the
// summary the judge reads.
//
// Local check (MAKEFUN_OUTPUT_DIR stands in for /output outside the grader):
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it locally by serving game/ with any static file server.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this competition. text_max_bytes shapes the
// dossier bytes; the rest make the program refuse locally anything the
// sealed scorer would refuse later (screenshot count/size, game tree
// size), so a bad entry fails here where the message is readable.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function stageEntry(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  const shots = join(repoRoot, 'screenshots');
  if (existsSync(shots)) {
    cpSync(shots, join(outputDir, 'screenshots'), { recursive: true });
  }
}

function writeDossier(): boolean {
  try {
    const dossier = buildDossier(outputDir, caps);
    writeFileSync(join(outputDir, 'dossier.json'), dossier);
    console.log(
      `dossier.json written to ${join(outputDir, 'dossier.json')} ` +
        `(${Buffer.byteLength(dossier)} bytes)`,
    );
    return true;
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // The grader hides run output, so this local message is the place to
    // learn exactly which cap or rule the entry broke.
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    console.error('Fix the entry (game/, screenshots/) and run again.');
    return false;
  }
}

stageEntry();
if (!writeDossier()) process.exitCode = 1;
