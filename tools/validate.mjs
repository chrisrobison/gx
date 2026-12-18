#!/usr/bin/env node
// Validates game definitions: schemas, references, technology graph (cycles, unreachable nodes).
//   node tools/validate.mjs games/trillion-grains games/orbital-janitor
import path from 'node:path';
import { loadGameNode } from '../engine/core/GameLoader.js';
import { validateBundle } from '../engine/tools/GameValidator.js';

const dirs = process.argv.slice(2);
if (!dirs.length) dirs.push('games/trillion-grains', 'games/orbital-janitor');
let failed = 0;
for (const d of dirs) {
  let res;
  try { const g = await loadGameNode(path.resolve(d)); res = validateBundle(g.bundle, g.registries); }
  catch (err) { res = { errors: [err.message], warnings: [] }; }
  console.log(`${d}: ${res.errors.length} error(s), ${res.warnings.length} warning(s)`);
  for (const e of res.errors) console.log('  error   ' + e);
  for (const w of res.warnings) console.log('  warning ' + w);
  if (res.errors.length) failed++;
}
process.exit(failed ? 1 : 0);
