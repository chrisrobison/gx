// Headless economy simulator.
//
// Plays a game with a scripted player ("bot") on the real engine: the same world adapter,
// extraction, inventories, processing, technology, discoveries and automation that the browser
// runs. Nothing here re-implements game rules; the bot only decides where to go, when to come
// home, what to sell and what to buy, and spends simulated time doing it.
//
// Strategies decide purchases:
//   cheapest            buy whatever available upgrade costs least
//   productivity        buy what raises estimated income the most
//   roi                 buy what raises estimated income the most per credit spent
//   balanced            ROI, but picks up cheap research and discovery tools along the way
//   automation-first    machines and anything that makes them better, then ROI
//   exploration-first   scanners, research and everything the mysteries need; digs out sites
//
// The report lists the time each technology was first bought, income and extraction rates over
// time, revenue and spending by source, waits ("bottlenecks"), technologies the bot could never
// buy, discovery/objective milestones, and the assumptions the bot made about a human player.

import { Engine } from '../core/Engine.js';
import { splitCost } from '../simulation/Economy.js';
import { fmt, fmtTime } from '../core/Quantity.js';
import { references } from '../core/Conditions.js';

export const STRATEGIES = {
  cheapest: 'Buy the cheapest available upgrade whenever it is affordable.',
  productivity: 'Save for whichever upgrade raises estimated income the most.',
  roi: 'Save for the best income gain per credit spent.',
  balanced: 'Best return on investment, plus cheap research and discovery tools along the way.',
  'automation-first': 'Machines and machine upgrades first, then best return.',
  'exploration-first': 'Scanners, research and mystery prerequisites first; digs out discovery sites.',
};

export const DEFAULT_ASSUMPTIONS = {
  travelEfficiency: 0.85,  // average fraction of top speed over a leg (turning, accelerating, aiming)
  aimOverhead: 0.6,        // seconds lost picking and lining up each new target
  dockOverhead: 5,         // seconds spent at home per visit (menus, selling, buying)
  actionEfficiency: 0.92,  // fraction of the tool's cooldown actually used (holding the button)
  oxygenMargin: 1.3,       // safety factor on gauge time before heading home
  dt: 0.5,                 // engine step while travelling or waiting (s)
  reserveTop: 3,           // keep resources needed by this many best candidate upgrades
  sampleEvery: 300,        // seconds between rate samples
  idleStep: 20,            // seconds to wait at home when there is nothing to collect
};

const d3 = (a, b) => Math.hypot(a[0] - b[0], (a[1] ?? 0) - (b[1] ?? 0), a[2] - b[2]);
const STAT_OPS = { 'add-stat': 'add', 'multiply-stat': 'multiply', 'set-stat': 'set', 'override-stat': 'override' };
const INCOME_STATS = new Set(['extractionAmount', 'extractionInterval', 'extractionSpeed', 'extractionRadius', 'capacity', 'cargoMass', 'movementSpeed', 'sellPrice', 'processingSpeed', 'energyGeneration', 'energyCapacity', 'agentSpeed', 'agentCapacity', 'agentYield', 'agentRate']);
const EXPLORE_STATS = new Set(['scanRange', 'detector', 'mapFinds', 'collectibleSlots', 'excavationPower', 'operatingRange', 'cuttingPower']);

export class EconomySimulator {
  constructor(bundle, registries, { strategy = 'balanced', seed, maxHours = 6, assumptions = {}, log = null } = {}) {
    if (!STRATEGIES[strategy]) throw new Error(`Unknown strategy "${strategy}" (${Object.keys(STRATEGIES).join(', ')})`);
    this.bundle = bundle; this.registries = registries; this.strategy = strategy;
    this.A = { ...DEFAULT_ASSUMPTIONS, ...assumptions };
    this.maxTime = maxHours * 3600; this.log = log;
    this.e = new Engine(bundle, { registries, seed });
    this.seed = this.e.seed;
    const e = this.e;
    this.homeId = e.def.ui?.hud?.home || [...e.processing.facilities.values()].find(f => f.def.kind === 'processor')?.def.id;
    this.timeline = []; this.milestones = []; this.samples = []; this.waits = []; this.notes = [];
    this.avgTrip = 40; this.purchases = 0; this.stalled = new Map(); this.goal = null; this.goalSince = 0; this.lastSample = -Infinity; this.prev = { t: 0, earned: 0, extracted: 0 };
    this.missionTech = this.collectMissionTech();
    e.events.on('tech:acquired', ({ id, level }) => this.timeline.push({ t: e.time, id, name: e.tech.name(id), level }));
    e.events.on('discovery:state', ({ id, state, cause }) => { if (cause !== 'initial' && ['investigated', 'understood', 'exposed'].includes(state)) this.milestones.push({ t: e.time, kind: 'discovery', id, state }); });
    e.events.on('objective:complete', ({ objective }) => this.milestones.push({ t: e.time, kind: objective.kind === 'victory' ? 'victory' : 'objective', id: objective.id, title: objective.title }));
    e.events.on('mystery:resolved', ({ mystery }) => this.milestones.push({ t: e.time, kind: 'mystery', id: mystery.id, title: mystery.title }));
    e.events.on('player:recalled', () => this.notes.push({ t: e.time, text: 'gauge ran out: emergency recall' }));
  }

  // technologies that discovery stages, journal entries or objectives depend on
  collectMissionTech() {
    const out = new Set(), b = this.bundle;
    const scan = c => { for (const r of references(c)) if (r.kind === 'tech') out.add(r.id); };
    for (const d of b.discoveries?.discoveries || []) for (const st of Object.values(d.stages || {})) scan(st.when);
    for (const x of b.narrative?.entries || []) scan(x.when);
    for (const o of b.objectives || []) scan(o.when);
    return out;
  }

  get home() { const f = this.e.processing.facility(this.homeId); return f.def.dock || f.def.position || this.e.def.player.spawn; }

