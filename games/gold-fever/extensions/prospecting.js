// Gold Fever: prospecting, the gold ledger and the game's interface extensions.
//
//   systems.survey   what the player KNOWS about the ground: a grid of grade estimates built
//                    only from samples (Q, crews, drones, the metal detector), never from the
//                    world's real distribution. Persisted in saves. Feeds engine.hooks.targetWeight
//                    so machines on "richest ground" and the simulator's bot dig where you know
//                    the gold is.
//   systems.ledger   gold accounting (recovered, fed, efficiency), nugget records, distance walked.
//   behaviours       "survey": prospectors and drones that walk/fly to unsurveyed ground and sample it.
//   ui plugin        Q sample, R pan in the creek, G dump the load; heatmap and rivers on the map;
//                    survey, machines, inventory and statistics panels; the panning animation;
//                    sounds for gold in the pan, nuggets, birds, the river and the falls.

import { esc } from '../../../engine/core/esc.js';
import { mulberry32, hashString } from '../../../engine/core/Random.js';
import { evaluate } from '../../../engine/core/Conditions.js';
import { fmt, fmtUnit, fmtTime } from '../../../engine/core/Quantity.js';
// (no imports from engine/ui: this module also loads in Node for tests and the simulator)
import { nearWater, nearestOnPath } from './geology.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const PRIOR_MU = Math.log(0.06), PRIOR_P = 1;
// grade classes (g of gold per kg) shared by the heatmap, sample cards and the survey panel
export const CLASSES = [
  { id: 'none', max: 0.03, label: 'little or no gold', color: [70, 120, 200] },
  { id: 'low', max: 0.12, label: 'low grade', color: [70, 170, 90] },
  { id: 'moderate', max: 0.5, label: 'moderate grade', color: [235, 205, 60] },
  { id: 'rich', max: 2.0, label: 'rich', color: [240, 140, 40] },
  { id: 'exceptional', max: Infinity, label: 'exceptionally rich', color: [215, 50, 40] },
];
export const gradeClass = g => CLASSES.find(c => g < c.max);
const fmtGrade = g => (g < 0.01 ? '< 0.01' : g < 1 ? g.toFixed(2) : g < 10 ? g.toFixed(1) : fmt(g)) + ' g/kg';

// ---------------------------------------------------------------- the survey
export class Survey {
  constructor(e, cfg = {}) {
    this.e = e; this.cfg = cfg; const w = e.world;
    if (!w.strata) throw new Error('The survey system needs a layered heightfield world');
    this.cs = cfg.cell || 2; this.G = Math.ceil(w.N / this.cs); const n = this.G * this.G;
    this.size = this.cs * w.CELL;
    this.mu = new Float32Array(n);      // mean of ln(grade) of the best layer within reach
    this.prec = new Float32Array(n);    // precision of that estimate (1 / variance)
    this.depth = new Float32Array(n);   // how deep the best sample here looked (m)
    this.cover = new Float32Array(n);   // overburden above the pay layer (m)
    this.thick = new Float32Array(n);   // pay layer thickness (m)
    this.mat = new Uint8Array(n);       // pay layer material (strata index + 1)
    this.mins = new Uint8Array(n);      // mineral flags
    this.count = new Uint16Array(n);
    this.dug = new Float32Array(n);     // kg dug out of the cell since it was last sampled
    this.log = []; this.cool = 0; this.detT = 0; this.version = 0; this.lastDet = null;
    this.gold = new Float64Array(w.strata.materials.length);
    w.strata.materials.forEach((r, i) => { this.gold[i] = e.catalog.get(r)?.contains?.gold || 0; });
    this.regions = (cfg.regions || []).map(r => {
      const [x, z] = w.placementXZ({ site: r.site }), cells = [];
      for (let j = 0; j < this.G; j++) for (let i = 0; i < this.G; i++) { const [cx, cz] = this.center(j * this.G + i); if (Math.hypot(cx - x, cz - z) <= r.radius && Math.abs(cx) < w.HALF - 4 && Math.abs(cz) < w.HALF - 4) cells.push(j * this.G + i); }
      return { ...r, cells };
    });
    e.hooks.targetWeight = (x, z, t) => this.weight(x, z, t);
    e.events.on('world:extracted', ({ point, radius, removed }) => this.onDug(point, radius, removed));
    this.simulator = { beforeTrip: sim => this.botSample(sim), onFull: sim => this.botDump(sim), report: () => this.report(), rateFactor: () => this.knowledgeFactor() };
  }
  cellAt(x, z) { const w = this.e.world, i = clamp(Math.floor((x + w.HALF) / this.size), 0, this.G - 1), j = clamp(Math.floor((z + w.HALF) / this.size), 0, this.G - 1); return j * this.G + i; }
  center(c) { const w = this.e.world; return [-w.HALF + ((c % this.G) + 0.5) * this.size, -w.HALF + (((c / this.G) | 0) + 0.5) * this.size]; }
  // estimates start from a weak prior (most ground is poor) and every reading narrows them
  known(c) { return this.prec[c] >= PRIOR_P + 0.5; }
  grade(c) { return Math.exp(this.mu[c]); }                                              // median estimate
  confidence(c) { return 1 - Math.exp(-Math.max(0, this.prec[c] - PRIOR_P) / 4); }
  newGame() { for (const A of [this.mu, this.prec, this.depth, this.cover, this.thick, this.mat, this.mins, this.count, this.dug]) A.fill(0); this.log = []; this.version++; }

