// The headless simulation core. It composes the systems, owns time, counters and flags,
// and exposes the actions that controllers, UI, automated agents and the economy simulator use.
// Nothing in here touches the DOM, WebGL or audio, so it runs unchanged in Node.

import { EventBus } from './EventBus.js';
import { Random } from './Random.js';
import { applyEffects } from './Effects.js';
import { ResourceCatalog, Inventory } from '../simulation/Inventory.js';
import { StatBlock } from '../simulation/Stats.js';
import { Wallet } from '../simulation/Economy.js';
import { Processing } from '../simulation/Recipes.js';
import { TechTree, Equipment } from '../simulation/Technology.js';
import { Discoveries, Collectibles } from '../simulation/Discovery.js';
import { Narrative, Objectives } from '../simulation/Narrative.js';
import { Automation } from '../simulation/Automation.js';
import { validateBundle } from '../tools/GameValidator.js';

export const SAVE_FORMAT = 'gx-save';
export const SAVE_FORMAT_VERSION = 2;

// Stats the engine itself reads. Games override any of them in player.stats.
export const DEFAULT_STATS = {
  capacity: 10, extractionAmount: 1, extractionInterval: 0.5, extractionSpeed: 1, extractionRadius: 1,
  reach: 3, movementSpeed: 5, acceleration: 10, scanRange: 20, interactionRange: 6, collectibleSlots: 0,
  excavationPower: 1, agentSpeed: 1, agentCapacity: 1, agentYield: 1, agentRate: 1, sellPrice: 1,
  processingSpeed: 1, energyCapacity: 0, energyGeneration: 0, operatingRange: Infinity,
};

export class DefinitionError extends Error {
  constructor(errors) { super('Invalid game definition:\n  - ' + errors.join('\n  - ')); this.errors = errors; }
}

const dist = (a, b) => Math.hypot(a[0] - b[0], (a[1] ?? 0) - (b[1] ?? 0), a[2] - b[2]);

export class Engine {
  constructor(bundle, { registries, seed, state = null, validate = true } = {}) {
    if (!registries) throw new Error('Engine needs registries (createRegistries() + game extensions)');
    if (validate) { const r = validateBundle(bundle, registries); if (r.errors.length) throw new DefinitionError(r.errors); this.warnings = r.warnings; }
    const g = bundle.game;
    this.bundle = bundle; this.def = g; this.registries = registries;
    this.id = g.id; this.seed = seed ?? g.seed ?? 1;
    this.events = new EventBus(); this.rng = new Random(this.seed);
    this.time = 0; this.counters = {}; this.flags = {}; this.effects = [];
    this.catalog = new ResourceCatalog(bundle.resources || []);
    this.stats = new StatBlock({ ...DEFAULT_STATS, ...g.player.stats }, g.stats || {});
    this.wallet = new Wallet(g.economy, this.events);
    this.inventories = {
      carried: new Inventory({ id: 'carried', catalog: this.catalog, stats: this.stats, rules: g.player.inventory?.rules || [{ type: 'quantity', stat: 'capacity' }] }),
      storage: new Inventory({ id: 'storage', catalog: this.catalog }),
    };
    this.processing = new Processing(this, bundle.recipes);
    this.tech = new TechTree(this, bundle.technology);
    this.equipment = new Equipment(this, bundle.technology?.equipment);
    this.narrative = new Narrative(this, bundle.narrative);
    this.objectives = new Objectives(this, bundle.objectives || []);
    this.discoveries = new Discoveries(this, bundle.discoveries);
    this.collectibles = new Collectibles(this, bundle.discoveries?.collectibles);
    this.automation = new Automation(this, bundle.automation);
    this.player = { position: [...(g.player.spawn || [0, 0, 0])], velocity: [0, 0, 0], yaw: g.player.yaw || 0, pitch: g.player.pitch || 0 };
    this.gauges = {}; this.gaugeDefs = g.player.gauges || [];
    const World = registries.worlds.get(g.world.adapter);
    this.world = new World();
    this.world.initialize(g.world, this.seed, {
      engine: this, catalog: this.catalog, registries, events: this.events, rng: this.rng.fork('world'),
      discoveries: [...this.discoveries.defs.values()], facilities: bundle.recipes?.facilities || [],
    });
    this.discoveries.place(this.world);
    // hooks systems may fill: targetWeight(x, z, agentType) -> preference for machines and the simulator
    // primary(target): a system may answer the player's main action itself (return null to dig)
    this.hooks = { targetWeight: null, primary: null };
    // extension simulation systems named in game.json "systems": { id: config }
    this.systems = {};
    for (const [id, cfg] of Object.entries(g.systems || {})) { const S = registries.systems.get(id); this.systems[id] = new S(this, cfg || {}); }
    this.stats.listeners.add(s => { if (s === 'agentCapacity' || s === '*') this.automation.refreshCapacity(); });
    if (state) this.restore(state); else this.newGame();
  }