  // ---------------------------------------------------------------- time
  advance(seconds, path = null) {
    const e = this.e, dt = this.A.dt;
    let left = seconds;
    while (left > 1e-9) {
      const h = Math.min(dt, left);
      if (path) { const k = 1 - (left - h) / seconds; e.player.position = path(k); }
      e.update(h); left -= h;
      if (e.time - this.lastSample >= this.A.sampleEvery) this.sample();
    }
    if (path) e.player.position = path(1);
  }
  surface(p) { const w = this.e.world; return w.surfaceHeight ? [p[0], w.surfaceHeight(p[0], p[2]) + 1.6, p[2]] : p; }
  travel(to) {
    const e = this.e, from = [...e.player.position], d = d3(from, to);
    if (d < 0.5) return 0;
    const v = Math.max(0.1, e.stats.get('movementSpeed') * this.A.travelEfficiency), t = d / v;
    this.advance(t, k => this.surface([from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k]));
    return d;
  }
  gaugeLeft() {
    const e = this.e; let left = Infinity;
    for (const gd of e.gaugeDefs) { const max = e.gaugeMax(gd); if (!Number.isFinite(max) || !gd.drain) continue; left = Math.min(left, (e.gauges[gd.id] ?? max) / gd.drain); }
    return left;
  }

