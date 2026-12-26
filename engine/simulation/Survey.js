// Extension system "chart" (a seabed survey): the chart, the instruments that fill it, the things they turn up
// and the money in it. Deterministic and headless.
//
// game.json systems.chart: { "cell": metres, "sheet": new cells per chart sheet,
//   "sheetResource": id,
//   "kinds": { id: { name, weight, level, depth: [min, max], asset?, table: {resource: weight},
//                    count: [min, max], buried?: [min, max] } },
//   "anomalies": { "region": metres, "chance": 0..1 },
//   "sites": [ { id, kind?, name, position: [x, z], level, asset? } ],     fixed contacts
//   "contracts": [ { id, title, area: { x, z, r }, level, fraction, reward } ] }
// Stats: sounder (m the boat maps around itself), surveyLevel (quality of what it maps),
// detector (m the diver's metal detector reaches; 0 is none).

import { hash2 } from '../core/Random.js';
import { SurveyGrid } from '../world/SurveyGrid.js';

const between = ([a, b], t) => a + (b - a) * t;

export class Survey {
  constructor(engine, config = {}) {
    this.e = engine; this.cfg = { cell: 16, sheet: 120, kinds: {}, sites: [], contracts: [], ...config };
    this.grid = new SurveyGrid(this.cfg.cell);
    this.contacts = new Map();          // id -> { id, kind, x, z, depth, visited }
    this.done = new Set();              // contracts paid
    this.pending = 0;                   // newly charted cells not yet made into a sheet
    this.course = null;                 // [x, z] the player marked on the chart
    this.timer = 0; this.regions = new Map();
  }
  newGame() { this.sweep(); }

  // ---- what lies out there (decided by the seed, whether or not anyone has looked) ----
  anomaly(i, j) {
    const key = i + ',' + j;
    if (this.regions.has(key)) return this.regions.get(key);
    const A = this.cfg.anomalies, seed = this.e.seed + 4001;
    let out = null;
    if (A && hash2(i, j, seed) < A.chance) {
      const x = (i + 0.15 + 0.7 * hash2(i, j, seed + 1)) * A.region, z = (j + 0.15 + 0.7 * hash2(i, j, seed + 2)) * A.region;
      const depth = -this.e.world.surfaceHeight(x, z);
      const fits = Object.entries(this.cfg.kinds).filter(([, k]) => k.weight > 0 && depth >= k.depth[0] && depth <= k.depth[1]);
      let pick = hash2(i, j, seed + 3) * fits.reduce((t, [, k]) => t + k.weight, 0);
      for (const [kind, k] of fits) if ((pick -= k.weight) <= 0) { out = { id: `a:${key}`, kind, x, z, depth }; break; }
    }
    this.regions.set(key, out);
    return out;
  }
  // the finds lying around a contact, registered with the salvage system
  stock(c) {
    const salvage = this.e.systems.salvage, k = this.cfg.kinds[c.kind];
    if (!salvage?.addFind || !k?.table) return;
    const seed = this.e.seed + 5003, hx = Math.round(c.x), hz = Math.round(c.z);
    const n = Math.round(between(k.count || [3, 6], hash2(hx, hz, seed)));
    const total = Object.values(k.table).reduce((t, v) => t + v, 0);
    for (let m = 0; m < n; m++) {
      let pick = hash2(hx + m, hz, seed + 1) * total, resource;
      for (const [r, w] of Object.entries(k.table)) { resource = r; if ((pick -= w) <= 0) break; }
      const a = hash2(hx + m, hz, seed + 2) * Math.PI * 2, r = 1.5 + 6 * Math.sqrt(hash2(hx + m, hz, seed + 3));
      salvage.addFind({ id: `${c.id}/${m}`, resource, position: [c.x + Math.cos(a) * r, c.z + Math.sin(a) * r], buried: between(k.buried || [0, 0.35], hash2(hx + m, hz, seed + 4)) });
    }
  }

