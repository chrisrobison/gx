// Core systems: quantities, stats, inventories, wallet/market transactions, recipes, technology.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Accumulator, sumExact, fmt, clampQ, approxEqual, MAX_QUANTITY } from '../engine/core/Quantity.js';
import { StatBlock } from '../engine/simulation/Stats.js';
import { Inventory, ResourceCatalog } from '../engine/simulation/Inventory.js';
import { Wallet, canPay, pay } from '../engine/simulation/Economy.js';
import { evaluate } from '../engine/core/Conditions.js';
import { engine, step, total } from './helpers.mjs';

const catalog = new ResourceCatalog([
  { id: 'sand', mass: 1, volume: 1 }, { id: 'ore', mass: 3, volume: 0.5 }, { id: 'gas', mass: 0.1, volume: 4, category: 'fluid' },
]);

test('large quantities stay exact past 2^53 and never overflow', () => {
  const a = new Accumulator();
  for (let i = 0; i < 1000; i++) { a.add(1e17); a.add(1); }
  assert.equal(a.value, 1e20 + 1000);
  assert.equal(sumExact([2 ** 53, 1, 1, -(2 ** 53)]), 2);
  assert.equal(clampQ(Infinity), MAX_QUANTITY);
  assert.equal(clampQ(NaN), 0);
  assert.ok(approxEqual(1e300 * 1.0000000000001, 1e300, 1e-9));
  assert.match(fmt(1.08e12), /1\.08\s?T/);
  const inv = new Inventory({ id: 'x', catalog });
  inv.add('sand', 9e18, { force: true }); inv.add('sand', 9e18, { force: true });
  assert.equal(inv.amount('sand'), 1.8e19);
  const w = new Wallet({ currency: 'dollars', startingBalance: 0 });
  w.earn(5e299); w.earn(5e299); w.earn(5e299);
  assert.equal(w.balance, MAX_QUANTITY);
});

test('stat modifiers apply in a defined order: set, add, multiply, override, clamp', () => {
  const s = new StatBlock({ speed: 5 }, { speed: { min: 1, max: 100 } });
  assert.equal(s.get('speed'), 5);
  s.addModifier({ stat: 'speed', op: 'add', value: 2, source: 'a' });
  s.addModifier({ stat: 'speed', op: 'multiply', value: 2, source: 'b' });
  assert.equal(s.get('speed'), 14);                       // (5 + 2) * 2
  s.addModifier({ stat: 'speed', op: 'set', value: 10, source: 'tier1', priority: 1 });
  s.addModifier({ stat: 'speed', op: 'set', value: 8, source: 'tier0', priority: 0 });
  assert.equal(s.get('speed'), 24);                       // highest-priority set wins: (10 + 2) * 2
  s.addModifier({ stat: 'speed', op: 'multiply', value: 10, source: 'c' });
  assert.equal(s.get('speed'), 100);                      // clamped
  s.addModifier({ stat: 'speed', op: 'override', value: 3, source: 'd' });
  assert.equal(s.get('speed'), 3);
  s.removeSource('d'); s.removeSource('c');
  assert.equal(s.get('speed'), 24);
});

test('inventories conserve quantity and enforce quantity, mass and volume limits', () => {
  const a = new Inventory({ id: 'a', catalog, rules: [{ type: 'mass', limit: 30 }] });
  const b = new Inventory({ id: 'b', catalog, rules: [{ type: 'volume', limit: 6 }, { type: 'quantity', limit: 5, category: 'fluid' }] });
  assert.equal(a.add('ore', 20), 10);                     // 10 ore = 30 mass
  assert.ok(a.isFull());
  assert.equal(a.add('sand', 1), 0);
  assert.equal(a.add('sand', 5, { force: true }), 5);     // explicit grants may exceed
  const before = a.amount('ore') + b.amount('ore');
  const moved = a.transfer(b, 'ore');
  assert.equal(moved, 10);                                // 10 ore = 5 volume of 6
  assert.equal(a.amount('ore') + b.amount('ore'), before);
  assert.equal(b.room('gas'), 0.25);                      // 1 volume left / 4 per gas
  assert.equal(b.add('gas', 1), 0.25);
  assert.deepEqual(a.take({ sand: 6 }), null);            // all-or-nothing
  assert.equal(a.amount('sand'), 5);
  assert.deepEqual(a.take({ sand: 5 }), { sand: 5 });
  assert.ok(a.isEmpty());
});