  // ---------------------------------------------------------------- trips
  pickTarget() {
    const e = this.e, w = e.world, caps = e.playerCapabilities(), home = this.home;
    const range = e.stats.get('operatingRange');
    // the explorer works on discovery sites every other trip, so it still earns a living; everyone
    // else digs out a found site every fourth trip (players follow the story too)
    if ((this.trips || 0) % (this.strategy === 'exploration-first' ? 2 : 4) === 0) { const t = this.siteTarget(); if (t) return t; }
    // finish the patch you are working on before flying somewhere else
    const here = e.player.position, spawn = e.def.player.spawn || [0, 0, 0], W = e.hooks.targetWeight;
    const fc = e.inventories.carried.freeCapacity(), fcap = Math.min(fc.quantity, fc.mass, fc.volume);
    if (d3(here, home) > 5) {
      const t = w.findExtractionTarget(here, { range: 35 + e.stats.get('extractionRadius') * 2, capabilities: caps, home: here, capacity: Number.isFinite(fcap) ? fcap : 0, weigh: W ? (x, z) => W(x, z, null) : undefined });
      // with a preference (survey results), the local patch must be about as good as what is known elsewhere
      let ok = !!t; if (t && W) { const g = w.findExtractionTarget(home, { range: Number.isFinite(range) ? range * 0.95 : Infinity, capabilities: caps, home, capacity: Number.isFinite(fcap) ? fcap : 0, weigh: (x, z) => W(x, z, null) }); if (g && W(t.point[0], t.point[2], null) < 0.6 * W(g.point[0], g.point[2], null)) ok = false; }
      if (ok && (!Number.isFinite(range) || d3(t.point, spawn) < range * 0.95)) return t;
    }
    const R = Number.isFinite(range) ? range * 0.95 : Infinity, free = e.inventories.carried.freeCapacity(), cap = Math.min(free.quantity, free.mass, free.volume);
    // a system may know where the good material is (e.g. survey results): prefer it
    const weigh = W ? (x, z) => W(x, z, null) : undefined;
    // go and get a raw material an upgrade is waiting on
    const want = this.wantedRaw();
    const avoid = e.automation.claimed();
    if (want.length) { const t = w.findExtractionTarget(here, { range: R, capabilities: caps, rng: e.rng, home, resources: want, deep: true, capacity: cap, avoid, weigh }); if (t) return t; }
    return w.findExtractionTarget(here, { range: R, capabilities: caps, rng: e.rng, home, capacity: Number.isFinite(cap) ? cap : 0, avoid, weigh });
  }
  // raw materials the current goal is short of and that only some objects contain
  wantedRaw() {
    const e = this.e; if (!this.goal || e.time - this.goalSince < 120) return [];
    const { res } = splitCost(e.tech.cost(this.goal), e.wallet), out = new Set(), world = e.world.getRemainingResources?.() || {};
    const recipes = [...e.processing.recipes.values()].filter(r => e.processing.recipeAvailable(r));
    const want = (rid, depth) => {
      if ((world[rid] || 0) > 0) { out.add(rid); return; }
      if (depth > 2) return;
      for (const r of recipes) if (rid in r.outputs) for (const k of Object.keys(r.inputs)) want(k, depth + 1);
    };
    for (const [r, q] of Object.entries(res)) if (e.stock().amount(r) < q) want(r, 0);
    return [...out];
  }
  // a discovery waiting for material to be cleared around it
  siteTarget() {
    const e = this.e, D = e.discoveries, w = e.world, caps = e.playerCapabilities();
    for (const d of D.list()) {
      if (d.index === 0 || d.complete) continue;
      const nx = D.nextStage(d.id); if (!nx?.stage || !['material-removed', 'dig'].includes(nx.stage.type)) continue;
      const s = D.site(d.id); if (!s) continue;
      if (s.cover?.length) { const c = s.cover.filter(x => !x.gone && x.mass > 0 && w.meets?.(x.requires, caps) !== false).sort((a, b) => d3(a.pos, e.player.position) - d3(b.pos, e.player.position))[0]; if (c) return { point: [...c.pos], entityId: c.id, site: d.id }; continue; }
      const id = s.entity && s.kind === 'entity' ? s.entity : s.parent;
      if (id) { const en = w.byId.get(id); if (en && !en.gone && en.mass > 0) { const l = en.layers?.find(l => l.mass > 1e-9); if (!l || w.meets(l.requires, caps)) return { point: [...en.pos], entityId: en.id, site: d.id }; } continue; }
      let p = w.sitePosition(s); if (!p) continue;
      // heightfield sites: dig wherever over the site there is still material the tools can take
      // (the centre may already be down to bedrock while the rim still covers the find)
      if (s.vertices?.length && w.strata) {
        let bi = -1, bv = 1e-6; for (const i of s.vertices) { const a = w.strata.accessible(i, caps, null).amount; if (a > bv) { bv = a; bi = i; } }
        if (bi < 0) continue;
        const x = -w.HALF + (bi % w.N) * w.CELL, z = -w.HALF + ((bi / w.N) | 0) * w.CELL; p = [x, w.surfaceHeight(x, z), z];
      }
      // layered ground: only dig where the tools can (clay or rock may need a better one)
      const m = w.materialAt?.(p); if (m?.requires && Object.entries(m.requires).some(([k, v]) => !(caps(k) >= v))) continue;
      return { point: this.surface(p).map((v, i) => (i === 1 ? v - 1.6 : v)), site: d.id };
    }
    return null;
  }
  trip() {
    const e = this.e, w = e.world, carried = e.inventories.carried;
    this.trips = (this.trips || 0) + 1;
    // game systems can act for the bot before it sets out (e.g. take survey samples)
    for (const sys of Object.values(e.systems)) sys.simulator?.beforeTrip?.(this);
    // or play the whole outing the way the game's own rules want (e.g. clear a road and come
    // back); the hook spends the player's time through travel() and advance() like a trip does
    for (const sys of Object.values(e.systems)) { const r = sys.simulator?.trip?.(this); if (r !== undefined && r !== null) return r; }
    let target = this.pickTarget();
    if (!target) return false;
    const start = e.time; this.tripStart = start;
    let legs = 0, actions = 0;
    while (!carried.isFull() && target) {
      const p = target.entityId ? w.byId.get(target.entityId)?.pos || target.point : target.point;
      const dist = this.travel(this.standOff(p, target));
      this.advance(this.A.aimOverhead); legs++;
      this.interactNearby();
      let r;
      do {
        // batch actions into engine steps
        const iv = e.actionInterval() / this.A.actionEfficiency, k = Math.max(1, Math.floor(this.A.dt / iv));
        for (let i = 0; i < k; i++) {
          const pt = target.entityId ? w.byId.get(target.entityId)?.pos || target.point : target.point;
          r = e.playerExtract({ point: pt, entityId: target.entityId ?? null }); actions++;
          if (!r.total) break;
        }
        this.advance(iv * k);
        if (this.gaugeLeft() < this.returnTime() * this.A.oxygenMargin + 2) break;
      } while (r.total > 0 && !carried.isFull() && e.time - start < 3600);
      // a game system may free the load on the spot (e.g. dump overburden) so digging continues
      if (carried.isFull() && Object.values(e.systems).some(sys => sys.simulator?.onFull?.(this))) { if (legs++ > 60) break; continue; }
      if (carried.isFull() || this.gaugeLeft() < this.returnTime() * this.A.oxygenMargin + 2) break;
      if (r.reason === 'blocked') this.blocked = (this.blocked || 0) + 1;
      if (legs > 40 || e.time - start > 3600) break;
      target = this.pickTarget();
      void dist;
    }
    const out = d3(e.player.position, this.home);
    this.avgTrip = this.avgTrip * 0.8 + out * 0.2;
    this.travel(this.home);
    this.extractActions = (this.extractActions || 0) + actions;
    return true;
  }
  standOff(p, target) {
    const e = this.e, reach = e.stats.get('reach') || 2;
    if (!e.world.surfaceHeight && target.entityId) { const en = e.world.byId.get(target.entityId), r = (en?.radius || 1) * (en?.scale || 1) + reach * 0.6; const h = this.home, d = d3(p, h) || 1; return [p[0] + (h[0] - p[0]) / d * r, p[1] + (h[1] - p[1]) / d * r, p[2] + (h[2] - p[2]) / d * r]; }
    return this.surface(p);
  }
  returnTime() { return d3(this.e.player.position, this.home) / Math.max(0.1, this.e.stats.get('movementSpeed') * this.A.travelEfficiency); }
  // use any discovery interaction that is ready and in range
  interactNearby() {
    const D = this.e.discoveries;
    for (let guard = 0; guard < 12; guard++) {
      const it = D.interactables(this.e.player.position).find(x => x.ready); if (!it) break;
      D.interact(it.id); this.advance(1);
    }
  }
  readySites() { const D = this.e.discoveries; return D.list().some(d => d.index > 0 && !d.complete && D.interaction(d.id)?.ready); }
  // fly to discovery sites that can be advanced right now
  visitSites() {
    const e = this.e, D = e.discoveries;
    for (const d of D.list()) {
      if (d.index === 0 || d.complete) continue;
      const it = D.interaction(d.id); if (!it?.ready) continue;
      const s = D.site(d.id), p = e.world.sitePosition(s); if (!p) continue;
      const range = e.stats.get('operatingRange'); if (Number.isFinite(range) && d3(p, e.def.player.spawn || [0, 0, 0]) > range) continue;
      const r = (s.radius || 0) + Math.min(it.range, 20) * 0.5, h = this.home, dd = d3(p, h) || 1;
      this.travel([p[0] + (h[0] - p[0]) / dd * r, p[1] + (h[1] - p[1]) / dd * r, p[2] + (h[2] - p[2]) / dd * r].map((v, i) => (e.world.surfaceHeight && i === 1 ? e.world.surfaceHeight(p[0], p[2]) + 1.6 : v)));
      this.advance(2); this.interactNearby();
    }
    this.travel(this.home);
  }