  // ---- instruments ----
  detect(x, z, r, level) {
    const found = c => {
      if (this.contacts.has(c.id)) return;
      const k = this.cfg.kinds[c.kind] || {};
      if (level < (c.level ?? k.level ?? 1) || Math.hypot(c.x - x, c.z - z) > r) return;
      const contact = { id: c.id, kind: c.kind, x: c.x, z: c.z, depth: c.depth ?? -this.e.world.surfaceHeight(c.x, c.z), visited: false };
      this.contacts.set(c.id, contact); this.stock(contact);
      this.e.count('contacts', 1); this.e.count(`contact:${c.id}`, 1);
      this.e.events.emit('survey:contact', { contact, kind: k });
    };
    for (const s of this.cfg.sites) found({ ...s, x: s.position[0], z: s.position[1], kind: s.kind || s.id });
    const A = this.cfg.anomalies; if (!A) return;
    for (let j = Math.floor((z - r) / A.region); j <= Math.floor((z + r) / A.region); j++) for (let i = Math.floor((x - r) / A.region); i <= Math.floor((x + r) / A.region); i++) {
      const c = this.anomaly(i, j); if (c) found(c);
    }
  }
  map(x, z, r, level) {
    if (!(r > 0)) return;
    const fresh = this.grid.reveal(x, z, r, level, (a, b) => this.e.world.surfaceHeight(a, b));
    this.detect(x, z, r, level);
    if (!fresh) return;
    this.e.count('charted', fresh);
    this.pending += fresh;
    while (this.cfg.sheetResource && this.pending >= this.cfg.sheet) {
      this.pending -= this.cfg.sheet;
      this.e.inventories.storage.add(this.cfg.sheetResource, 1, { force: true });
      this.e.count('sheets', 1);
      this.e.events.emit('survey:sheet', {});
    }
  }
  // one look around with whatever the player is using now
  sweep() {
    const x = this.e.systems.expedition; if (!x) return;
    const s = this.e.stats;
    if (x.under) {
      const [px, , pz] = this.e.player.position;
      this.map(px, pz, x.mode === 'sub' ? 40 : 14, 3);   // seen with your own eyes is the best there is
      for (const c of this.contacts.values()) if (!c.visited && Math.hypot(c.x - px, c.z - pz) < 12 && this.e.player.position[1] - this.e.world.surfaceHeight(c.x, c.z) < 14) {
        c.visited = true; this.e.count('visited', 1); this.e.count(`visited:${c.id}`, 1);
        this.e.events.emit('survey:visited', { contact: c, kind: this.cfg.kinds[c.kind] || {} });
      }
    } else this.map(x.boat.x, x.boat.z, s.get('sounder') || 0, s.get('surveyLevel') || 1);
  }
  contracts() {
    return this.cfg.contracts.map(c => ({ ...c, done: this.done.has(c.id), coverage: this.done.has(c.id) ? c.fraction : this.grid.coverage(c.area.x, c.area.z, c.area.r, c.level) }));
  }
  update(dt) {
    this.timer -= dt; if (this.timer > 0) return; this.timer = 0.5;
    this.sweep();
    for (const c of this.cfg.contracts) {
      if (this.done.has(c.id) || this.grid.coverage(c.area.x, c.area.z, c.area.r, c.level) < c.fraction) continue;
      this.done.add(c.id); this.e.wallet.earn(c.reward, 'contract:' + c.id);
      this.e.count('contracts', 1); this.e.count(`contract:${c.id}`, 1);
      this.e.events.emit('survey:contract', { contract: c });
    }
  }
  // the metal detector: the nearest buried find within reach of the diver, with its distance
  ping() {
    const r = this.e.stats.get('detector') || 0, salvage = this.e.systems.salvage;
    if (!(r > 0) || !salvage) return null;
    const p = this.e.player.position;
    let best = null;
    for (const it of salvage.near(r)) {
      if (salvage.uncovered(it)) continue;
      const d = Math.hypot(it.x - p[0], it.y - p[1], it.z - p[2]);
      if (!best || d < best.distance) best = { item: it, distance: d, strength: 1 - d / r };
    }
    return best;
  }
  setCourse(x, z) { this.course = x == null ? null : [Math.round(x), Math.round(z)]; }

  serialize() {
    return { grid: this.grid.serialize(), contacts: [...this.contacts.values()].map(c => ({ ...c })), contracts: [...this.done], pending: this.pending, course: this.course };
  }
  restore(s) {
    if (!s) { this.sweep(); return; }     // a save from before there was a chart
    if (!Array.isArray(s.contacts) || !Array.isArray(s.contracts)) throw new Error('Saved survey is damaged');
    this.grid.restore(s.grid);
    this.contacts = new Map(s.contacts.map(c => [c.id, { ...c }]));
    for (const c of this.contacts.values()) this.stock(c);
    this.done = new Set(s.contracts); this.pending = s.pending || 0; this.course = s.course || null;
  }
}
