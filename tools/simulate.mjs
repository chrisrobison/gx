#!/usr/bin/env node
// Economy simulator CLI.
//   node tools/simulate.mjs games/orbital-janitor [--strategy roi|all] [--hours 6] [--seed 7] [--json out.json]
import { loadGameNode } from '../engine/core/GameLoader.js';
import { EconomySimulator, STRATEGIES, formatReport } from '../engine/tools/EconomySimulator.js';
import { fmtTime } from '../engine/core/Quantity.js';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const dir = args.find(a => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--')) || 'games/trillion-grains';
const which = opt('strategy', 'balanced'), hours = +opt('hours', 6), seed = opt('seed') ? +opt('seed') : undefined, out = opt('json'), quiet = args.includes('--quiet');
const strategies = which === 'all' ? Object.keys(STRATEGIES) : which.split(',');
const reports = [];
for (const s of strategies) {
  const { bundle, registries } = await loadGameNode(path.resolve(dir));
  const sim = new EconomySimulator(bundle, registries, { strategy: s, seed, maxHours: hours });
  const r = sim.run(); reports.push(r);
  if (!quiet) console.log(formatReport(r) + '\n' + '-'.repeat(72));
}
if (strategies.length > 1) {
  console.log('Summary');
  for (const r of reports) {
    const first = id => (r.firstBought[id] != null ? fmtTime(r.firstBought[id]) : '—');
    console.log(`  ${r.strategy.padEnd(18)} ${r.completed ? 'done ' + fmtTime(r.completionTime).padStart(9) : 'not done'.padStart(14)}  techs ${String(r.timeline.length).padStart(3)}  earned ${r.totals.earned.toExponential(2)}  world ${r.totals.worldMetric != null ? (r.totals.worldMetric * 100).toFixed(1) + '%' : ''}`);
  }
}
if (out) fs.writeFileSync(out, JSON.stringify(strategies.length > 1 ? reports : reports[0], null, 1));
