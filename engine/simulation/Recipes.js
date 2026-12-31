// Facilities and recipes. The desert kiln ("5 sand -> 1 glass pane") and the orbital salvage
// station are both just facilities running recipes.
//
// Facility: { id, name, kind: 'processor'|'market', position, radius, locked?, auto?, accepts?,
//             autoDeposit?, queue?, parallel?, speedStat?, outputTo?, sells?, autoSell?, priceMultiplier? }
// Recipe:   { id, name, facility, inputs, outputs, duration (s per batch, 0 = instant), energy (per batch),
//             cost (currency per batch), priority, locked?, requires? (condition) }
// Batches are counted, never instantiated: one job can represent 1e10 batches.

import { Inventory } from './Inventory.js';
import { evaluate } from '../core/Conditions.js';

export class Processing {
  constructor(e, def = {}) {
    this.e = e;
    this.recipes = new Map((def.recipes || []).map(r => [r.id, { priority: 0, duration: 0, energy: 0, cost: 0, ...r }]));
    this.facilities = new Map();
    this.unlockedRecipes = new Set();
    for (const f of def.facilities || []) {
      const fac = {
        def: { kind: 'processor', queue: 4, parallel: 1, radius: 6, ...f },
        unlocked: !f.locked, auto: !!f.auto, autoSellPeriodic: !!f.autoSellPeriodic, queue: [], sellTimer: 0,
        stats: { busy: 0, starved: 0, batches: 0, idle: 0 },
      };
      fac.input = new Inventory({ id: 'facility:' + f.id, catalog: e.catalog, rules: f.capacity ? [{ type: f.capacityType || 'quantity', limit: f.capacity }] : [] });
      this.facilities.set(f.id, fac);
    }
    this.energy = { stored: 0 };
  }
  facility(id) { const f = this.facilities.get(id); if (!f) throw new Error(`Unknown facility "${id}"`); return f; }
  facilityName(id) { return this.facilities.get(id)?.def.name || id; }
  recipeName(id) { return this.recipes.get(id)?.name || id; }
  unlockRecipe(id) { this.unlockedRecipes.add(id); this.e.events.emit('recipe:unlocked', id); }
  unlockFacility(id) { this.facility(id).unlocked = true; this.e.events.emit('facility:unlocked', id); }
  setFacility(id, prop, value) { this.facility(id)[prop] = value; this.e.events.emit('facility:changed', { id, prop, value }); }
  recipeAvailable(r) {
    if (typeof r === 'string') r = this.recipes.get(r);
    if (!r) return false;
    if (r.locked && !this.unlockedRecipes.has(r.id)) return false;
    return evaluate(r.requires, this.e);
  }
  recipesFor(fid) { return [...this.recipes.values()].filter(r => r.facility === fid).sort((a, b) => b.priority - a.priority); }
  availableRecipesFor(fid) { return this.recipesFor(fid).filter(r => this.recipeAvailable(r)); }
  // which resources a facility takes from cargo
  accepts(fid, rid) {
    const f = this.facility(fid);
    if (f.def.accepts) return f.def.accepts.includes(rid);
    return this.recipesFor(fid).some(r => this.recipeAvailable(r) && rid in r.inputs);
  }
  deposit(fid, from) {
    const f = this.facility(fid);
    if (!f.unlocked || f.def.kind !== 'processor') return {};
    const moved = from.transferAll(f.input, rid => this.accepts(fid, rid));
    for (const [rid, q] of Object.entries(moved)) this.e.count(`delivered:${rid}`, q);
    if (Object.keys(moved).length) this.e.events.emit('facility:deposit', { facility: fid, moved });
    return moved;
  }
  // Inputs come from the facility's own hold first, then (unless drawFromStorage is false) from
  // central storage, so processed materials can feed further recipes (scrap -> metal -> parts).
  // Automatic processing only uses the hold unless the facility sets autoFromStorage, so it
  // never eats stock the player is saving for an upgrade.
  inputAvailable(f, rid, fromStorage = true) { return f.input.amount(rid) + (!fromStorage || f.def.drawFromStorage === false ? 0 : this.e.inventories.storage.amount(rid)); }
  takeInput(f, rid, q, fromStorage = true) { const a = f.input.remove(rid, q); if (a < q - 1e-12 && fromStorage && f.def.drawFromStorage !== false) this.e.inventories.storage.remove(rid, q - a); }
  maxBatches(fid, r, fromStorage = true) {
    const f = this.facility(fid);
    let n = Infinity;
    for (const [rid, q] of Object.entries(r.inputs)) n = Math.min(n, Math.floor(this.inputAvailable(f, rid, fromStorage) / q + 1e-9));
    if (r.cost > 0) n = Math.min(n, Math.floor(this.e.wallet.balance / r.cost));
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  }
  // Start `times` batches (capped by what is available). Returns batches started.
  enqueue(fid, rid, times = Infinity, { fromStorage = true } = {}) {
    const f = this.facility(fid), r = this.recipes.get(rid);
    if (!f.unlocked || !r || r.facility !== fid || !this.recipeAvailable(r)) return 0;
    const n = Math.min(times, this.maxBatches(fid, r, fromStorage));
    if (!(n >= 1)) return 0;
    // one job per recipe: new batches join the existing job for that recipe
    const same = r.duration > 0 ? f.queue.find(j => j.recipe === rid) : null;
    if (!same && r.duration > 0 && f.queue.length >= f.def.queue) return 0;
    for (const [res, q] of Object.entries(r.inputs)) this.takeInput(f, res, q * n, fromStorage);
    if (r.cost > 0) this.e.wallet.spend(r.cost * n, 'operating:' + rid);
    if (r.duration <= 0) { this.complete(f, r, n); return n; }
    if (same) same.total += n; else f.queue.push({ recipe: rid, total: n, done: 0, progress: 0 });
    this.e.events.emit('facility:queued', { facility: fid, recipe: rid, batches: n });
    return n;
  }
  complete(f, r, n) {
    const to = this.e.inventories[f.def.outputTo || 'storage'];
    for (const [res, q] of Object.entries(r.outputs)) { to.add(res, q * n, { force: true }); this.e.count(`produced:${res}`, q * n); }
    f.stats.batches += n;
    this.e.events.emit('facility:produced', { facility: f.def.id, recipe: r.id, batches: n, outputs: r.outputs });
  }
  update(dt) {
    const e = this.e;
    this.energy.stored = Math.min(e.stats.get('energyCapacity'), this.energy.stored + e.stats.get('energyGeneration') * dt);
    for (const f of this.facilities.values()) {
      if (!f.unlocked) continue;
      if (f.auto && f.def.kind === 'processor') for (const r of this.availableRecipesFor(f.def.id)) this.enqueue(f.def.id, r.id, Infinity, { fromStorage: !!f.def.autoFromStorage });
      if (f.def.kind === 'market' && f.autoSellPeriodic) { f.sellTimer -= dt; if (f.sellTimer <= 0) { f.sellTimer = 2; this.sellList(f.def.id, f.def.autoSell, f.def.autoSellKeep === false ? null : this.researchReserve()); } }
      if (!f.queue.length) { f.stats.idle += dt; continue; }
      // `parallel` (+ the parallelStat, e.g. processing bays) jobs run at once; jobs take turns
      const slots = Math.max(1, Math.floor((f.def.parallel ?? 1) + (f.def.parallelStat ? e.stats.get(f.def.parallelStat) : 0)));
      const speed = f.def.speedStat ? e.stats.get(f.def.speedStat) : 1;
      f.stats.busy += dt;
      // higher-priority recipes take the slots first (stable sort keeps the rotation fair)
      if (f.queue.length > slots) f.queue.sort((a, b) => (this.recipes.get(b.recipe).priority ?? 0) - (this.recipes.get(a.recipe).priority ?? 0));
      for (const job of f.queue.slice(0, slots)) {
        const r = this.recipes.get(job.recipe);
        let batches = Math.min(dt / r.duration * speed, Math.max(0, job.total - job.done - job.progress));
        if (r.energy > 0) {
          const need = batches * r.energy, got = Math.min(need, this.energy.stored);
          this.energy.stored -= got;
          if (got < need) { f.stats.starved += dt * (1 - got / need) / slots; batches *= got / need; }
        }
        job.progress += batches;
        const whole = Math.min(job.total - job.done, Math.floor(job.progress + 1e-9));
        if (whole > 0) { job.progress -= whole; job.done += whole; this.complete(f, r, whole); }
      }
      f.queue = f.queue.filter(j => j.done < j.total);
      if (f.queue.length > slots) f.queue.push(...f.queue.splice(0, 1)); // rotate so every recipe progresses
    }
  }
  price(fid, rid) {
    const f = this.facility(fid), res = this.e.catalog.get(rid);
    if (!f.unlocked || !res.sellable) return 0;
    if (f.def.sells && f.def.sells !== 'all' && !f.def.sells.includes(rid)) return 0;
    return res.value * (f.def.priceMultiplier ?? 1) * this.e.stats.get('sellPrice');
  }
  sell(fid, rid, q = Infinity, from = this.e.inventories.storage) {
    const p = this.price(fid, rid); if (!(p > 0)) return 0;
    const n = from.remove(rid, Math.min(q, from.amount(rid)));
    if (n > 0) { const v = n * p; this.e.wallet.earn(v, 'sales:' + rid); this.e.count(`sold:${rid}`, n); this.e.count('revenue', v); this.e.events.emit('market:sold', { facility: fid, resource: rid, amount: n, value: v }); return v; }
    return 0;
  }
  // Markets with `buys` (a list or 'all') also sell resources to the player at buyMarkup x price,
  // so a resource sold too eagerly never blocks progress for good.
  buyPrice(fid, rid) {
    const f = this.facility(fid), b = f.def.buys, res = this.e.catalog.get(rid);
    if (!f.unlocked || !b || !(b === 'all' || b.includes(rid)) || !(res?.value > 0)) return 0;
    // never below what any market would pay for it, whatever research does to selling prices
    let price = res.value * (f.def.priceMultiplier ?? 1) * (f.def.buyMarkup ?? 3);
    for (const id of this.facilities.keys()) price = Math.max(price, this.price(id, rid));
    return price;
  }
  buy(fid, rid, q) {
    const p = this.buyPrice(fid, rid); if (!(p > 0) || !(q > 0)) return 0;
    const n = Math.min(q, Math.floor(this.e.wallet.balance / p * 1e6) / 1e6); if (!(n > 0)) return 0;
    if (!this.e.wallet.spend(n * p, 'purchase:' + rid)) return 0;
    this.e.inventories.storage.add(rid, n, { force: true }); this.e.count(`bought:${rid}`, n);
    this.e.events.emit('market:bought', { facility: fid, resource: rid, amount: n, value: n * p });
    return n;
  }
  // keep: { resource: amount } left unsold (see researchReserve). A market with
  // `autoSellKeepInputs` never sells what an unlocked automatic processor drawing from storage
  // has a recipe for (gold dust waits for the refinery once there is one).
  sellList(fid, list, keep = null) {
    let v = 0; const storage = this.e.inventories.storage, held = this.facility(fid).def.autoSellKeepInputs ? this.processedInputs() : null;
    for (const [rid, q] of storage.entries()) if ((!list || list === 'all' || list.includes(rid)) && !held?.has(rid)) { const n = q - (keep?.[rid] || 0); if (n > 1e-9) v += this.sell(fid, rid, n); }
    return v;
  }
  processedInputs() {
    const out = new Set();
    for (const f of this.facilities.values()) if (f.unlocked && f.auto && f.def.kind === 'processor' && f.def.autoFromStorage) for (const r of this.availableRecipesFor(f.def.id)) for (const k of Object.keys(r.inputs)) out.add(k);
    return out;
  }
  // What automatic selling leaves alone: the resource costs of research that is available now,
  // costs of the next discovery interactions, and a working stock for multi-input recipes.
  researchReserve() {
    const e = this.e, need = {}, cur = e.wallet.currency, put = (r, q) => { if (r !== cur) need[r] = Math.max(need[r] || 0, q); };
    for (const n of e.tech.nodes.values()) if (e.tech.status(n.id) === 'available') for (const [r, q] of Object.entries(e.tech.cost(n.id))) put(r, q);
    for (const d of e.discoveries.list()) { const st = e.discoveries.nextStage(d.id)?.stage; if (st?.cost) for (const [r, q] of Object.entries(st.cost)) put(r, q); }
    for (const r of this.recipes.values()) if (this.recipeAvailable(r) && Object.keys(r.inputs).length > 1) for (const [k, q] of Object.entries(r.inputs)) put(k, q * 20);
    return need;
  }
  serialize() {
    const fac = {};
    for (const [id, f] of this.facilities) fac[id] = { unlocked: f.unlocked, auto: f.auto, autoSellPeriodic: f.autoSellPeriodic, input: f.input.serialize(), queue: f.queue, stats: f.stats };
    return { facilities: fac, unlockedRecipes: [...this.unlockedRecipes], energy: this.energy.stored };
  }
  restore(o = {}) {
    for (const [id, s] of Object.entries(o.facilities || {})) {
      const f = this.facilities.get(id); if (!f) continue;
      f.unlocked = s.unlocked; f.auto = s.auto; f.autoSellPeriodic = !!s.autoSellPeriodic; f.input.restore(s.input);
      f.queue = (s.queue || []).filter(j => this.recipes.has(j.recipe)); f.stats = s.stats || f.stats;
    }
    for (const r of o.unlockedRecipes || []) this.unlockedRecipes.add(r);
    this.energy.stored = o.energy || 0;
  }
}