  // ---------------------------------------------------------------- at home
  atHome() {
    const e = this.e, P = e.processing;
    // walk only to processors that take something in the cargo, and to the market
    const carried = e.inventories.carried, wanted = f => f.def.kind === 'market' ? !!f.def.autoSell : carried.entries().some(([r, q]) => q > 0 && P.accepts(f.def.id, r));
    for (const f of P.facilities.values()) if (f.unlocked && f.def.position && wanted(f)) {
      if (d3(e.player.position, f.def.dock || f.def.position) > (f.def.radius ?? 8)) this.travel(f.def.dock || f.def.position);
      e.visitFacility(f.def.id);
    }
    this.advance(this.A.dockOverhead);
    this.process(); this.sell(); this.buy(); this.sell();
  }
  // queue every recipe worth running, without eating stock that research is waiting on; also
  // make things nobody buys when an upgrade or discovery needs them (e.g. power cells)
  process() {
    const e = this.e, P = e.processing, need = this.reserves(false), stock = e.stock();
    for (const f of P.facilities.values()) if (f.unlocked && f.def.kind === 'processor') for (const r of P.availableRecipesFor(f.def.id)) {
      const wanted = Object.entries(r.outputs).find(([k]) => (need[k] || 0) > stock.amount(k));
      if (!wanted && !this.worthProcessing(r)) continue;
      let n = Infinity;
      for (const [k, q] of Object.entries(r.inputs)) { const spare = Object.keys(r.inputs).length > 1 && !wanted ? stock.amount(k) - (need[k] || 0) : stock.amount(k); n = Math.min(n, Math.floor(spare / q + 1e-9)); }
      if (wanted) {
        const want = Math.ceil((need[wanted[0]] - stock.amount(wanted[0])) / wanted[1]), mk = this.market();
        // buy inputs that can no longer be collected (the world may be empty by now)
        if (n < want && mk) for (const [k, q] of Object.entries(r.inputs)) { const short = q * want - stock.amount(k), p = P.buyPrice(mk.def.id, k); if (short > 0 && p > 0 && e.wallet.balance > short * p * 2) P.buy(mk.def.id, k, short); }
        n = Infinity; for (const [k, q] of Object.entries(r.inputs)) n = Math.min(n, Math.floor(stock.amount(k) / q + 1e-9));
        n = Math.min(n, want);
      }
      if (n >= 1) P.enqueue(f.def.id, r.id, n);
    }
  }
  worthProcessing(r) { let vin = 0, vout = 0; for (const [k, q] of Object.entries(r.inputs)) vin += q * this.unitValue(k); for (const [k, q] of Object.entries(r.outputs)) vout += q * this.unitValue(k); return vout >= vin * 0.999 || vin === 0; }
  // buy a missing resource for the goal when the market sells it and money is not the problem
  buyMissing(id) {
    const e = this.e, mk = this.market(); if (!mk) return false;
    const { money, res } = splitCost(e.tech.cost(id), e.wallet); let spend = 0; const list = [];
    for (const [r, q] of Object.entries(res)) { const n = q - e.stock().amount(r); if (n > 1e-9) { const p = e.processing.buyPrice(mk.def.id, r); if (!(p > 0)) return false; spend += n * p; list.push([r, n]); } }
    if (!list.length || e.wallet.balance < money + spend) return false;
    for (const [r, n] of list) e.processing.buy(mk.def.id, r, n);
    this.bought = (this.bought || 0) + spend; return true;
  }
  market() { return [...this.e.processing.facilities.values()].find(f => f.unlocked && f.def.kind === 'market'); }
  unitValue(rid) { const mk = this.market(); return mk ? this.e.processing.price(mk.def.id, rid) : this.e.catalog.get(rid)?.value || 0; }
  reserves(withRecipes = true) {
    const need = {}, e = this.e;
    const add = id => { const { res } = splitCost(e.tech.cost(id), e.wallet); for (const [r, q] of Object.entries(res)) need[r] = Math.max(need[r] || 0, q); };
    const ranked = this.rankCandidates().slice(0, this.A.reserveTop);
    for (const c of ranked) add(c.id);
    if (this.goal && e.tech.status(this.goal) === 'available') add(this.goal);
    // keep inputs of profitable recipes that need storage stock
    const P = e.processing;
    if (withRecipes) for (const f of P.facilities.values()) if (f.unlocked && f.def.kind === 'processor') for (const r of P.availableRecipesFor(f.def.id)) if (this.worthProcessing(r) && Object.keys(r.inputs).length > 1) for (const [k, q] of Object.entries(r.inputs)) need[k] = Math.max(need[k] || 0, q * 20);
    // discovery interaction costs
    for (const d of e.discoveries.list()) { const nx = e.discoveries.nextStage(d.id); if (nx?.stage?.cost) for (const [k, q] of Object.entries(nx.stage.cost)) if (k !== e.wallet.currency) need[k] = Math.max(need[k] || 0, q); }
    return need;
  }
  sell() {
    const e = this.e, P = e.processing, mk = this.market(); if (!mk) return;
    const keep = this.reserves();
    for (const [rid, q] of e.inventories.storage.entries()) { const extra = q - (keep[rid] || 0); if (extra > 1e-9 && P.price(mk.def.id, rid) > 0) P.sell(mk.def.id, rid, extra); }
    // raw material that nothing available can process is sold from the hold
    for (const f of P.facilities.values()) if (f.unlocked && f.def.kind === 'processor' && f.def.sellFromHold !== false) for (const [rid, q] of f.input.entries()) {
      if (P.availableRecipesFor(f.def.id).some(r => rid in r.inputs)) continue;
      if ((keep[rid] || 0) > 0) continue;
      if (P.price(mk.def.id, rid) > 0) P.sell(mk.def.id, rid, q, f.input);
    }
  }