  // the truth at a cell, as far down as an instrument reaches (only used to make a noisy reading)
  probe(c, depth) {
    const w = this.e.world, st = w.strata, [x, z] = this.center(c), col = st.column(w.vertexAt(x, z)), out = { best: null, mins: 0, column: col };
    for (const l of col) {
      if (l.top >= depth) break;
      const m = st.index.get(l.resource), g = this.gold[m], th = Math.min(l.thickness, depth - l.top);
      if (l.resource === 'black-sand') out.mins |= 1; if (l.resource === 'quartz-ore') out.mins |= 2; if (l.resource === 'clay') out.mins |= 4; if (l.resource === 'high-grade-ore') out.mins |= 8;
      if (th < 0.04) continue;
      if (!out.best || g > out.best.grade) out.best = { grade: g, cover: l.top, thick: th, mat: m + 1, resource: l.resource };
    }
    return out;
  }
  noise(c, salt) { const r = mulberry32((hashString(salt) ^ (c * 2654435761) ^ (this.count[c] * 40503) ^ this.e.seed) >>> 0); const u = Math.max(1e-9, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * v); }
  // one reading of one cell; precision scales with `weight` (neighbour cells learn less)
  read(c, { sigma, depth, weight = 1, salt = 'p' }) {
    const t = this.probe(c, depth), g = t.best ? t.best.grade : 0, truth = Math.log(Math.max(g, 0.002));
    // a shallower look than before says nothing about the layer already found
    if (this.count[c] > 0 && depth < this.depth[c] - 0.2) { this.count[c] = Math.min(65535, this.count[c] + 1); this.mins[c] |= t.mins; return t; }
    const obs = truth + this.noise(c, salt) * sigma, p = weight / (sigma * sigma);
    // a deeper look than before starts over (it can see a different layer)
    if (depth > this.depth[c] + 0.2 || this.count[c] === 0) { this.mu[c] = PRIOR_MU; this.prec[c] = PRIOR_P; }
    const P = this.prec[c] + p; this.mu[c] = (this.mu[c] * this.prec[c] + obs * p) / P; this.prec[c] = Math.min(P, 160);
    this.depth[c] = Math.max(this.depth[c], depth); this.count[c] = Math.min(65535, this.count[c] + 1); this.mins[c] = (this.mins[c] & 0x7f) | t.mins; this.dug[c] = 0;
    if (t.best) { this.cover[c] = t.best.cover; this.thick[c] = t.best.thick; this.mat[c] = t.best.mat; } else { this.mat[c] = 0; this.thick[c] = 0; }
    return t;
  }
  // a sample at a point. Instruments: { sigma, radius (cells), depth (m), report (0-4) }
  sample(point, inst, actor = 'player') {
    const e = this.e, c0 = this.cellAt(point[0], point[2]), R = Math.round(inst.radius || 0), fresh0 = !this.known(c0);
    let cells = 0, fresh = 0;
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      if (di * di + dj * dj > R * R + 0.5) continue;
      const i = (c0 % this.G) + di, j = ((c0 / this.G) | 0) + dj; if (i < 0 || j < 0 || i >= this.G || j >= this.G) continue;
      const c = j * this.G + i, was = this.known(c);
      this.read(c, { sigma: inst.sigma, depth: inst.depth, weight: di || dj ? 0.55 : 1, salt: actor });
      cells++; if (!was && this.known(c)) fresh++;
    }
    const truth = this.probe(c0, inst.depth), est = this.grade(c0), cls = gradeClass(est);
    const res = { cell: c0, point: [...point], grade: est, cls, confidence: this.confidence(c0), sigma: inst.sigma, report: inst.report ?? 1, depth: inst.depth, cells, fresh, actor,
      material: truth.column[0]?.resource || 'rock', pay: truth.best?.resource || null, cover: this.cover[c0], thick: this.thick[c0], mins: this.mins[c0], column: truth.column, gpr: inst.gpr || 0 };
    res.lines = this.describe(res);
    e.count('survey:samples', 1); e.count('survey:cells', fresh);
    if (actor !== 'player') e.count('survey:crew', 1);
    if (fresh0 && est >= 0.5 && res.report >= 1) e.count('survey:rich', 1);
    if (actor === 'player') { this.log.unshift({ t: Math.round(e.time), x: Math.round(point[0]), z: Math.round(point[2]), grade: est, conf: res.confidence, mat: res.pay || res.material, report: res.report }); if (this.log.length > 40) this.log.pop(); }
    this.version++; this.updateRegions();
    e.events.emit('survey:sampled', res);
    return res;
  }
  // how much richer the ground a prospector digs is, given these instruments (for the bot's
  // purchase estimates only): from guessing by eye (1x) to radar-guided digging (~6x)
  knowledgeFactor() {
    const s = this.e.stats, sig = s.get('surveyAccuracy'), rep = s.get('surveyReport');
    const crews = this.e.automation.agents.some(a => !this.e.automation.type(a.type).behavior) ? 1 : 0;
    return (1 + 3.2 * Math.max(0, 1.1 - sig) / 1.1 + 0.25 * Math.min(4, rep) + 0.12 * s.get('surveyRadius') + 0.15 * Math.min(4, s.get('surveyDepth')) + 0.3 * s.get('detector')) * (1 + 0.8 * crews * Math.min(1, s.get('agentSurvey')));
  }
  playerInstrument() { const s = this.e.stats; return { sigma: s.get('surveyAccuracy'), radius: s.get('surveyRadius'), depth: s.get('surveyDepth'), report: s.get('surveyReport'), gpr: s.get('gpr') }; }
  describe(r) {
    const C = this.e.catalog, name = id => { const x = C.get(id); return x?.looksLike ? C.name(x.looksLike) : x?.name || id; }, out = [];
    out.push(`Surface: ${name(r.material).toLowerCase()}`);
    const g = r.grade, conf = r.confidence, cw = conf < 0.3 ? 'a guess' : conf < 0.6 ? 'rough' : conf < 0.9 ? 'fair' : 'good';
    if (r.report === 0) out.push(g < 0.03 ? 'No sign of colour.' : g < 0.15 ? 'A few heavy grains: maybe some colour.' : g < 0.6 ? 'Dark heavy streaks in the gravel: promising.' : 'Black sand and heavy stones everywhere: very promising!');
    else out.push(`Gold: about ${fmtGrade(g)} (${r.cls.label}, ${cw})`);
    if (r.report >= 2 && r.pay && this.gold[this.e.world.strata.index.get(r.pay)] > 0) out.push(`Best layer: ${name(r.pay).toLowerCase()} ${r.thick.toFixed(1)} m thick${r.cover > 0.05 ? `, under ${r.cover.toFixed(1)} m of cover` : ', at the surface'}`);
    if (r.report >= 3) { const m = []; if (r.mins & 1) m.push('black sand'); if (r.mins & 2) m.push('quartz'); if (r.mins & 4) m.push('clay'); if (r.mins & 8) m.push('high-grade ore'); if (m.length) out.push('Minerals: ' + m.join(', ')); }
    if (r.report >= 4) out.push('Core: ' + r.column.filter(l => l.top < r.depth).map(l => `${name(l.resource).toLowerCase()} ${l.thickness.toFixed(1)} m`).join(' / '));
    if (r.gpr) { const D = this.e.discoveries; for (const d of D.defs.values()) { if (d.type !== 'structure' || D.stateIndex(d.id) > 1) continue; const s = D.site(d.id); if (s && Math.hypot(s.x - r.point[0], s.z - r.point[2]) < 90) { out.push('Radar: a hard, curved reflector deep below, not rock.'); break; } } }
    return out;
  }
  // digging changes the ground. Once more has been dug out of a cell than the sampled layers held,
  // the old reading no longer describes it: the cell is marked worked and must be sampled again.
  // (It is what the digger saw come out of the ground, not a peek at the truth.)
  onDug(point, radius, removed) {
    const c = this.cellAt(point[0], point[2]); if (!this.count[c]) return;
    let q = 0; for (const v of Object.values(removed || {})) q += v;
    this.dug[c] += q;
    const held = (this.cover[c] + this.thick[c]) * this.e.world.K * this.cs * this.cs * 0.7;
    if (this.prec[c] > PRIOR_P && this.dug[c] >= Math.max(20, held)) { this.prec[c] = 0; this.count[c] = 0; this.depth[c] = 0; this.mins[c] = 0x80; this.dug[c] = 0; this.version++; this.e.count('survey:worked', 1); }
    void radius;
  }
  worked(c) { return !this.count[c] && (this.mins[c] & 0x80); }
  // expected grade the player knows about, for machines (agentType) and the bot (null)
  weight(x, z, t) {
    const c = this.cellAt(x, z);
    if (t?.waterOnly && !nearWater(this.e.world, x, z, 0.5)) return 0;
    if (!this.known(c)) return this.cfg.unknownWeight ?? 0.04;
    let g = this.grade(c);
    // gold the digger cannot take is worth nothing to it, however rich: otherwise crews strip the
    // rock off ore their tools cannot break
    if (t?.resources && this.mat[c]) { const r = this.e.world.strata.materials[this.mat[c] - 1]; if (!t.resources.includes(r)) g = Math.min(g * 0.03, 0.002); }
    if (!t && this.mat[c]) { const req = this.e.catalog.get(this.e.world.strata.materials[this.mat[c] - 1])?.requires; if (req && Object.entries(req).some(([k, v]) => !(this.e.stats.get(k) >= v))) g = Math.min(g * 0.02, 0.002); }
    return g / (1 + this.cover[c] * 0.8) + 0.001;
  }
  surveyedShare(reg) { let k = 0; for (const c of reg.cells) if (this.known(c)) k++; return reg.cells.length ? k / reg.cells.length : 0; }
  updateRegions() { for (const r of this.regions) if (!this.e.flags['surveyed:' + r.id] && this.surveyedShare(r) >= 1 / 3) { this.e.flags['surveyed:' + r.id] = true; this.e.events.emit('notify', { title: 'Region surveyed', text: `A third of ${r.name} is on your map.` }); } }
  update(dt) {
    this.cool = Math.max(0, this.cool - dt);
    // the metal detector logs the ground under your feet as you walk (coarse gold only shows well)
    const s = this.e.stats, det = s.get('detector');
    if (det > 0) {
      this.detT -= dt;
      const p = this.e.player.position;
      if (this.detT <= 0) {
        this.detT = 0.6;
        const c = this.cellAt(p[0], p[2]);
        if (c !== this.lastDet) { this.lastDet = c; this.read(c, { sigma: Math.max(s.get('surveyAccuracy'), 0.3), depth: Math.min(1.2, s.get('surveyDepth')), weight: 0.5, salt: 'det' }); this.version++; this.e.count('survey:detected', 1); this.updateRegions(); }
      }
    }
  }
  // ---- persistence: only cells that were ever sampled
  serialize() {
    const ix = []; for (let c = 0; c < this.prec.length; c++) if (this.count[c] > 0 || this.mins[c] || this.dug[c] > 0) ix.push(c);
    const pick = (A, k) => ix.map(c => +A[c].toFixed(k));
    return { G: this.G, ix, mu: pick(this.mu, 4), prec: pick(this.prec, 3), depth: pick(this.depth, 2), cover: pick(this.cover, 2), thick: pick(this.thick, 2), mat: ix.map(c => this.mat[c]), mins: ix.map(c => this.mins[c]), count: ix.map(c => this.count[c]), dug: pick(this.dug, 1), log: this.log.slice(0, 20) };
  }
  restore(s) {
    this.newGame(); if (!s) return;
    if (s.G !== this.G) throw new Error('Saved survey grid does not match this world');
    s.ix.forEach((c, k) => { this.mu[c] = s.mu[k]; this.prec[c] = s.prec[k]; this.depth[c] = s.depth[k]; this.cover[c] = s.cover[k]; this.thick[c] = s.thick[k]; this.mat[c] = s.mat[k]; this.mins[c] = s.mins[k]; this.count[c] = s.count[k]; this.dug[c] = s.dug?.[k] || 0; });
    this.log = s.log || []; this.version++;
  }

  // ---- the simulator's bot prospects like a player: it test-pans promising-looking ground
  // (gravel at the surface, near water), a few spots per trip, until it knows enough rich spots
  botSample(sim) {
    const e = this.e, w = e.world;
    // crews follow the survey map once the survey office exists
    if (e.flags['ability:survey-office']) for (const [id, t] of e.automation.types) if (!t.behavior && e.automation.mode(id) === 'nearest') e.automation.setMode(id, 'richest');
    // follow story leads like a player reading the journal: walk to a hinted place
    for (const L of this.cfg.leads || []) {
      if (e.discoveries.stateIndex(L.discovery) > 0 || !evaluate(L.when, e)) continue;
      const st = e.discoveries.site(L.discovery); if (!st) continue;
      sim.travel(sim.surface([st.x + 12, 0, st.z + 12])); sim.advance(2);
    }
    const inst = this.playerInstrument(), explorer = sim.strategy === 'exploration-first';
    let richKnown = 0; const home = sim.home, range = Math.min(330, 90 + e.time / 6);
    for (let c = 0; c < this.prec.length; c++) if (this.known(c) && this.grade(c) >= 0.4 && this.weight(...this.center(c), null) > 0.3) { const [x, z] = this.center(c); if (Math.hypot(x - home[0], z - home[2]) < range) richKnown++; }
    const want = (explorer ? 6 : 4) + Math.floor(inst.radius), limit = explorer ? 40 : 14;
    if (richKnown >= limit) return;
    const here = e.player.position, cand = [];
    // places a player would prospect beyond the river: around discovered sites, and white quartz
    // outcrops once a pick can break them
    const sites = [...e.discoveries.defs.values()].filter(d => d.type !== 'artifact' && e.discoveries.stateIndex(d.id) >= 1).map(d => e.discoveries.site(d.id)).filter(Boolean);
    // in the hard-rock years, ground a player has opened up at a site (the vein face, the chamber)
    // is worth testing first
    const opened = [...e.discoveries.defs.values()].filter(d => d.type !== 'artifact' && e.discoveries.stateIndex(d.id) >= 2).map(d => e.discoveries.site(d.id)).filter(Boolean);
    // white quartz is plain to see from anywhere in the valley; once there is a pick to break it
    // and a mill to crush it, it is the first thing worth walking up the valley to test
    const rocky = e.stats.get('rockPower') >= 1, milling = rocky && e.processing.availableRecipesFor('ore-bin').some(r => 'quartz-ore' in r.inputs);
    for (let c = 0; c < this.prec.length; c++) {
      if (this.known(c) && this.depth[c] >= inst.depth - 0.2) continue;
      const [x, z] = this.center(c); if (Math.abs(x) > w.HALF - 8 || Math.abs(z) > w.HALF - 8) continue;
      const top = w.strata.top(w.vertexAt(x, z)); if (!top) continue;
      const dh = Math.hypot(x - home[0], z - home[2]); if (dh > range && !sites.some(st => Math.hypot(st.x - x, st.z - z) < 40) && !(milling && top.resource === 'quartz-ore')) continue;
      // what a player can see from a distance: bare gravel bars stand out from the turf
      const bar = ['gravel-low', 'gravel-medium', 'gravel-high', 'black-sand'].includes(top.resource) && !nearWater(w, x, z, -0.5);
      const site = sites.some(st => Math.hypot(st.x - x, st.z - z) < 40), quartz = rocky && top.resource === 'quartz-ore';
      const looks = bar || site || quartz || nearWater(w, x, z, 3) || (inst.depth >= 0.9 && top.resource === 'topsoil' && nearWater(w, x, z, 30));
      if (!looks) continue;
      cand.push({ c, x, z, d: Math.hypot(x - here[0], z - here[2]) * 0.6 + dh * 0.4 + (bar || site || quartz ? 0 : 45) - (quartz && milling ? 260 : 0) - (milling && opened.some(st => Math.hypot(st.x - x, st.z - z) < 40) ? 200 : 0) });
    }
    // prospect in a cluster: walk to the most promising unsampled spot, then test the spots around it
    cand.sort((a, b) => a.d - b.d);
    if (!cand.length) return;
    const c0 = cand[0], near = cand.filter(k => Math.hypot(k.x - c0.x, k.z - c0.z) < 26).sort((a, b) => Math.hypot(a.x - c0.x, a.z - c0.z) - Math.hypot(b.x - c0.x, b.z - c0.z));
    for (const k of near.slice(0, want)) { sim.travel(sim.surface([k.x, 0, k.z])); sim.advance(inst.report === 0 ? 1 : this.e.stats.get('sampleTime')); this.sample([k.x, 0, k.z], inst, 'player'); }
  }
  // a full sack: topsoil or rock is dumped on the spot (G); placer gravel is panned in the creek
  // (R) while the camp has nothing better than a pan, or when camp is far away, for under a minute;
  // overburden for a minute and a half at a pit; then the bot heads home to sell and shop
  botDump(sim) {
    const e = this.e, p = e.player.position;
    // a minute and a half of digging and tipping per visit to a pit, counted from the first full load
    if (this.botPit?.trip !== sim.trips) this.botPit = { trip: sim.trips, since: e.time };
    if (e.time - this.botPit.since > 90) return false;
    // tip the spoil well away from the pit, towards camp, so it does not bury what is being dug
    const hx = sim.home[0] - p[0], hz = sim.home[2] - p[2], hl = Math.hypot(hx, hz) || 1, away = [-hz / hl * 10, 0, hx / hl * 10];
    if (dumpOverburden(e, true, away) > 0) { sim.advance(1); return true; }
    // a load nothing at camp will take (ore before there is a mill) is tipped, as a player would
    const P = e.processing, useless = e.inventories.carried.entries().filter(([r, q]) => q > 0 && ![...P.facilities.values()].some(f => f.unlocked && f.def.kind === 'processor' && f.def.position && P.accepts(f.def.id, r)));
    if (useless.length) { const put = Object.fromEntries(useless), done = e.world.deposit([p[0] + away[0], 0, p[2] + away[2]], put); let n = 0; for (const [r, q] of Object.entries(done)) n += e.inventories.carried.remove(r, q); if (n > 0) return true; }
    const far = Math.hypot(p[0] - sim.home[0], p[2] - sim.home[2]) > 45 && e.stats.get('capacity') < 100;
    // panning in the creek: a few sacks, then up to camp to sell, as a player would
    if ((!e.tech.has('processing-rocker-box') || far) && e.time - (sim.tripStart ?? e.time) < 45 && nearWater(e.world, p[0], p[2], 2.5)) {
      const moved = e.processing.deposit('pan', e.inventories.carried);
      if (Object.keys(moved).length) { sim.advance(0.4); return true; }
    }
    return false;
  }
  report() {
    let known = 0, rich = 0; for (let c = 0; c < this.prec.length; c++) if (this.known(c)) { known++; if (this.grade(c) >= 0.5) rich++; }
    return { cellsKnown: known, cellsTotal: this.prec.length, richCells: rich, samples: this.e.counters['survey:samples'] || 0, regions: Object.fromEntries(this.regions.map(r => [r.id, +this.surveyedShare(r).toFixed(3)])) };
  }
}