test('payments are atomic: nothing is taken unless everything can be paid', () => {
  const w = new Wallet({ currency: 'credits', startingBalance: 100 });
  const store = new Inventory({ id: 's', catalog }); store.add('ore', 4);
  assert.equal(canPay({ credits: 50, ore: 5 }, w, store), false);
  assert.equal(pay({ credits: 50, ore: 5 }, w, store, 'x'), false);
  assert.equal(w.balance, 100); assert.equal(store.amount('ore'), 4);
  assert.equal(pay({ credits: 50, ore: 4 }, w, store, 'tech:x'), true);
  assert.equal(w.balance, 50); assert.equal(store.amount('ore'), 0);
  assert.equal(w.ledger.spent.tech, 50);
  assert.equal(w.spend(51), false); assert.equal(w.balance, 50);
});

test('recipes: instant and timed processing, byproducts, energy, queue merging, selling and buying', async () => {
  const e = await engine('orbital-janitor');
  const P = e.processing, f = P.facility('salvage-station');
  f.input.add('aluminum-scrap', 35, { force: true });
  assert.equal(P.enqueue('salvage-station', 'sort-aluminum'), 3);   // batches of 10
  assert.equal(P.enqueue('salvage-station', 'sort-aluminum'), 0);   // only 5 left
  f.input.add('aluminum-scrap', 5, { force: true });
  assert.equal(P.enqueue('salvage-station', 'sort-aluminum'), 1);
  assert.equal(f.queue.filter(j => j.recipe === 'sort-aluminum').length, 1); // merged into one job
  step(e, 6);
  assert.equal(e.inventories.storage.amount('aluminum'), 32);        // 4 x 8
  assert.equal(e.inventories.storage.amount('waste'), 8);            // byproduct 4 x 2
  assert.equal(P.enqueue('salvage-station', 'strip-wiring'), 0);    // locked recipe
  // energy starvation slows work instead of losing it
  P.energy.stored = 0; e.stats.addModifier({ stat: 'energyGeneration', op: 'set', value: 0, source: 't', priority: 99 });
  f.input.add('steel-scrap', 10, { force: true }); P.enqueue('salvage-station', 'sort-steel');
  step(e, 3); assert.equal(e.inventories.storage.amount('steel'), 0); assert.ok(f.stats.starved > 0);
  e.stats.removeSource('t'); step(e, 3); assert.equal(e.inventories.storage.amount('steel'), 9);
  // selling and buying go through the wallet ledger
  const v = P.sell('exchange', 'aluminum', 10);
  assert.equal(v, 25); assert.equal(e.wallet.balance, 25); assert.equal(e.wallet.ledger.earned.sales, 25);
  assert.equal(P.buy('exchange', 'aluminum', 2), 2);
  assert.equal(e.wallet.balance, 25 - 2 * 2.5 * 3);
  // the OTG kiln is an ordinary instant recipe
  const o = await engine('trillion-grains');
  o.inventories.carried.add('sand', 10);
  o.visitFacility('kiln'); o.update(0.1);
  assert.equal(o.inventories.storage.amount('glass-pane'), 2);
});

test('technology: prerequisites, conditions, locks, exclusive choices, repeatable cost scaling', async () => {
  const e = await engine('trillion-grains'), T = e.tech;
  assert.equal(T.status('carry-deep-pockets'), 'available');
  assert.equal(T.status('carry-cargo-pants'), 'locked');           // needs the previous tier
  assert.equal(T.status('sun-lens-kiln'), 'hidden');                // locked until unlocked by a discovery
  assert.equal(T.buy('carry-deep-pockets'), false);                 // cannot afford
  e.wallet.earn(1e9);
  assert.equal(T.buy('carry-deep-pockets'), true);
  assert.equal(T.status('carry-cargo-pants'), 'available');
  assert.equal(T.status('hire-digger'), 'locked');                  // condition: owns the spade
  T.node('hire-digger').conditions = null;
  const c0 = T.cost('hire-digger').dollars; assert.ok(T.buy('hire-digger'));
  assert.ok(T.cost('hire-digger').dollars > c0 * 1.5);              // costScale 1.55
  assert.equal(e.automation.count('digger'), 1);
  T.unlock('sun-lens-kiln'); T.unlock('lens-array-drones');
  assert.equal(T.status('lens-array-drones'), 'available');
  assert.equal(T.buy('sun-lens-kiln', { free: true }), true);
  assert.equal(T.status('lens-array-drones'), 'excluded');          // exclusive group
  assert.equal(T.buy('lens-array-drones', { free: true }), false);
});

test('conditions language covers tech, counters, stats, resources and boolean logic', async () => {
  const e = await engine('trillion-grains');
  e.count('trips', 3); e.inventories.storage.add('glass-pane', 4);
  assert.ok(evaluate({ all: [{ counter: 'trips', gte: 3 }, { resource: 'glass-pane', gte: 4 }, 'tool-fingertips'] }, e));
  assert.ok(evaluate({ any: [{ stat: 'capacity', gte: 1000 }, { not: { flag: 'x' } }] }, e));
  assert.ok(!evaluate({ tech: 'carry-deep-pockets' }, e));
  assert.equal(total({ a: 1, b: 2 }), 3);
});