  // ---------------------------------------------------------------- purchases
  costValue(id) {
    const e = this.e, { money, res } = splitCost(e.tech.cost(id), e.wallet);
    let v = money; for (const [r, q] of Object.entries(res)) v += q * (this.unitValue(r) || 50);
    return v;
  }
  obtainable() {
    const e = this.e, P = e.processing, have = new Set();
    for (const [r, q] of Object.entries(e.world.getRemainingResources?.() || {})) if (q > 0) have.add(r);
    for (const [r] of e.inventories.storage.entries()) have.add(r);
    for (const f of P.facilities.values()) for (const [r] of f.input.entries()) have.add(r);
    const mk = this.market(); if (mk) for (const r of e.catalog.ids?.() || []) if (P.buyPrice(mk.def.id, r) > 0) have.add(r);
    let grew = true;
    while (grew) { grew = false; for (const f of P.facilities.values()) if (f.unlocked) for (const r of P.availableRecipesFor(f.def.id)) if (Object.keys(r.inputs).every(k => have.has(k))) for (const k of Object.keys(r.outputs)) if (!have.has(k)) { have.add(k); grew = true; } }
    return have;
  }
  candidates() {
    const e = this.e, T = e.tech, have = this.obtainable(), out = [];
    for (const n of T.nodes.values()) {
      if (T.status(n.id) !== 'available') continue;
      if ((this.stalled.get(n.id) ?? -Infinity) > e.time) continue;
      const { res } = splitCost(T.cost(n.id), e.wallet);
      if (!Object.keys(res).every(r => have.has(r) || e.stock().amount(r) >= res[r])) { this.unobtainable = this.unobtainable || new Set(); this.unobtainable.add(n.id); continue; }
      out.push(n);
    }
    return out;
  }
  // technologies that become available once `n` is owned (all their other requirements met)
  opensNext(n) {
    const T = this.e.tech, out = [];
    for (const d of T.nodes.values()) {
      if (T.has(d.id) || !T.isUnlocked(d.id) || !(d.requires || []).includes(n.id)) continue;
      if ((d.requires || []).every(r => r === n.id || T.has(r))) out.push(d);
    }
    return out;
  }
  // estimated income per second with the current stats (the whatIf sandbox swaps them)
  rate(extraAgents = {}, extraRecipes = new Set()) {
    const e = this.e, S = k => e.stats.get(k), A = this.A;
    const rules = e.def.player.inventory?.rules || [{ type: 'quantity', stat: 'capacity' }];
    const cap = Math.min(...rules.map(r => (r.stat ? S(r.stat) : r.limit ?? Infinity)));
    const x = S('extractionAmount') / Math.max(1e-3, S('extractionInterval') / Math.max(1e-6, S('extractionSpeed'))) * A.actionEfficiency;
    const v = Math.max(0.1, S('movementSpeed') * A.travelEfficiency), d = Math.max(10, this.avgTrip);
    const cycle = cap / x + 2 * d / v + A.aimOverhead * 2 + A.dockOverhead;
    let units = cap / cycle;
    for (const [id, t] of e.automation.types) {
      const n = e.automation.count(id) + (extraAgents[id] || 0); if (!n) continue;
      const acap = (t.capacity || t.capacityMass || 10) * S('agentCapacity'), ay = (t.extraction?.amount || 1) * S('agentYield') / Math.max(1e-3, (t.extraction?.interval || 1) / S('agentRate'));
      const as = Math.max(0.1, (t.speed || 5) * S('agentSpeed')), ad = Math.max(20, d * 1.3);
      units += n * acap / (acap / ay + 2 * ad / as + 3);
    }
    // game systems can scale the estimate (e.g. survey instruments: knowing where the gold is
    // raises the grade of what gets dug); they read current stats, so whatIf sees upgrades too
    let k = 1; for (const sys of Object.values(e.systems)) k *= sys.simulator?.rateFactor?.(this) ?? 1;
    // and can add income that does not come from selling what is dug (e.g. contracts paid for
    // clearing ground); whatIf passes the node being considered and the machines it would add
    let passive = 0; for (const sys of Object.values(e.systems)) passive += sys.simulator?.income?.(this, { node: this.considering || null, agents: extraAgents }) ?? 0;
    return units * this.valuePerUnit(extraRecipes) * k + passive;
  }
  valuePerUnit(extraRecipes) {
    const e = this.e, P = e.processing, mk = this.market(); if (!mk) return 0;
    const sp = e.stats.get('sellPrice'), price = r => (e.catalog.get(r)?.sellable === false ? 0 : (e.catalog.get(r)?.value || 0) * (mk.def.priceMultiplier ?? 1) * sp);
    const recipes = [...P.recipes.values()].filter(r => P.recipeAvailable(r) || extraRecipes.has(r.id));
    const memo = new Map();
    const best = (rid, depth = 0) => {
      if (memo.has(rid)) return memo.get(rid);
      memo.set(rid, price(rid));
      let v = price(rid);
      if (depth < 4) for (const r of recipes) {
        if (!(rid in r.inputs)) continue;
        let out = 0, other = 0;
        for (const [k, q] of Object.entries(r.outputs)) out += q * best(k, depth + 1);
        for (const [k, q] of Object.entries(r.inputs)) if (k !== rid) other += q * best(k, depth + 1);
        v = Math.max(v, (out - other) / r.inputs[rid]);
      }
      memo.set(rid, v); return v;
    };
    const rem = e.world.getRemainingResources?.() || {}; let tot = 0, val = 0;
    for (const [r, q] of Object.entries(rem)) { if (!(q > 0)) continue; tot += q; val += q * best(r); }
    // processing capacity limit (energy and speed) on the main processor
    return tot > 0 ? val / tot : 0;
  }
  whatIf(node) {
    const e = this.e, src = '__whatif', st = e.stats, agents = {}, recipes = new Set();
    for (const x of node.effects || []) {
      if (STAT_OPS[x.type]) st.addModifier({ stat: x.stat, op: STAT_OPS[x.type], value: x.value, source: src, priority: x.priority ?? 0 });
      else if (x.type === 'equip') { const it = e.equipment.item(x.item); for (const [k, v] of Object.entries(it.stats || {})) st.addModifier({ stat: k, op: 'set', value: v, source: src, priority: (it.tier ?? 0) + 0.5 }); }
      else if (x.type === 'add-agent') agents[x.agent] = (agents[x.agent] || 0) + (x.count ?? 1);
      else if (x.type === 'unlock-recipe') recipes.add(x.id);
    }
    this.considering = node;
    try { return this.rate(agents, recipes); }
    finally { this.considering = null; st.removeSource(src); }
  }
  // technologies a found discovery is waiting on right now, with their prerequisites: a player
  // following the story saves for these (e.g. the tool that opens a chamber they have found)
  storyNeeds(income = 0) {
    const e = this.e, D = e.discoveries, out = new Map(), add = (id, w = 2) => { if (!e.tech.nodes.has(id) || (out.get(id) || 0) >= w) return; out.set(id, w); for (const r of e.tech.node(id).requires || []) add(r, w); };
    const KEYS = ['detect', 'expose', 'access', 'investigate', 'understand'];
    // hidden finds that need an instrument to be detected at all (proximity measured by a stat,
    // like a radar's range): the cheapest technology that provides that stat
    const raises = stat => [...e.tech.nodes.values()].filter(n => (n.effects || []).some(x => (x.type === 'equip' && (e.equipment.item(x.item).stats?.[stat] || 0) > 0) || (x.stat === stat && x.value > 0)));
    for (const d of D.list()) {
      if (d.index !== 0) continue;
      const det = D.def(d.id).stages.detect; if (det?.type !== 'proximity' || typeof det.range !== 'string' || e.stats.get(det.range) > 0) continue;
      // the whole chain to that instrument must cost less than ~half an hour of income
      const chain = id => { const seen = new Set(), walk = x => { if (seen.has(x) || e.tech.has(x)) return; seen.add(x); for (const r of e.tech.node(x).requires || []) walk(r); }; walk(id); return [...seen]; };
      const opts = raises(det.range).filter(n => !e.tech.has(n.id)).map(n => ({ n, ids: chain(n.id) })).map(o => ({ ...o, cost: o.ids.reduce((t, x) => t + this.costValue(x), 0) })).sort((a, b) => a.cost - b.cost);
      if (opts[0] && opts[0].cost < Math.max(1e-9, income) * 1800) add(opts[0].n.id, 1);
    }
    // technologies a found discovery waits on, once the whole chain costs less than ~half an hour
    // of income (before that, a player keeps building the economy that will pay for them)
    const chainCost = id => { const seen = new Set(), walk = x => { if (seen.has(x) || e.tech.has(x) || !e.tech.nodes.has(x)) return; seen.add(x); for (const r of e.tech.node(x).requires || []) walk(r); }; walk(id); let t = 0; for (const x of seen) t += this.costValue(x); return t; };
    for (const d of D.list()) {
      if (d.index === 0 || d.complete) continue;
      const def = D.def(d.id); for (const k of KEYS.slice(d.index)) { const st = def.stages[k]; if (st?.when) for (const r of references(st.when)) if (r.kind === 'tech' && !e.tech.has(r.id) && chainCost(r.id) < Math.max(1e-9, income) * 1800) add(r.id); }
    }
    return out;
  }
  rankCandidates() {
    const e = this.e, base = this.rate(), list = [], story = this.strategy === 'cheapest' ? new Map() : this.storyNeeds(base);
    for (const n of this.candidates()) {
      const cost = Math.max(1, this.costValue(n.id)); let gain = this.whatIf(n) - base;
      // a gateway (a tool that only lets you sign a better contract, a licence that only opens a
      // building) earns nothing itself: value it by the best purchase it opens, sharing the price
      // (opt-in per game, game.json "simulator": { "gateways": true }: a game whose estimates
      // overrate some purchase would chase that purchase through its prerequisites too)
      if (e.def.simulator?.gateways) for (const d of this.opensNext(n)) { const g2 = this.whatIf({ id: d.id, effects: [...(n.effects || []), ...(d.effects || [])] }) - base, c2 = cost + Math.max(1, this.costValue(d.id)); if (g2 > 1e-12 && g2 / c2 > Math.max(0, gain) / cost) gain = g2 * cost / c2; }
      const stats = (n.effects || []).flatMap(x => (x.type === 'equip' ? Object.keys(e.equipment.item(x.item).stats || {}) : x.stat ? [x.stat] : []));
      const automation = (n.effects || []).some(x => x.type === 'add-agent' || x.type === 'set-facility') || stats.some(s => s.startsWith('agent'));
      const exploring = this.missionTech.has(n.id) || stats.some(s => EXPLORE_STATS.has(s)) || ['scanning', 'archaeology', 'analysis'].includes(n.track);
      // story weight: 2 = a found discovery waits on it; 1 = an instrument that detects a hidden one
      // (urgent only once it costs less than ~half an hour of income)
      list.push({ id: n.id, cost, gain, roi: gain / cost, automation, exploring, income: stats.some(s => INCOME_STATS.has(s)), story: story.get(n.id) || 0 });
    }
    // story goals come first for every strategy but "cheapest" (automation-first after its machines)
    if (story.size && list.some(c => c.story)) { const S0 = this.strategy; return list.sort((a, b) => (b.story - a.story) || (S0 === 'automation-first' ? b.automation - a.automation : 0) || (b.gain > 1e-12 ? b.roi : -1 / b.cost) - (a.gain > 1e-12 ? a.roi : -1 / a.cost)); }
    const S = this.strategy, by = f => list.sort((a, b) => f(b) - f(a) || a.cost - b.cost);
    if (S === 'cheapest') return list.sort((a, b) => a.cost - b.cost);
    if (S === 'productivity') return by(c => c.gain);
    if (S === 'roi') return by(c => (c.gain > 1e-12 ? c.roi : -1 / c.cost));
    // (a game can set "simulator": { "automationFloor": 0.2 }: then a machine jumps the queue only
    // if it returns at least that fraction of what the best purchase would, so the bot does not buy
    // machines with nothing left to do)
    if (S === 'automation-first') { const fl = e.def.simulator?.automationFloor || 0, top = Math.max(0, ...list.map(c => c.roi)); return by(c => (c.automation && (!fl || (c.gain > 1e-12 && c.roi >= top * fl)) ? 1e9 : 0) + (c.gain > 1e-12 ? c.roi : -1 / c.cost)); }
    const inc = Math.max(1e-9, base);
    // exploration tools first, as long as one costs no more than ~10 minutes of current income
    if (S === 'exploration-first') return by(c => (c.exploring && c.cost < inc * 600 + 50 ? 1e9 - c.cost / 1e9 : 0) + (c.gain > 1e-12 ? c.roi : -1 / c.cost));
    // balanced: ROI, but a cheap non-income node (research, scanners, mysteries) is taken when it
    // costs less than ~2 minutes of current income
    const early = this.purchases < 3;   // the first few purchases always go to income
    return by(c => (!early && !c.income && c.cost < inc * 120 ? 1e6 : 0) + (!early && c.exploring && this.missionTech.has(c.id) && c.cost < inc * 180 ? 1e5 : 0) + (c.gain > 1e-12 ? c.roi : -1 / c.cost));
  }
  buy() {
    const e = this.e;
    for (let guard = 0; guard < 50; guard++) {
      const ranked = this.rankCandidates(); if (!ranked.length) { this.goal = null; return; }
      const g = ranked[0];
      if (g.id !== this.goal) { this.closeWait(); this.goal = g.id; this.goalSince = e.time; this.goalStock = null; }
      if (!e.tech.canBuy(g.id) && e.time - this.goalSince > 60 && this.buyMissing(g.id)) this.notes.push({ t: e.time, text: `bought missing materials for ${e.tech.name(g.id)}` });
      if (!e.tech.canBuy(g.id)) {
        // a goal held up for a long time by a resource whose stock is not growing is set aside for
        // a while (the resource may need equipment the bot does not have yet)
        const { res } = splitCost(e.tech.cost(g.id), e.wallet), stock = Object.keys(res).reduce((t, r) => t + e.stock().amount(r), 0);
        if (e.time - this.goalSince > 900 && Object.keys(res).some(r => e.stock().amount(r) < res[r]) && stock <= (this.goalStock ?? 0) + 1e-9) {
          this.stalled.set(g.id, e.time + 1800); this.notes.push({ t: e.time, text: `set aside ${e.tech.name(g.id)}: a resource it needs was not coming in` });
          this.closeWait(); this.goal = null; continue;
        }
        if (e.time - this.goalSince > 900) { this.goalStock = stock; this.goalSince = e.time - 600; }
        // while saving, spend clear surplus on other affordable upgrades that do not compete for
        // the goal's resources
        const gm = splitCost(e.tech.cost(g.id), e.wallet), surplus = e.wallet.balance - Math.min(gm.money, e.wallet.balance * 0.75);
        const extra = ranked.slice(1).find(c => { const cc = splitCost(e.tech.cost(c.id), e.wallet); return e.tech.canBuy(c.id) && cc.money <= surplus * 0.5 && !Object.keys(cc.res).some(r => r in gm.res); });
        if (extra) { e.tech.buy(extra.id); this.purchases++; continue; }
        return;
      }
      e.tech.buy(g.id); this.purchases++; this.closeWait(true);
      this.goal = null;
    }
  }
  closeWait(bought = false) {
    if (!this.goal) return;
    const waited = this.e.time - this.goalSince;
    if (waited >= 120) {
      const { money, res } = splitCost(this.e.tech.cost(this.goal), this.e.wallet);
      const short = Object.entries(res).filter(([r, q]) => this.e.stock().amount(r) < q).map(([r]) => r);
      this.waits.push({ from: this.goalSince, to: this.e.time, id: this.goal, waited, bought, short: short.length ? short : money > this.e.wallet.balance ? [this.e.wallet.currency] : [] });
    }
  }