// dump overburden (topsoil, rock) a few metres behind the player; with all=true and none left,
// nothing else is dumped. Conservation: only what the ground accepts leaves the sack.
export function dumpOverburden(e, onlyOverburden = false, behind = null, at = null) {
  const inv = e.inventories.carried, put = {};
  for (const [r, q] of inv.entries()) { const cat = e.catalog.get(r)?.category; if (cat === 'overburden' || (!onlyOverburden && (cat === 'raw' || cat === 'byproduct'))) put[r] = q; }
  if (!Object.keys(put).length) return 0;
  const p = e.player.position, b = behind || [Math.sin(e.player.yaw || 0) * 6, 0, Math.cos(e.player.yaw || 0) * 6];
  const done = e.world.deposit(at || [p[0] + b[0], 0, p[2] + b[2]], put); let n = 0;
  for (const [r, q] of Object.entries(done)) { n += inv.remove(r, q); e.count('dumped:' + r, q); }
  if (n > 0) e.events.emit('gf:dumped', { amount: n });
  return n;
}

// ---------------------------------------------------------------- the ledger
export class Ledger {
  constructor(e, cfg = {}) {
    this.e = e; this.cfg = cfg; this.el = cfg.gold || 'gold';
    this.num = 0; this.den = 0; this.window = []; this.winT = 0; this.last = null; this.pieces = 0;
    e.events.on('facility:produced', ev => this.onProduced(ev));
    this.simulator = { report: () => this.report() };
  }
  content(rid) { return this.e.catalog.get(rid)?.contains?.[this.el] || 0; }
  isProduct(rid) { return this.e.catalog.get(rid)?.category === 'product'; }
  onProduced({ facility, recipe, batches }) {
    const e = this.e, r = e.processing.recipes.get(recipe); if (!r) return;
    let rec = 0, fed = 0;
    for (const [k, q] of Object.entries(r.outputs)) if (this.isProduct(k)) rec += q * this.content(k);
    // washing a byproduct again recovers more of what was already counted as fed
    for (const [k, q] of Object.entries(r.inputs)) { const c = q * this.content(k); if (this.isProduct(k)) rec -= c; else if (e.catalog.get(k)?.category !== 'byproduct') fed += c; }
    rec *= batches; fed *= batches;
    if (rec) e.count('gold:recovered', rec);
    if (fed > 0 || rec > 0) {
      if (fed > 0) e.count('gold:fed', fed);
      const k = Math.exp(-fed / 1000); this.num = this.num * k + Math.max(0, rec); this.den = this.den * k + fed;
      if (this.den >= 1000 * (1 - 1 / Math.E) - 1e-9) e.counters['record:efficiency'] = Math.max(e.counters['record:efficiency'] || 0, this.num / this.den);
    }
    // nuggets: the grams of a batch are split into pieces; the biggest piece is the record
    const ng = (r.outputs[this.cfg.nuggetResource || 'gold-nuggets'] || 0);
    if (ng > 0) {
      const R = mulberry32((hashString(recipe) ^ (this.pieces++ * 2654435761) ^ e.seed) >>> 0);
      let big = 0; for (let b = 0; b < Math.min(batches, 6); b++) big = Math.max(big, ng * (0.15 + 0.75 * R() ** 2));
      big = +big.toFixed(2);
      if (big > (e.counters['record:nugget'] || 0)) { e.counters['record:nugget'] = big; e.events.emit('gf:record', { kind: 'nugget', value: big }); }
      e.events.emit('gf:nugget', { facility, grams: big, total: ng * batches });
    }
  }
  update(dt) {
    const e = this.e, p = e.player.position;
    if (this.last) { const d = Math.hypot(p[0] - this.last[0], p[2] - this.last[1]); if (d < 40) e.count('distance', d); }
    this.last = [p[0], p[2]];
    this.winT += dt; if (this.winT >= 10) { this.winT = 0; this.window.push(e.counters['gold:recovered'] || 0); if (this.window.length > 31) this.window.shift(); const per = this.perMinute(); if (per > (e.counters['record:goldPerMinute'] || 0)) e.counters['record:goldPerMinute'] = per; }
  }
  perMinute() { const w = this.window; return w.length < 2 ? 0 : (w[w.length - 1] - w[0]) / ((w.length - 1) * 10 / 60); }
  efficiency() { return this.den > 0 ? this.num / this.den : 0; }
  serialize() { return { num: this.num, den: this.den, window: this.window, pieces: this.pieces }; }
  restore(s) { this.num = s?.num || 0; this.den = s?.den || 0; this.window = s?.window || []; this.pieces = s?.pieces || 0; this.last = null; }
  newGame() { this.num = this.den = 0; this.window = []; this.pieces = 0; }
  report() { const c = this.e.counters; return { goldRecovered: +(c['gold:recovered'] || 0).toFixed(2), goldFed: +(c['gold:fed'] || 0).toFixed(2), recordNugget: c['record:nugget'] || 0, recordEfficiency: +(c['record:efficiency'] || 0).toFixed(4) }; }
}

