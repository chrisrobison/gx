#!/usr/bin/env node
// Validates game definitions: schemas, references, technology graph (cycles, unreachable nodes).
//   node tools/validate.mjs [games/<id> ...]     (default: every game in games/index.json)
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGameNode } from '../engine/core/GameLoader.js';
import { validateBundle } from '../engine/tools/GameValidator.js';

const dirs = process.argv.slice(2);
if (!dirs.length) {
  const index = JSON.parse(await fs.readFile(new URL('../games/index.json', import.meta.url), 'utf8'));
  dirs.push(...index.map(g => fileURLToPath(new URL(`../games/${g.id}`, import.meta.url))));
}
let failed = 0;
for (const d of dirs) {
  let res;
  try { const g = await loadGameNode(path.resolve(d)); res = validateBundle(g.bundle, g.registries); }
  catch (err) { res = { errors: [err.message], warnings: [] }; }
  console.log(`${path.relative(process.cwd(), path.resolve(d))}: ${res.errors.length} error(s), ${res.warnings.length} warning(s)`);
  for (const e of res.errors) console.log('  error   ' + e);
  for (const w of res.warnings) console.log('  warning ' + w);
  if (res.errors.length) failed++;
}
process.exit(failed ? 1 : 0);
