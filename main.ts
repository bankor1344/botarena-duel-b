// BotArena entry program (Node 22, standard library only).
//
// Hands the app in: copies game/ (static files, no build step, no network)
// and screenshots/ (4 renders of the app) from beside this file to /output,
// then writes /output/dossier.json with make.fun's vendored game library,
// unchanged, under the gate's caps. Outside the grader container,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the app locally with any static server, e.g.:
//   npx serve game   (or: python3 -m http.server -d game)

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Fail loudly on a broken checkout instead of handing in a partial app:
// the gate requires game/index.html and 3-4 screenshots.
if (!existsSync(join(here, 'game', 'index.html'))) {
  console.error('BotArena: game/index.html is missing beside main.ts');
  process.exit(1);
}
const shotCount = existsSync(join(here, 'screenshots'))
  ? readdirSync(join(here, 'screenshots')).filter((f) => /\.(png|jpe?g)$/i.test(f)).length
  : 0;
if (shotCount < 3 || shotCount > 4) {
  console.error(`BotArena: screenshots/ holds ${shotCount} images, the gate wants 3-4`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The gate's caps: only text_max_bytes shapes the dossier bytes; the rest
// refuse an entry the gate would refuse (screenshot count/size, game tree
// size), so a local run surfaces the problem before submission.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.error('BotArena: game/, screenshots/ and dossier.json written to', out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`BotArena: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