// ---------------------------------------------------------------- crews that survey
// Agent type: { behavior: 'survey', survey: { accuracy, radius, depth, time, range } }
export const surveyBehavior = {
  step(a, t, dt, auto) {
    const e = auto.e, S = e.systems.survey, w = e.world, cfg = t.survey || {}, home = auto.homePos(t);
    if (!S) return;
    for (let guard = 0; guard < 6 && dt > 1e-6; guard++) {
      if (t.energy && a.state !== 'recharge' && a.state !== 'return' && a.energy < t.energy.capacity * 0.15) a.state = 'return';
      switch (a.state) {
        case 'idle': {
          a.timer -= dt; if (a.timer > 0) return; a.timer = 0;
          // nearest unsurveyed ground the instrument can improve, spreading out from the others
          const taken = auto.agents.filter(b => b !== a && b.target?.cell != null).map(b => b.target.cell);
          let best = null, bd = Infinity;
          for (let c = 0; c < S.prec.length; c++) {
            if (S.known(c) && S.depth[c] >= (cfg.depth ?? 1) - 0.2) continue;
            const [x, z] = S.center(c); if (Math.abs(x) > w.HALF - 10 || Math.abs(z) > w.HALF - 10) continue;
            const dh = Math.hypot(x - home[0], z - home[2]); if (dh > (cfg.range ?? 250)) continue;
            if (taken.some(k => Math.abs((k % S.G) - (c % S.G)) <= 2 && Math.abs(((k / S.G) | 0) - ((c / S.G) | 0)) <= 2)) continue;
            const water = t.movement === 'air' ? 1 : nearWater(w, x, z, 25) ? 1 : 3;
            const d = (Math.hypot(x - a.pos[0], z - a.pos[2]) + dh * 0.5) * water;
            if (d < bd) { bd = d; best = { cell: c, point: [x, 0, z] }; }
          }
          if (!best) { a.timer = 8; return; }
          a.target = best; a.state = 'travel'; break;
        }
        case 'travel': { const m = auto.moveTo(a, t, a.target.point, dt); dt -= m.used; if (m.arrived) { a.state = 'collect'; a.timer = 0; } else return; break; }
        case 'collect': {
          if (t.energy) a.energy = Math.max(0, a.energy - t.energy.drain * dt);
          a.timer += dt; dt = 0;
          if (a.timer >= (cfg.time ?? 4)) { S.sample(a.target.point, { sigma: cfg.accuracy ?? 0.4, radius: cfg.radius ?? 0, depth: cfg.depth ?? 1, report: 3 }, 'crew'); a.delivered += 1; a.target = null; a.state = 'idle'; a.timer = 0.3; }
          return;
        }
        case 'return': { const m = auto.moveTo(a, t, home, dt); dt -= m.used; if (m.arrived) a.state = t.energy ? 'recharge' : 'idle'; else return; break; }
        case 'recharge': { a.energy = Math.min(t.energy.capacity, a.energy + t.energy.recharge * dt); dt = 0; if (a.energy >= t.energy.capacity) a.state = 'idle'; return; }
        default: a.state = 'idle';
      }
    }
  },
};

