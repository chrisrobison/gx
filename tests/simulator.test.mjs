// The economy simulator plays both games headlessly with every strategy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EconomySimulator, STRATEGIES, formatReport } from '../engine/tools/EconomySimulator.js';
import { game } from './helpers.mjs';

for (const id of ['trillion-grains', 'orbital-janitor']) {
  test(`${id}: every strategy makes early progress and produces a complete report`, async () => {
    const g = await game(id);
    for (const strategy of Object.keys(STRATEGIES)) {
      const r = new EconomySimulator(g.bundle, g.registries, { strategy, maxHours: 0.25 }).run();
      assert.ok(r.timeline.length >= 2, `${strategy}: bought upgrades`);
      assert.ok(r.timeline[0].t < 300, `${strategy}: first upgrade within 5 minutes (${r.timeline[0].t}s)`);
      assert.ok(r.totals.extracted > 0 && r.totals.earned > 0);
      for (const k of ['assumptions', 'samples', 'revenue', 'expenditure', 'bottlenecks', 'neverBought', 'facilities', 'milestones']) assert.ok(k in r, k);
      assert.match(formatReport(r), /Assumptions/);
    }
  });
}
