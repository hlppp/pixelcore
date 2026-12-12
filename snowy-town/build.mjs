// Build the snowy town's two offline files from matching-brush/ and the skill's engine.
//
//   node snowy-town/build.mjs                 writes "Snowy Town Editor.html" and "Snowy Town.html" here
//   node snowy-town/build.mjs --stage <dir>   also leaves the staged source (engine + matching-brush) in <dir>,
//                                             to serve or test it unbundled
//
// scenes.js imports ../engine/…, so the engine is copied beside matching-brush/ in a staging folder first.
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = dirname(fileURLToPath(import.meta.url));
const skill = resolve(root, '../skills/pixelcore');
const keep = process.argv.indexOf('--stage');
const stage = keep > 0 ? resolve(process.argv[keep + 1]) : mkdtempSync(join(tmpdir(), 'snowy-town-'));
try {
  if (keep > 0) { rmSync(stage, { recursive: true, force: true }); mkdirSync(stage, { recursive: true }); }
  cpSync(join(skill, 'assets/engine'), join(stage, 'engine'), { recursive: true });
  cpSync(join(root, 'matching-brush'), join(stage, 'matching-brush'), { recursive: true });
  const page = join(stage, 'matching-brush/index.html');
  writeFileSync(join(stage, 'matching-brush/art.html'), readFileSync(page, 'utf8').replace('data-mode="editor"', 'data-mode="art"'));
  const build = (html, out, title) => execFileSync(process.execPath,
    [join(skill, 'scripts/build-single.mjs'), html, '--out', join(root, out), '--title', title], { stdio: 'inherit' });
  build(page, 'Snowy Town Editor.html', 'Snowy town at sunset · edit');
  build(join(stage, 'matching-brush/art.html'), 'Snowy Town.html', 'Snowy town at sunset');
} finally { if (keep < 0) rmSync(stage, { recursive: true, force: true }); }