// ---------------------------------------------------------------- interface
const PANABLE = ['river-sand', 'gravel-low', 'gravel-medium', 'gravel-high', 'black-sand'];
function heatColor(g, conf, alpha = 1) { const c = gradeClass(g).color, a = (0.25 + 0.6 * conf) * alpha; return `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`; }

class PanOverlay {
  constructor(game) {
    this.g = game; this.el = document.createElement('canvas'); this.el.width = 220; this.el.height = 150; this.el.className = 'gf-pan';
    game.root.appendChild(this.el); this.ctx = this.el.getContext('2d'); this.t = 0; this.flakes = []; this.grains = []; this.nuggets = []; this.active = 0;
  }
  start(gold, nuggets) {
    const R = Math.random; this.active = Math.max(this.active, 2.2); this.el.classList.add('on');
    if (this.grains.length < 60) for (let i = 0; i < 70; i++) this.grains.push({ a: R() * 6.28, r: 10 + R() * 60, s: 1.5 + R() * 3, c: 0.35 + R() * 0.3, life: 0.8 + R() * 1.2 });
    const n = Math.min(40, Math.max(1, Math.round(Math.sqrt(gold) * 8)));
    for (let i = 0; i < n; i++) this.flakes.push({ a: R() * 6.28, r: 8 + R() * 26, s: 0.8 + R() * 1.6, born: this.t + 0.5 + R() * 0.8 });
    for (let i = 0; i < Math.min(4, nuggets); i++) this.nuggets.push({ a: R() * 6.28, r: 6 + R() * 16, s: 3 + R() * 3, born: this.t + 0.9 });
  }
  update(dt) {
    if (this.active <= 0) { this.el.classList.remove('on'); return; }
    this.t += dt; this.active -= dt;
    const c = this.ctx, W = 220, H = 150, cx = W / 2, cy = H / 2 + 8;
    c.clearRect(0, 0, W, H);
    c.save(); c.translate(cx, cy); c.scale(1, 0.55);
    const rim = c.createRadialGradient(0, 0, 10, 0, 0, 92); rim.addColorStop(0, '#3b3a38'); rim.addColorStop(0.75, '#5c5a55'); rim.addColorStop(0.9, '#8d8a83'); rim.addColorStop(1, '#4b4945');
    c.fillStyle = rim; c.beginPath(); c.arc(0, 0, 92, 0, 6.29); c.fill();
    c.fillStyle = 'rgba(90,140,150,.35)'; c.beginPath(); c.arc(0, 0, 80, 0, 6.29); c.fill();
    const swirl = this.t * 3;
    for (const g of this.grains) { g.life -= dt * 0.7; if (g.life <= 0) continue; g.a += dt * 2.2; g.r += dt * 18; const k = Math.min(1, g.life); c.fillStyle = `rgba(${(g.c * 255) | 0},${(g.c * 240) | 0},${(g.c * 215) | 0},${k})`; c.beginPath(); c.arc(Math.cos(g.a + swirl * 0.1) * g.r, Math.sin(g.a) * g.r, g.s, 0, 6.29); c.fill(); }
    this.grains = this.grains.filter(g => g.life > 0 && g.r < 90);
    for (const f of this.flakes) { if (this.t < f.born) continue; const tw = 0.6 + 0.4 * Math.sin(this.t * 9 + f.a * 7); c.fillStyle = `rgba(255,${(200 + 40 * tw) | 0},${(70 * tw) | 0},${Math.min(1, (this.t - f.born) * 3)})`; c.fillRect(Math.cos(f.a) * f.r - f.s, Math.sin(f.a) * f.r - f.s / 2, f.s * 2, f.s); }
    for (const n of this.nuggets) { if (this.t < n.born) continue; c.fillStyle = '#ffd24a'; c.strokeStyle = '#a5761a'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(Math.cos(n.a) * n.r, Math.sin(n.a) * n.r, n.s * 1.3, n.s, n.a, 0, 6.29); c.fill(); c.stroke(); }
    c.restore();
    if (this.active <= 0.01) { this.flakes = []; this.nuggets = []; this.grains = []; }
  }
}