  newGame() {
    const g = this.def;
    this.wallet.balance = g.economy?.startingBalance ?? 0;
    for (const id of g.player.startingTech || []) this.tech.buy(id, { free: true });
    for (const [rid, q] of Object.entries(g.player.startingResources || {})) this.inventories.storage.add(rid, q, { force: true });
    for (const [type, n] of Object.entries(g.player.startingAgents || {})) this.automation.add(type, n);
    for (const gd of this.gaugeDefs) this.gauges[gd.id] = this.gaugeMax(gd);
    this.discoveries.initStates();
    this.collectibles.fill();
    for (const sys of Object.values(this.systems)) sys.newGame?.();
    this.events.emit('game:new');
  }

  // Everything the station holds: central storage plus raw material waiting in processors.
  // Costs (research, discovery interactions) are paid from here, storage first.
  stock() {
    const invs = [this.inventories.storage, ...[...this.processing.facilities.values()].filter(f => f.def.kind === 'processor').map(f => f.input)];
    const S = {
      amount: r => invs.reduce((t, i) => t + i.amount(r), 0),
      has: res => Object.entries(res || {}).every(([r, q]) => S.amount(r) >= q - 1e-9),
      take: res => {
        if (!S.has(res)) return false;
        for (const [r, q] of Object.entries(res)) { let left = q; for (const i of invs) { if (left <= 1e-12) break; left -= i.remove(r, Math.min(left, i.amount(r))); } }
        return true;
      },
    };
    return S;
  }
  count(key, n = 1) { this.counters[key] = (this.counters[key] || 0) + n; }

  // Fixed-step simulation. Presentation calls this at a steady rate independent of frame rate.
  update(dt) {
    this.time += dt;
    this.world.update(dt);
    for (const sys of Object.values(this.systems)) sys.update?.(dt);
    this.processing.update(dt);
    this.automation.update(dt);
    this.updateGauges(dt);
    this.collectibles.update(dt);
    this.discoveries.update(dt);
    this.narrative.update(dt);
    this.objectives.update(dt);
  }

  updateGauges(dt) {
    for (const gd of this.gaugeDefs) {
      const max = this.gaugeMax(gd);
      let v = this.gauges[gd.id] ?? max;
      const ref = gd.refill && this.processing.facilities.get(gd.refill.facility);
      const inZone = ref && dist(this.player.position, ref.def.position) <= (gd.refill.radius ?? ref.def.radius);
      if (!Number.isFinite(max)) v = max;
      else if (inZone) v = Math.min(max, v + (gd.refill.rate ?? max) * dt);
      else v -= (gd.drain ?? 0) * dt;
      if (v <= 0 && gd.onEmpty) { v = 0; applyEffects(gd.onEmpty, this, 'gauge:' + gd.id); v = max; }
      this.gauges[gd.id] = Math.min(v, max);
    }
  }

  // A gauge whose maximum reaches `unlimitedAt` (default 1e9, since JSON has no Infinity) never drains.
  gaugeMax(gd) { const m = this.stats.get(gd.max); return m >= (gd.unlimitedAt ?? 1e9) ? Infinity : m; }
  // Capability checks for extraction requirements like { cuttingPower: 1 }.
  playerCapabilities() { return k => this.stats.get(k); }