  // ---------------------------------------------------------------- run & report
  sample() {
    const e = this.e, t = e.time, dt = Math.max(1, t - this.prev.t);
    const earned = e.wallet.totalEarned, ex = e.counters.extracted || 0;
    const agentsDelivered = e.automation.agents.reduce((s, a) => s + (a.delivered || 0), 0);
    this.samples.push({
      t: Math.round(t), balance: e.wallet.balance, incomePerMin: (earned - this.prev.earned) / dt * 60, extractedPerMin: (ex - this.prev.extracted) / dt * 60,
      agents: e.automation.agents.length, agentShare: ex > 0 ? agentsDelivered / ex : 0, metric: this.metric(), techs: this.timeline.length,
    });
    this.prev = { t, earned, extracted: ex }; this.lastSample = t;
  }
  metric() {
    const w = this.e.world;
    return w.metric ? w.metric('removedFraction') : null;
  }
  victoryDone() { const ids = (this.bundle.objectives || []).filter(o => o.kind === 'victory').map(o => o.id); return ids.length > 0 && ids.every(id => this.e.objectives.isComplete(id)); }
  run() {
    const e = this.e, wall = Date.now();
    this.sample();
    let idle = 0;
    while (e.time < this.maxTime && !this.victoryDone()) {
      this.atHome();
      if (this.strategy === 'exploration-first' || this.purchases !== this.visitedAt || e.time - (this.lastVisit ?? 0) > 1800) { this.visitedAt = this.purchases; this.lastVisit = e.time; if (this.readySites()) this.visitSites(); }
      const went = this.trip();
      if (!went) { this.advance(this.A.idleStep); idle += this.A.idleStep; }
    }
    this.closeWait();
    this.sample();
    return this.report(Date.now() - wall, idle);
  }
  report(wallMs, idle) {
    const e = this.e, T = e.tech, first = {};
    for (const x of this.timeline) if (!(x.id in first)) first[x.id] = x.t;
    const never = [...T.nodes.values()].filter(n => !T.has(n.id)).map(n => ({ id: n.id, name: n.name, status: T.status(n.id), why: T.status(n.id) === 'available' ? (this.unobtainable?.has(n.id) ? 'needs a resource the bot could not produce' : 'not reached in time') : T.missing(n.id).join(', ') || T.status(n.id) }));
    const P = e.processing, fac = {};
    for (const f of P.facilities.values()) if (f.def.kind === 'processor') fac[f.def.id] = { batches: f.stats.batches, busy: Math.round(f.stats.busy), idle: Math.round(f.stats.idle), starved: Math.round(f.stats.starved) };
    const bottlenecks = [];
    for (const w of this.waits.sort((a, b) => b.waited - a.waited).slice(0, 12)) bottlenecks.push({ ...w, text: `${fmtTime(w.waited)} saving for ${T.name(w.id)}${w.short.length ? ' (short of ' + w.short.map(r => (r === e.wallet.currency ? r : e.catalog.name(r))).join(', ') + ')' : ''}` });
    for (const [id, f] of Object.entries(fac)) if (f.starved > 60) bottlenecks.push({ text: `${P.facilityName?.(id) || id} was short of power for ${fmtTime(f.starved)}` });
    if (idle > 60) bottlenecks.push({ text: `${fmtTime(idle)} with nothing the player could collect` });
    if (this.blocked > 10) bottlenecks.push({ text: `${this.blocked} targets were too tough for the equipment at the time` });
    const victories = this.milestones.filter(m => m.kind === 'victory');
    return {
      game: e.id, title: e.def.title, strategy: this.strategy, description: STRATEGIES[this.strategy], seed: this.seed,
      simulated: Math.round(e.time), wallMs, completed: this.victoryDone(), completionTime: this.victoryDone() ? Math.max(...victories.map(v => v.t)) : null,
      assumptions: { ...this.A, notes: [
        'The bot plays the real engine: same extraction, inventories, processing, research, discoveries and machines as the browser.',
        `Travel at ${Math.round(this.A.travelEfficiency * 100)}% of top speed in straight lines; ${this.A.aimOverhead}s to line up each target; ${this.A.dockOverhead}s at home per visit.`,
        `Tool cooldowns used at ${Math.round(this.A.actionEfficiency * 100)}% efficiency; heads home when a gauge has less than ${this.A.oxygenMargin}x the return time left.`,
        'Sells everything except resources needed by the next few upgrades and inputs of profitable multi-input recipes; buys a missing material at the market (3x price) when money is not the problem.',
        'Uses discovery interactions when they are ready and in range; flies to ready sites after each new purchase and digs out found sites every fourth trip (exploration-first: every other trip); saves for research a found site waits on once it costs under half an hour of income (except cheapest).',
        'Collectibles are found only by chance while digging, never by deliberate searching.',
      ] },
      timeline: this.timeline.map(x => ({ ...x, t: Math.round(x.t) })), firstBought: first,
      milestones: this.milestones.map(m => ({ ...m, t: Math.round(m.t) })),
      samples: this.samples, revenue: { ...e.wallet.ledger.earned }, expenditure: { ...e.wallet.ledger.spent },
      totals: { earned: e.wallet.totalEarned, spent: e.wallet.totalSpent, balance: e.wallet.balance, extracted: e.counters.extracted || 0, agents: e.automation.count(), worldMetric: this.metric() },
      facilities: fac, bottlenecks, neverBought: never, notes: this.notes.slice(0, 20),
      systems: Object.fromEntries(Object.entries(e.systems).filter(([, x]) => x.simulator?.report).map(([id, x]) => [id, x.simulator.report(this)])),
    };
  }
}