function installUi(game) {
  const e = game.engine, S = e.systems.survey, L = e.systems.ledger, au = game.audio;
  if (!game.gf) {
    game.gf = { overlay: new PanOverlay(game), card: document.createElement('div'), heat: true, birdT: 4, panning: 0, mapCanvas: document.createElement('canvas'), mapVersion: -1 };
    game.gf.card.className = 'gf-card'; game.root.appendChild(game.gf.card);
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  }
  const gf = game.gf;
  // per-engine state: a sample in progress belongs to the game it was taken in
  Object.assign(gf, { mapVersion: -1, pendingSample: null, panning: 0, detT: 0, tinkT: 0, lastDig: 0, cardUntil: 0 });
  gf.card.classList.remove('on');
  const say = (m, t) => game.setMsg(m, t);
  // ---- actions
  game.addAction({ id: 'sample', key: 'KeyQ', label: 'Sample the ground', touchLabel: 'TEST', run: g => {
    if (S.cool > 0) return say(`Still working on the last sample (${S.cool.toFixed(1)} s)`);
    const tgt = g.frameInfo?.target, p = tgt?.point || [e.player.position[0], 0, e.player.position[2]];
    const inst = S.playerInstrument(); S.cool = e.stats.get('sampleTime');
    au.play('sample'); gf.pendingSample = { at: g.time + Math.min(1.2, S.cool * 0.7), p, inst };
  } });
  game.addAction({ id: 'pan', key: 'KeyR', label: 'Pan at the water', touchLabel: 'PAN', run: g => {
    const p = e.player.position;
    if (!nearWater(e.world, p[0], p[2], 2.5)) return say('Pan at the edge of the river or a creek (or walk your gravel into the wash station)', 2);
    const inv = e.inventories.carried; let any = false; for (const r of PANABLE) if (inv.amount(r) > 0) any = true;
    if (!any) return say(inv.isEmpty() ? 'Your sack is empty. Scoop some gravel first.' : 'Nothing in your sack is worth panning (topsoil, clay and rock do not pan).', 2);
    e.processing.deposit('pan', inv); au.play('wash'); gf.panning = 1.2; g.viewmodel.trigger();
  } });
  game.addAction({ id: 'dump', key: 'KeyG', label: 'Dump the load', touchLabel: 'DUMP', run: g => {
    // where you are looking, so a bank or a dam can be built up; otherwise behind you
    const n = dumpOverburden(e, false, null, g.frameInfo?.target?.point); if (n > 0) { au.play('dump'); say(`Dumped ${fmtUnit(n, 'kg')}`); } else say('Nothing to dump');
  } });
  game.addAction({ id: 'heat', key: 'KeyH', label: 'Toggle the survey heatmap', run: () => { gf.heat = !gf.heat; say(gf.heat ? 'Survey heatmap on' : 'Survey heatmap off'); } });
  // ---- hud lines: what the survey says about the spot you look at, and difficulty
  game.addHudLine((g, frame) => {
    const t = frame.target; if (!t) return '';
    const c = S.cellAt(t.point[0], t.point[2]), m = e.world.materialAt(t.point), req = m?.requires;
    const hard = req ? Object.entries(req).some(([k, v]) => !(e.stats.get(k) >= v)) : false;
    const diff = !m ? '' : req?.rockPower ? (hard ? '' : 'hard rock') : req?.digPower ? (hard ? '' : 'stiff digging') : 'easy digging';
    const sv = S.known(c) ? `<span style="color:${heatColor(S.grade(c), 1)}">■</span> ${esc(fmtGrade(S.grade(c)))} <small>(${S.confidence(c) < 0.6 ? 'rough' : 'surveyed'})</small>` : '<small>unsurveyed: press Q</small>';
    return `${diff ? `<small>${diff}</small> · ` : ''}${sv}`;
  });
  game.addHudLine(() => { const g = e.counters['gold:recovered'] || 0; return g > 0 ? `<small>Gold recovered</small> <b>${esc(fmtUnit(g, 'g'))}</b>` : ''; });
  // ---- map: rivers, then the heatmap
  game.addMapLayer((ctx, size, X, { full, scale }) => {
    const v = e.world.valley, w = e.world, W = e.systems.water; if (!v) return;
    ctx.save(); ctx.fillStyle = 'rgba(70,130,170,.85)';
    // the water as it flows now
    for (let c = 0; c < W.d.length; c++) {
      if (!(W.d[c] > 0.06)) continue;
      const x = -w.HALF + (c % w.N) * w.CELL, z = -w.HALF + ((c / w.N) | 0) * w.CELL, [px, py] = X(x - w.CELL / 2, z - w.CELL / 2), [qx, qy] = X(x + w.CELL / 2, z + w.CELL / 2);
      ctx.fillRect(px, py, Math.max(1, qx - px), Math.max(1, qy - py));
    }
    ctx.restore();
    if (!gf.heat) return;
    if (gf.mapVersion !== S.version) {
      gf.mapVersion = S.version; const cv = gf.mapCanvas; cv.width = cv.height = S.G; const cx = cv.getContext('2d'), img = cx.createImageData(S.G, S.G), d = img.data;
      for (let c = 0; c < S.prec.length; c++) { const o = c * 4; if (S.worked(c)) { d[o] = 120; d[o + 1] = 96; d[o + 2] = 72; d[o + 3] = 150; continue; } if (!S.count[c]) { d[o + 3] = 0; continue; } const col = gradeClass(S.grade(c)).color, k = S.confidence(c); d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = Math.round(255 * (0.35 + 0.55 * k)); }
      cx.putImageData(img, 0, 0);
    }
    const [x0, y0] = X(-e.world.HALF, -e.world.HALF), [x1, y1] = X(-e.world.HALF + S.G * S.size, -e.world.HALF + S.G * S.size);
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = full ? 0.85 : 0.8; ctx.drawImage(gf.mapCanvas, x0, y0, x1 - x0, y1 - y0); ctx.restore();
  });
  // ---- ambient sound: the river, the falls, birds; machines near the mill
  game.addLoopGain((g, dt) => {
    const p = e.player.position, v = e.world.valley; if (!v) return {};
    const dr = Math.max(0, v.dist(p[0], p[2]) - v.width(p[2]) / 2), dc = Math.min(nearestOnPath(v.alder, p[0], p[2]).d, nearestOnPath(v.mill, p[0], p[2]).d);
    const river = 0.09 / (1 + (dr / 9) ** 2) + 0.035 / (1 + (dc / 6) ** 2);
    let falls = 0; for (const zf of v.falls) falls = Math.max(falls, 0.16 / (1 + (Math.hypot(p[0] - v.x(zf), p[2] - zf) / 18) ** 2));
    const mill = e.processing.facilities.get('ore-bin'), mg = mill?.unlocked && mill.queue.length ? 0.12 / (1 + (Math.hypot(p[0] - mill.def.position[0], p[2] - mill.def.position[2]) / 15) ** 2) : 0;
    gf.birdT -= dt; if (gf.birdT <= 0) { gf.birdT = 3 + Math.random() * 9; if (dr > 8 || dc < 30) au.play(Math.random() < 0.5 ? 'bird' : 'bird2'); }
    return { river, falls, mill: mg };
  });
  // ---- feedback
  // gold you are washing yourself: the pan, or the wash station while you stand by it. Sluices and
  // other machines run all the time, so they stay quiet.
  const byHand = facility => facility === 'pan' || (facility === 'wash-station' && Math.hypot(e.player.position[0] + 11, e.player.position[2] - 226) < 24);
  e.events.on('facility:produced', ({ facility, outputs, batches }) => {
    if (game.state !== 'play') return;
    const g = (outputs['gold-dust'] || 0) * batches, n = (outputs['gold-nuggets'] || 0) * batches;
    if (!(g + n > 0)) return;
    if (byHand(facility)) { gf.overlay.start(g + n, n > 0.3 ? Math.ceil(n) : 0); if (!gf.tinkT || game.time - gf.tinkT > 0.35) { gf.tinkT = game.time; setTimeout(() => au.play('pan-gold'), 450); } }
  });
  e.events.on('gf:nugget', ({ facility, grams }) => { if (game.state === 'play' && grams >= 1) { if (byHand(facility)) setTimeout(() => au.play('nugget'), 700); game.floater(`Nugget! ${fmtUnit(grams, 'g')}`, 'money'); } });
  e.events.on('gf:record', ({ kind, value }) => { if (kind === 'nugget' && value >= 5) game.toast('Biggest nugget yet', `${fmtUnit(value, 'g')} of solid gold.`, 'rare', '★'); });
  e.events.on('survey:sampled', r => { if (r.actor !== 'player') return; showCard(game, r); if (r.grade >= 0.5 && r.report >= 1) au.play('find'); });
  e.events.on('world:extracted', ({ actor }) => { if (actor === 'player') gf.lastDig = game.time; });
  // ---- tabs
  game.addTab('survey', 'Survey map', renderSurvey);
  game.addTab('machines', 'Crews & machines', renderMachines);
  game.addTab('inventory', 'Inventory', renderInventory);
  game.addTab('ledger', 'Statistics', renderLedger);
  // per-frame: delayed sample result, the pan animation, the detector chirp
  game.addFrame(dt => {
    gf.overlay.update(dt);
    if (gf.pendingSample && game.time >= gf.pendingSample.at) { const ps = gf.pendingSample; gf.pendingSample = null; S.sample(ps.p, ps.inst, 'player'); }
    if (e.stats.get('detector') > 0 && game.state === 'play') {
      const p = e.player.position, c = S.cellAt(p[0], p[2]), gr = S.known(c) ? S.grade(c) : 0;
      gf.detT = (gf.detT ?? 0) - dt; if (gr >= 0.3 && gf.detT <= 0) { au.play('chirp'); gf.detT = 0.15 + 0.9 / (1 + gr * 2); }
    }
    if (gf.card.classList.contains('on') && game.time > gf.cardUntil) gf.card.classList.remove('on');
  });
  void L;
}
function showCard(game, r) {
  const gf = game.gf, cls = r.cls, col = cls.color;
  gf.card.innerHTML = `<div class="gf-card-h"><span class="sw" style="background:rgb(${col.join(',')})"></span>${r.report === 0 ? 'Visual inspection' : r.report >= 4 ? 'Core sample' : r.report >= 3 ? 'Assay' : 'Test pan'}<small>${r.cells > 1 ? ` · ${r.cells} cells` : ''}</small></div>${r.lines.map(l => `<div>${esc(l)}</div>`).join('')}`;
  gf.card.classList.add('on'); gf.cardUntil = game.time + 6;
}
function renderSurvey(g, body) {
  const e = g.engine, S = e.systems.survey;
  body.innerHTML = `<div class="gf-survey"><canvas width="520" height="520" aria-label="Survey map"></canvas><div>
    <h3 style="margin:0 0 6px">What you know about the ground</h3>
    <p style="margin:0 0 8px">Every sample you, your crews and your instruments take is logged here. The colours are your estimates, not the truth: pale squares are rough guesses, strong colours are well sampled.</p>
    <div class="gf-legend">${CLASSES.map(c => `<span><i style="background:rgb(${c.color.join(',')})"></i>${esc(c.label)}${c.max < Infinity ? ` (&lt; ${c.max} g/kg)` : ''}</span>`).join('')}<span><i style="background:#d8ccb0"></i>unknown</span><span><i style="background:rgb(120,96,72)"></i>worked: sample again</span></div>
    <p style="margin:8px 0"><button class="gx-small-btn" id="gf-heat">${g.gf.heat ? 'Hide' : 'Show'} heatmap on the minimap (H)</button></p>
    <h4 style="margin:10px 0 4px">Regions</h4>${S.regions.map(r => { const s = S.surveyedShare(r); return `<div class="gx-lbl"><span>${esc(r.name[0].toUpperCase() + r.name.slice(1))}</span><span class="num">${(s * 100).toFixed(0)}%</span></div><div class="gx-bar"><i style="width:${Math.min(100, s * 300).toFixed(0)}%"></i></div>`; }).join('')}
    <h4 style="margin:10px 0 4px">Recent samples</h4><table class="gx-table"><thead><tr><th>Where</th><th>Material</th><th class="n">Grade</th></tr></thead><tbody>${S.log.slice(0, 10).map(l => `<tr><td>${l.x}, ${l.z}</td><td>${esc(e.catalog.get(l.mat)?.looksLike ? e.catalog.name(e.catalog.get(l.mat).looksLike) : e.catalog.name(l.mat))}</td><td class="n" style="color:${heatColor(l.grade, 1)}">${l.report ? esc(fmtGrade(l.grade)) : '?'}</td></tr>`).join('') || '<tr><td colspan="3">No samples yet. Press Q while looking at the ground.</td></tr>'}</tbody></table>
    </div></div>`;
  const cv = body.querySelector('canvas'), ctx = cv.getContext('2d');
  const oldHeat = g.gf.heat; g.gf.heat = true; import('../../../engine/ui/Minimap.js').then(m => { m.drawMap(ctx, 520, g, { full: true }); g.gf.heat = oldHeat; });
  body.querySelector('#gf-heat').onclick = () => { g.gf.heat = !g.gf.heat; g.panel.render(); };
}
function renderMachines(g, body) {
  const e = g.engine, A = e.automation, office = !!e.flags['ability:survey-office'];
  const rows = [...A.types.values()].map(t => {
    const list = A.agents.filter(a => a.type === t.id); if (!list.length) return '';
    const states = {}; for (const a of list) states[a.state] = (states[a.state] || 0) + 1;
    const mode = A.mode(t.id), work = !t.behavior;
    const btn = (m, label, need) => `<button class="gx-small-btn" data-t="${t.id}" data-m="${m}" ${mode === m ? 'aria-pressed="true" style="outline:2px solid var(--gx-accent)"' : ''} ${need && !office ? 'disabled title="Needs the survey office"' : ''}>${label}</button>`;
    return `<div class="gx-item" style="text-align:left"><b>${esc(t.name)} × ${list.length}</b><small>${esc(t.description || '')}</small><br>${Object.entries(states).map(([s, n]) => `${n} ${esc({ idle: 'waiting', travel: 'on the way', collect: 'working', return: 'heading home', unload: 'unloading', recharge: 'recharging' }[s] || s)}`).join(', ')} · delivered ${esc(fmtUnit(list.reduce((s, a) => s + (a.delivered || 0), 0), t.behavior ? '' : 'kg'))}${t.behavior ? ' samples' : ''}
      ${work ? `<div style="margin-top:6px">Work: ${btn('nearest', 'Nearest ground')} ${btn('richest', 'Richest known ground', true)} ${btn('area', 'Chosen area', true)}</div>` : ''}</div>`;
  }).join('');
  const area = A.workArea;
  body.innerHTML = `<p style="margin:0 0 8px">Machines and crews dig real ground: what they take is gone. Without a survey they work the nearest ground they can dig; with the survey office they go where your map says the gold is.</p>
    <div class="gx-grid">${rows || '<p>No crews yet. Hire a miner in Research.</p>'}</div>
    <h3 style="margin:12px 0 6px">Chosen area</h3><p style="margin:0 0 6px">${area ? `Centred at ${Math.round(area.center[0])}, ${Math.round(area.center[2])}, radius ${Math.round(area.radius)} m.` : 'None set.'} Click the map to set the area for machines on "Chosen area".</p>
    <canvas width="360" height="360" style="border-radius:10px;cursor:crosshair;max-width:100%" aria-label="Choose a work area"></canvas>`;
  body.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { A.setMode(b.dataset.t, b.dataset.m); g.panel.render(); });
  const cv = body.querySelector('canvas'), ctx = cv.getContext('2d');
  import('../../../engine/ui/Minimap.js').then(m => { m.drawMap(ctx, 360, g, { full: false }); if (area) { const H = e.world.HALF, k = 360 / (2 * H); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.arc((area.center[0] + H) * k, (area.center[2] + H) * k, area.radius * k, 0, 6.29); ctx.stroke(); } });
  cv.onclick = ev => { const r = cv.getBoundingClientRect(), H = e.world.HALF, x = (ev.clientX - r.left) / r.width * 2 * H - H, z = (ev.clientY - r.top) / r.height * 2 * H - H; A.workArea = { center: [x, 0, z], radius: 40 }; e.events.emit('automation:changed', {}); g.panel.render(); };
}
function renderInventory(g, body) {
  const e = g.engine, C = e.catalog, gold = r => C.get(r)?.contains?.gold || 0;
  const tbl = (title, inv, note = '') => { const rows = inv.entries().filter(([, q]) => q > 1e-9); return `<h3 style="margin:10px 0 6px">${esc(title)}</h3>${note}<table class="gx-table"><thead><tr><th>Material</th><th class="n">Amount</th><th class="n">Gold in it</th></tr></thead><tbody>${rows.map(([r, q]) => `<tr><td>${esc(C.name(r))}</td><td class="n">${esc(fmtUnit(q, C.get(r).unit))}</td><td class="n">${gold(r) ? esc(fmtUnit(q * gold(r), 'g')) : '—'}</td></tr>`).join('') || '<tr><td colspan="3">Empty</td></tr>'}</tbody></table>`; };
  const carried = e.inventories.carried, cap = carried.limit(carried.rules[0]);
  let html = tbl(`Carried (${fmtUnit(carried.used(carried.rules[0]), 'kg')} of ${fmtUnit(cap, 'kg')})`, carried) + tbl('Camp storage', e.inventories.storage, '<p style="margin:0 0 6px">Relics and documents are kept safe here: they can never be sold or used up.</p>');
  for (const f of e.processing.facilities.values()) if (f.unlocked && f.def.kind === 'processor' && f.input.entries().some(([, q]) => q > 1e-9)) html += tbl(`Waiting at the ${f.def.name.toLowerCase()}`, f.input);
  body.innerHTML = html;
}
function renderLedger(g, body) {
  const e = g.engine, c = e.counters, L = e.systems.ledger, S = e.systems.survey, C = e.catalog;
  let mass = 0, gold = 0; for (const [k, v] of Object.entries(c)) if (k.startsWith('extracted:')) { const r = C.get(k.slice(10)); mass += v * (r?.mass ?? 1); gold += v * (r?.contains?.gold || 0); }
  const known = S.report(), nuggetGrams = c['produced:gold-nuggets'] || 0;
  const rows = [
    ['Time in the valley', fmtTime(e.time)], ['Material dug', fmtUnit(c.extracted || 0, 'kg')], ['Gold recovered', fmtUnit(c['gold:recovered'] || 0, 'g')], ['Gold per minute (now)', fmtUnit(Math.max(0, L.perMinute()), 'g')],
    ['Best gold per minute', fmtUnit(c['record:goldPerMinute'] || 0, 'g')], ['Largest nugget', fmtUnit(c['record:nugget'] || 0, 'g')], ['Nugget gold', fmtUnit(nuggetGrams, 'g')],
    ['Average grade dug', mass > 0 ? fmtGrade(gold / mass) : '—'], ['Recovery (recent)', L.den > 0 ? (L.efficiency() * 100).toFixed(1) + '%' : '—'], ['Best recovery', c['record:efficiency'] ? (c['record:efficiency'] * 100).toFixed(1) + '%' : '—'],
    ['Ground surveyed', `${known.cellsKnown} cells (${(known.cellsKnown / known.cellsTotal * 100).toFixed(1)}%)`], ['Samples taken', fmt(c['survey:samples'] || 0)], ['Rich ground found', fmt(known.richCells) + ' cells'],
    ['Distance walked', fmtUnit((c.distance || 0) / 1000, 'km')], ['Revenue', e.wallet.format(c.revenue || 0)], ['Spent', e.wallet.format(e.wallet.totalSpent)],
    ['Crews and machines', fmt(e.automation.count())], ['Delivered by machines', fmtUnit(c['automation:delivered'] || 0, 'kg')],
    ['Discoveries investigated', fmt([...e.discoveries.defs.keys()].filter(id => e.discoveries.stateIndex(id) >= 4).length)], ['Mysteries resolved', `${e.narrative.resolved.size} of ${e.narrative.mysteries.size}`],
    ['Relics', fmt(e.inventories.storage.entries().filter(([r]) => C.get(r)?.category === 'artifact').reduce((s, [, q]) => s + q, 0))],
  ];
  const ms = e.objectives.list.filter(o => o.kind !== 'optional' && e.objectives.isComplete(o.id)).slice(-6).reverse();
  body.innerHTML = `<div class="gx-statgrid">${rows.map(([a, b]) => `<div>${esc(a)}<b>${esc(b)}</b></div>`).join('')}</div>
    <h3 style="margin:14px 0 6px">Milestones</h3>${ms.map(o => `<div class="gx-myst solved"><b>${esc(o.title)}</b> ✓<p style="margin:2px 0 0">${esc(o.description || '')}</p></div>`).join('') || '<p>None yet.</p>'}`;
}
const CSS = `
.gf-pan{position:fixed;left:50%;bottom:120px;transform:translateX(-50%) scale(.9);opacity:0;transition:opacity .25s,transform .25s;pointer-events:none;z-index:6;filter:drop-shadow(0 6px 14px rgba(0,0,0,.45))}
.gf-pan.on{opacity:1;transform:translateX(-50%) scale(1)}
.gf-card{position:fixed;right:16px;top:50%;transform:translateY(-50%) translateX(30px);opacity:0;transition:opacity .25s,transform .25s;pointer-events:none;z-index:6;max-width:300px;background:var(--gx-card);color:var(--gx-card-ink);border:2px solid var(--gx-line);border-radius:12px;padding:10px 14px;font:600 14px/1.35 var(--gx-font),sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35)}
.gf-card.on{opacity:1;transform:translateY(-50%)}
.gf-card-h{font:20px var(--gx-display),serif;display:flex;align-items:center;gap:8px;margin-bottom:4px}
.gf-card-h small{font:600 12px var(--gx-font),sans-serif;opacity:.7}
.gf-card .sw{width:16px;height:16px;border-radius:4px;border:1px solid rgba(0,0,0,.35)}
.gf-survey{display:grid;grid-template-columns:minmax(0,520px) 1fr;gap:16px;align-items:start}
.gf-survey canvas{width:100%;border-radius:10px;border:2px solid var(--gx-line)}
.gf-legend{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:13px}.gf-legend i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:5px;vertical-align:-1px;border:1px solid rgba(0,0,0,.3)}
@media (max-width:760px){.gf-survey{grid-template-columns:1fr}.gf-pan{bottom:250px}.gf-card{top:auto;bottom:320px;right:8px}}
`;

export function register({ registries }) {
  registries.systems.register('survey', Survey);
  registries.systems.register('ledger', Ledger);
  registries.behaviors.register('survey', surveyBehavior);
  registries.ui.register('gold-fever', { install: installUi });
}