  // Shared extraction path for the player and for machines. The world never removes more than
  // `limit` allows, so everything removed lands in `inv` (conservation).
  extractInto(inv, { point, entityId = null, amount, radius, capabilities, actor = 'player', resources = null }) {
    // with limits on particular resources, ask the world only for ones it can yield that still fit
    if (inv.rules?.some(r => inv.scoped(r))) resources = (resources || Object.keys(this.world.getRemainingResources())).filter(id => inv.room(id) > 0);
    const limit = inv.freeCapacity(resources);
    if (!(Math.min(limit.quantity, limit.mass, limit.volume) > 1e-12)) return { removed: {}, total: 0, reason: 'full' };
    const caps = typeof capabilities === 'function' ? capabilities : (k => capabilities?.[k] ?? 0);
    const res = this.world.extract({ point, entityId, amount, radius, limit, capabilities: caps, actor, resources });
    let total = 0;
    for (const [rid, q] of Object.entries(res.removed)) {
      const got = inv.add(rid, q, { force: true }); total += got;
      this.count(`extracted:${rid}`, got); this.count('extracted', got);
    }
    res.total = total;
    if (total > 0) {
      this.discoveries.onExtraction(point, radius);
      if (actor === 'player') this.collectibles.onExtraction(point, radius, this.stats.get('excavationPower'), actor);
      this.events.emit('world:extracted', { actor, point, radius, removed: res.removed, total, affected: res.affected });
    }
    for (const id of res.revealed || []) this.events.emit('world:revealed', id);
    return res;
  }
  actionInterval() { return this.stats.get('extractionInterval') / this.stats.get('extractionSpeed'); }
  playerExtract(target) {
    const own = this.hooks.primary?.(target); if (own) return own;
    if (this.inventories.carried.isFull()) return { removed: {}, total: 0, reason: 'full' };
    const s = this.stats;
    return this.extractInto(this.inventories.carried, { point: target.point, entityId: target.entityId ?? null, amount: s.get('extractionAmount'), radius: s.get('extractionRadius'), capabilities: this.playerCapabilities(), actor: 'player' });
  }

  // Player arrives at a facility. Processors take cargo, markets auto-sell their list.
  visitFacility(fid) {
    const f = this.processing.facility(fid), out = { moved: {}, sold: 0 };
    if (!f.unlocked) return out;
    if (f.def.kind === 'processor') {
      out.moved = this.processing.deposit(fid, this.inventories.carried);
      if (Object.keys(out.moved).length) this.count('trips', 1);
    } else if (f.def.kind === 'market' && f.def.autoSell) out.sold = this.processing.sellList(fid, f.def.autoSell);
    return out;
  }
  facilitiesNear(pos) {
    const out = [];
    for (const f of this.processing.facilities.values()) if (f.unlocked && f.def.position && dist(pos, f.def.position) <= f.def.radius) out.push(f);
    return out;
  }
  recall(opts = {}) {
    const p = this.player.position, carried = this.inventories.carried, drop = opts.dropFraction ?? 0.5, dropped = {};
    for (const [rid, q] of carried.entries()) { const n = carried.remove(rid, q * drop); if (n > 0) { dropped[rid] = n; this.count('lost:' + rid, n); } }
    if (Object.keys(dropped).length) this.world.deposit([...p], dropped);
    const s = this.def.player.spawn || [0, 0, 0];
    this.player.position = [...s]; this.player.velocity = [0, 0, 0];
    this.count('recalls', 1);
    this.events.emit('player:recalled', { dropped, message: opts.message });
  }