// plain-text rendering of a report
export function formatReport(r) {
  const L = [], money = n => fmt(n);
  L.push(`${r.title} · strategy: ${r.strategy} (${r.description})`);
  L.push(`seed ${r.seed} · simulated ${fmtTime(r.simulated)} in ${(r.wallMs / 1000).toFixed(1)} s · ${r.completed ? 'all victory goals done at ' + fmtTime(r.completionTime) : 'victory not reached'}`);
  L.push('', 'Milestones');
  for (const m of r.milestones.filter(m => m.kind !== 'discovery' || m.state !== 'exposed')) L.push(`  ${fmtTime(m.t).padStart(9)}  ${m.kind}: ${m.title || m.id}${m.state ? ' (' + m.state + ')' : ''}`);
  L.push('', 'Technology (first purchase)');
  for (const x of r.timeline.filter(x => x.level === 1)) L.push(`  ${fmtTime(x.t).padStart(9)}  ${x.name}`);
  const rep = r.timeline.filter(x => x.level > 1); if (rep.length) L.push(`  + ${rep.length} repeat levels of repeatable upgrades`);
  L.push('', 'Rates (per minute)', '      time      income   extracted  agents  world');
  const step = Math.max(1, Math.floor(r.samples.length / 16));
  for (let i = 0; i < r.samples.length; i += step) { const s = r.samples[i]; L.push(`  ${fmtTime(s.t).padStart(8)}  ${money(s.incomePerMin).padStart(10)}  ${money(s.extractedPerMin).padStart(10)}  ${String(s.agents).padStart(6)}  ${s.metric != null ? (s.metric * 100).toFixed(2) + '%' : ''}`); }
  L.push('', 'Revenue by source'); for (const [k, v] of Object.entries(r.revenue).sort((a, b) => b[1] - a[1])) L.push(`  ${k.padEnd(14)} ${money(v)}`);
  L.push('', 'Spending by category'); for (const [k, v] of Object.entries(r.expenditure).sort((a, b) => b[1] - a[1])) L.push(`  ${k.padEnd(14)} ${money(v)}`);
  L.push('', 'Processing (time busy / idle / short of power)'); for (const [k, f] of Object.entries(r.facilities)) L.push(`  ${k.padEnd(16)} ${fmtTime(f.busy)} / ${fmtTime(f.idle)} / ${fmtTime(f.starved)} · ${fmt(f.batches)} batches`);
  L.push('', 'Bottlenecks'); for (const b of r.bottlenecks) L.push('  ' + b.text); if (!r.bottlenecks.length) L.push('  none longer than 2 minutes');
  L.push('', `Never bought (${r.neverBought.length})`); for (const n of r.neverBought.slice(0, 30)) L.push(`  ${n.name}: ${n.why}`);
  if (r.notes.length) { L.push('', 'Notes'); for (const n of r.notes) L.push(`  ${fmtTime(n.t).padStart(9)}  ${n.text}`); }
  L.push('', 'Assumptions'); for (const n of r.assumptions.notes) L.push('  - ' + n);
  return L.join('\n');
}
