// Regression fixture generator: evaluates the ORIGINAL terrain code from the reference
// file verbatim and records checksums that the engine's HeightfieldWorld must reproduce.
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../../reference/one-trillion-grains-original.html', import.meta.url), 'utf8');
const slice = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const code = [
  slice("const clamp =", "const SUF ="),
  slice("const GOAL = 1e12", "const SUN ="),
  slice("const RUINS = [", "const EYEH ="),
  slice("const SEED = 1337;", "function hAt("),
  "genTerrain(); return { K, sand, bed };",
].join('\n');
const { K, sand, bed } = new Function(code)();
let sum = 0, h = 0;
for (let i = 0; i < sand.length; i++) { sum += sand[i]; h = (h * 31 + Math.round(sand[i])) % 2147483647; }
const samples = [0, 777, 5000, 12960, 20000, 25920].map(i => [i, sand[i], bed[i]]);
const out = { K, interiorTotal: 1.08e12, sum, hash: h, samples };
fs.writeFileSync(new URL('./original-terrain.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out).slice(0, 300));