  serialize() {
    return {
      time: this.time, seed: this.seed, counters: this.counters, flags: this.flags, gauges: this.gauges, effects: this.effects,
      player: { position: this.player.position.map(v => Math.round(v * 1000) / 1000), velocity: this.player.velocity, yaw: this.player.yaw, pitch: this.player.pitch },
      wallet: this.wallet.serialize(),
      inventories: { carried: this.inventories.carried.serialize(), storage: this.inventories.storage.serialize() },
      tech: this.tech.serialize(), processing: this.processing.serialize(), discoveries: this.discoveries.serialize(),
      narrative: this.narrative.serialize(), objectives: this.objectives.serialize(), collectibles: this.collectibles.serialize(),
      automation: this.automation.serialize(), world: this.world.serialize(),
      // runtime random streams, so a reloaded game continues exactly as it would have
      rng: { engine: this.rng.state, automation: this.automation.rng.state, collectibles: this.collectibles.rng?.state ?? null },
      ...(Object.keys(this.systems).length ? { systems: Object.fromEntries(Object.entries(this.systems).map(([id, sys]) => [id, sys.serialize ? sys.serialize() : null])) } : {}),
    };
  }
  // the definition's effect list behind a source recorded by applyEffects
  effectsOf(source) {
    const [kind, rest] = [source.slice(0, source.indexOf(':')), source.slice(source.indexOf(':') + 1)];
    if (kind === 'tech') return this.tech.nodes.get(rest.slice(0, rest.lastIndexOf('#')))?.effects;
    if (kind === 'discovery') { const i = rest.lastIndexOf(':'); return this.discoveries.defs.get(rest.slice(0, i))?.rewards?.[rest.slice(i + 1)]; }
    if (kind === 'entry') return this.narrative.entries.get(rest)?.rewards;
    if (kind === 'set') return this.narrative.sets.get(rest)?.rewards;
    if (kind === 'mystery') return this.narrative.mysteries.get(rest)?.rewards;
    if (kind === 'objective') return this.objectives.byId.get(rest)?.rewards;
    if (kind === 'collectible') return this.collectibles.types.get(rest)?.rewards;
    if (kind === 'gauge') return this.gaugeDefs.find(g => g.id === rest)?.onEmpty;
  }
  restore(s) {
    this.time = s.time || 0; this.counters = { ...(s.counters || {}) }; this.effects = [...(s.effects || [])];
    this.wallet.restore(s.wallet || {});
    this.inventories.storage.restore(s.inventories?.storage);
    this.world.restore(s.world);
    this.tech.restore(s.tech);
    this.discoveries.restore(s.discoveries);
    this.narrative.restore(s.narrative);
    this.objectives.restore(s.objectives);
    this.collectibles.restore(s.collectibles);
    // stat modifiers, equipment and unlocks, in the order they first happened
    for (const source of this.effects) applyEffects(this.effectsOf(source), this, source, { persistentOnly: true });
    // saved facility state and flags come last: they hold what was changed since
    this.processing.restore(s.processing);
    this.flags = { ...(s.flags || {}) };
    this.inventories.carried.restore(s.inventories?.carried);
    this.automation.restore(s.automation);
    for (const [id, sys] of Object.entries(this.systems)) sys.restore?.(s.systems?.[id] ?? null);
    if (s.rng) { this.rng.state = s.rng.engine; this.automation.rng.state = s.rng.automation; if (this.collectibles.rng && s.rng.collectibles != null) this.collectibles.rng.state = s.rng.collectibles; }
    Object.assign(this.player, s.player || {});
    for (const gd of this.gaugeDefs) this.gauges[gd.id] = s.gauges?.[gd.id] ?? this.gaugeMax(gd);
    this.events.emit('game:restored');
  }
  makeSave() {
    return { format: SAVE_FORMAT, formatVersion: SAVE_FORMAT_VERSION, gameId: this.id, contentVersion: this.def.version, seed: this.seed, savedAt: new Date().toISOString(), state: this.serialize() };
  }

  // Development helpers (never reachable from normal gameplay UI).
  dev() {
    const e = this;
    return {
      grant: n => e.wallet.earn(n, 'dev'),
      give: (rid, q, to = 'storage') => e.inventories[to].add(rid, q, { force: true }),
      unlockAll: () => { let k = 0; for (let pass = 0; pass < 50; pass++) { let any = false; for (const n of e.tech.nodes.values()) { e.tech.unlock(n.id); if (e.tech.status(n.id) === 'available' && !n.repeatable && e.tech.buy(n.id, { free: true })) { any = true; k++; } } if (!any) break; } return k; },
      buy: id => e.tech.buy(id, { free: true }),
      reveal: (id, state = 'understood') => e.discoveries.advance(id, state, 'dev'),
      revealAll: () => { for (const id of e.discoveries.defs.keys()) e.discoveries.advance(id, 'understood', 'dev'); },
      advance: (seconds, step = 0.1) => { for (let t = 0; t < seconds; t += step) e.update(step); },
      teleport: (x, y, z) => { e.player.position = [x, y, z]; },
      inspect: () => ({ time: e.time, balance: e.wallet.balance, stats: e.stats.snapshot(), carried: e.inventories.carried.serialize(), storage: e.inventories.storage.serialize(), counters: e.counters, agents: e.automation.count(), remaining: e.world.getRemainingResources() }),
    };
  }
}
