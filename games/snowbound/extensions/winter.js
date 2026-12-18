// Snowbound: the weather, the road contracts, throwing snow, and the machines that plow.
//
//   weather    a deterministic run of weather phases (clear, flurries, snow, heavy snow, storm,
//              thaw) worked out from the seed and the phase number alone, so nothing random has
//              to be saved. Snow is added to the world with world.accrete (every kilogram that
//              falls is counted), traffic packs unsalted road snow, and a thaw followed by a
//              freeze glazes the roads with ice. The storms get worse as the winter goes on.
//   contracts  each signed road pays for every kilogram of snow that leaves it, measured as a
//              mass balance (what was there + what fell - what is there now), so shovels, plows,
//              loaders and anything else are paid the same way and snow thrown back onto a road
//              is a debt worked off before pay resumes. An open road (openFraction of it clear) also
//              earns a bonus by the minute. Salt cuts the snowfall on a road and stops packing.
//   throwing   tools with a throwDistance throw what they clear off the road instead of into the
//              player's sled; machines with a `plow` block do the same.
//
// Everything here is simulation (it runs in Node for the tests and the economy simulator); the
// interface lives in ui.js.

import { fbm } from '../../../engine/core/Random.js';
import { onPath, pointAt, roadAt } from './town.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const h32 = (a, b) => { let h = (a | 0) ^ Math.imul(b | 0, 0x9e3779b1); h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const SNOW = ['fresh-snow', 'packed-snow', 'road-ice', 'firn'];

// ---------------------------------------------------------------- weather
export class Weather {
  constructor(e, cfg) {
    this.e = e; this.cfg = cfg; this.k = 0; this.t = 0; this.total = 0; this.acc = 0;
    const w = e.world, N = w.N;
    // where snow settles: drifts, and more of it higher up
    this.f = new Float32Array(w.NV);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -w.HALF + i * w.CELL, z = -w.HALF + j * w.CELL; this.f[j * N + i] = (0.75 + 0.5 * fbm(x / 30, z / 30, 2, w.seed + 101)) * (1 + Math.max(0, w.bed[j * N + i]) / 110); }
  }
  // the phase plan: pure function of seed and index
  phase(k) {
    const c = this.cfg, seed = this.e.world.seed, pat = c.pattern, h = h32(seed, k * 7 + 1), h2 = h32(seed, k * 7 + 2), h3 = h32(seed + 5, k);
    let id = pat[k % pat.length];
    if (k < (c.calmPhases ?? 2)) id = k === 0 ? 'clear' : 'flurries';
    else if (id === 'snow' && h3 < 0.25) id = 'heavy';
    else if (id === 'heavy' && h3 < 0.3 + Math.min(0.4, k / 120)) id = 'storm';
    const P = c.phases[id], dur = P.dur[0] + (P.dur[1] - P.dur[0]) * h;
    return { k, id, label: P.label, rate: P.rate * (0.8 + 0.4 * h2), dur, wind: P.wind ?? (P.rate > 1.5 ? 1 : P.rate > 0.5 ? 0.45 : 0.15), thaw: !!P.thaw };
  }
  get now() { return this.phase(this.k); }
  // how much the storms have grown (and whether the story has calmed them)
  intensity() {
    const c = this.cfg, e = this.e;
    if (c.quietFlag && e.flags[c.quietFlag]) return c.quietFactor ?? 0.5;
    return 1 + Math.min(c.growth?.max ?? 1, (e.time / 3600) * (c.growth?.perHour ?? 0));
  }
  rate() { const p = this.now; return p.rate * (p.rate > 0 ? this.intensity() : 0); }   // cm per minute
  forecast(n) { const out = []; let t = this.now.dur - this.t; for (let i = 1; i <= n; i++) { const p = this.phase(this.k + i); out.push({ ...p, in: t }); t += p.dur; } return out; }
  newGame() { this.k = 0; this.t = 0; this.total = 0; }
  update(dt) {
    const e = this.e, w = e.world, C = e.systems.contracts;
    this.t += dt;
    while (this.t >= this.now.dur) {
      this.t -= this.now.dur;
      if (this.now.thaw) this.freeze();
      this.k++; e.events.emit('weather:phase', this.now);
    }
    this.acc += dt; const tick = this.cfg.tick ?? 1; if (this.acc < tick) return; const T = this.acc; this.acc = 0;
    const cm = this.rate(); if (cm > 0) {
      const per = cm / 100 / 60 * T * w.K, f = this.f, salt = C ? C.saltFactorAt.bind(C) : null;
      const put = w.accrete(this.cfg.material || 'fresh-snow', (idx) => per * f[idx] * (salt ? salt(idx) : 1), C ? (idx, a) => C.fell(idx, a) : null);
      this.total += put; e.count('snowfall', put);
    }
    if (C) C.pack(T, this.now);
  }
  // a thaw ends with a hard freeze: slush on unsalted roads turns to ice
  freeze() { const C = this.e.systems.contracts; if (C) C.glaze(this.cfg.ice?.max ?? 0.03); }
  serialize() { return { k: this.k, t: this.t, total: this.total }; }
  restore(s) { if (!s) return; this.k = s.k | 0; this.t = s.t || 0; this.total = s.total || 0; }
}

// ---------------------------------------------------------------- contracts
export class Contracts {
  constructor(e, cfg) {
    this.e = e; this.cfg = cfg; this.mode = 'throw'; this.acc = 0;
    const w = e.world, N = w.N, town = w.town;
    this.of = new Int16Array(w.NV).fill(-1);
    this.list = cfg.contracts.map((d, ci) => {
      const road = town.roads.find(r => r.id === d.road); if (!road) throw new Error(`Contract road "${d.road}" is not in the town layout`);
      const verts = [];
      for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
        const idx = j * N + i; if (this.of[idx] >= 0) continue;
        const x = -w.HALF + i * w.CELL, z = -w.HALF + j * w.CELL, o = onPath(road.path, x, z);
        if (o.d <= road.width / 2 + 0.3) { verts.push(idx); this.of[idx] = ci; }
      }
      return { id: d.id, def: d, road, verts: Int32Array.from(verts), active: false, mass: 0, fallen: 0, owed: 0, debt: 0, paid: 0, removed: 0, bonusPaid: 0, open: 0, clear: 0, ice: 0, saltedUntil: -1, everOpen: false };
    });
    this.byId = new Map(this.list.map(c => [c.id, c]));
    this.M = Object.fromEntries(SNOW.map(r => [r, w.strata.index.get(r)]));
    // throwing: tools with a throw distance put what they clear beside the road
    e.events.on('world:extracted', ev => { if (ev.actor === 'player') this.onPlayerDig(ev); });
    // machines and the bot prefer snow where it pays (see automation.json "banks")
    e.hooks.targetWeight = (x, z, t) => this.weight(x, z, t);
  }
  isActive(c) { const d = c.def; return !!(d.start || (d.tech && this.e.tech.has(d.tech)) || (d.flag && this.e.flags[d.flag])); }
  massOf(c) { const s = this.e.world.sand; let m = 0; for (const i of c.verts) m += s[i]; return m; }
  depth(idx) { return this.e.world.sand[idx] / this.e.world.K; }
  topIs(idx, r) { const t = this.e.world.strata.top(idx); return t && t.resource === r; }
  isClear(idx) { return this.depth(idx) < this.cfg.clearDepth && !this.topIs(idx, 'road-ice'); }
  salted(c) { return c.saltedUntil > this.e.time; }
  saltFactorAt(idx) { const ci = this.of[idx]; return ci >= 0 && this.salted(this.list[ci]) ? (this.cfg.salt?.factor ?? 0.35) : 1; }
  fell(idx, a) { const ci = this.of[idx]; if (ci >= 0) this.list[ci].fallen += a; }
  pay() { return this.e.stats.get('contractPay') || 1; }
  newGame() { for (const c of this.list) { c.active = false; } }
  update(dt) {
    const e = this.e; this.acc += dt; if (this.acc < 0.25) return; const T = this.acc; this.acc = 0;
    const storm = (this.cfg.stormPhases || []).includes(e.systems.weather?.now.id);
    let townOpen = true, anyTown = false;
    for (const c of this.list) {
      if (!c.active) { if (this.isActive(c)) { c.active = true; c.mass = this.massOf(c); c.fallen = 0; e.events.emit('contract:signed', c); } if (c.def.town) { townOpen = false; anyTown = true; } continue; }
      const m = this.massOf(c), removed = c.mass + c.fallen - m; c.mass = m; c.fallen = 0;
      if (removed > 0) {
        // snow thrown back on a road is owed first
        const net = Math.max(0, removed - c.debt); c.debt = Math.max(0, c.debt - removed);
        if (net > 0) { c.removed += net; c.owed += net * c.def.rate * this.pay(); e.count('snow:cleared', net); e.count(`cleared:${c.id}`, net); }
      } else if (removed < 0) c.debt += -removed;
      let clear = 0, ice = 0; for (const i of c.verts) { if (this.isClear(i)) clear++; if (this.topIs(i, 'road-ice')) ice++; }
      c.clear = clear / c.verts.length; c.ice = ice / c.verts.length;
      const open = c.clear >= this.cfg.openFraction;
      if (open) { c.open += T; c.owed += (c.def.bonus || 0) / 60 * T * this.pay(); c.bonusPaid += (c.def.bonus || 0) / 60 * T * this.pay(); e.count(`open:${c.id}`, T); if (!c.everOpen) { c.everOpen = true; e.count('roads:opened', 1); e.events.emit('contract:open', c); } }
      if (c.def.town) { anyTown = true; if (!open) townOpen = false; }
      if (c.owed >= 0.01) { e.wallet.earn(c.owed, 'contracts'); e.count('contracts:earned', c.owed); c.paid += c.owed; c.owed = 0; }
    }
    if (anyTown && townOpen) { e.count('town:open', T); if (storm) e.count('town:open-in-storm', T); }
  }
  // traffic packs unsalted road snow; deep snow packs from the bottom
  pack(T, phase) {
    const st = this.e.world.strata, K = this.e.world.K, P = this.cfg.pack || {}, th = (P.threshold ?? 0.08) * K, rate = (P.rate ?? 0.003) * T;
    if (phase.thaw) return;
    for (const c of this.list) {
      if (!c.active || this.salted(c)) continue;
      for (const idx of c.verts) { const t = st.top(idx); if (!t || t.resource !== 'fresh-snow' || t.amount <= th) continue; st.convert(idx, this.M['fresh-snow'], this.M['packed-snow'], (t.amount - th) * rate); }
    }
  }
  glaze(max) {
    const st = this.e.world.strata, K = this.e.world.K; let n = 0;
    for (const c of this.list) {
      if (!c.active || this.salted(c)) continue;
      for (const idx of c.verts) { const t = st.top(idx); if (t && t.resource === 'packed-snow') n += st.convert(idx, this.M['packed-snow'], this.M['road-ice'], max * K, true); }
    }
    if (n > 0) { this.e.count('ice:formed', n); this.e.world.touch(0, this.e.world.N - 1, 0, this.e.world.N - 1); this.e.events.emit('weather:glaze', n); }
  }
  // salt the contract at a point (the player's action, or a sander truck); returns the cost or a reason
  saltAt(x, z, payer = 'player') {
    const e = this.e, ci = this.of[e.world.vertexAt(x, z)];
    const c = ci >= 0 ? this.list[ci] : this.nearestContract(x, z, 10);
    if (!c) return { reason: 'Stand on a road you have a contract for' };
    if (!c.active) return { reason: `${c.def.name} is not under contract` };
    return this.salt(c, payer);
  }
  saltCost(c) { return Math.round((this.cfg.salt?.cost ?? 0.4) * c.verts.length * (this.e.stats.get('saltCost') || 1) * 100) / 100; }
  salt(c, payer = 'player') {
    const e = this.e, cost = this.saltCost(c);
    if (e.wallet.balance < cost) return { reason: `Salt for ${c.def.name} costs ${e.wallet.format(cost)}` };
    e.wallet.spend(cost, 'salt'); c.saltedUntil = Math.max(c.saltedUntil, e.time) + (e.stats.get('saltDuration') || 180);
    e.count('salt:spread', 1); e.count(`salt:${payer}`, 1); e.events.emit('contract:salted', { contract: c, payer, cost });
    return { cost, contract: c };
  }
  nearestContract(x, z, within = Infinity) { let best = null, bd = within; for (const c of this.list) { const o = onPath(c.road.path, x, z); if (o.d - c.road.width / 2 < bd) { bd = o.d - c.road.width / 2; best = c; } } return best; }
  contractAt(x, z) { const ci = this.of[this.e.world.vertexAt(x, z)]; return ci >= 0 ? this.list[ci] : null; }

  // ---- throwing
  onPlayerDig(ev) {
    const e = this.e, D = e.stats.get('throwDistance') || 0;
    if (this.mode !== 'throw' || D <= 0) return;
    const take = {}; for (const [r, q] of Object.entries(ev.removed)) if (SNOW.includes(r) && q > 0) take[r] = e.inventories.carried.remove(r, q);
    const p = e.player.position, yaw = e.player.yaw || 0;
    this.throwSnow(ev.point, take, D, [Math.cos(yaw), -Math.sin(yaw)], [p[0], p[2]]);
  }
  // put cleared snow off the road: across the nearer edge if the point is on a road, otherwise
  // `dir` (the thrower's right) by D metres; lands on the nearest vertex outside every contract
  throwSnow(point, removed, D, dir = [1, 0], from = null) {
    const e = this.e, w = e.world, x = point[0], z = point[2];
    let lx = x + dir[0] * D, lz = z + dir[1] * D, out = dir;
    const r = roadAt(w, x, z, 1.5);
    if (r) {
      const o = r.o, nx = -o.dir[1], nz = o.dir[0], [cx, cz] = pointAt(r.road.path, o.s), off = (x - cx) * nx + (z - cz) * nz;
      let side = off >= 0 ? 1 : -1;
      // throw away from the thrower when they stand on the centre line
      if (Math.abs(off) < 0.8 && from) side = ((from[0] - cx) * nx + (from[1] - cz) * nz) > 0 ? -1 : 1;
      const dist = Math.max(r.road.width / 2 + w.CELL * 0.75, Math.abs(off) + D);
      for (const s of [side, -side]) { const ax = cx + nx * s * dist, az = cz + nz * s * dist; if (this.of[w.vertexAt(ax, az)] < 0 || s === -side) { lx = ax; lz = az; out = [nx * s, nz * s]; if (this.of[w.vertexAt(ax, az)] < 0) break; } }
    }
    lx = clamp(lx, -w.HALF + 2 * w.CELL, w.HALF - 2 * w.CELL); lz = clamp(lz, -w.HALF + 2 * w.CELL, w.HALF - 2 * w.CELL);
    // a berm: the landing vertex and the one beyond it, outside every contract if possible
    let idx = w.vertexAt(lx, lz);
    for (let k = 0; k < 4 && this.of[idx] >= 0; k++) { lx += out[0] * w.CELL; lz += out[1] * w.CELL; idx = w.vertexAt(clamp(lx, -w.HALF + 2 * w.CELL, w.HALF - 2 * w.CELL), clamp(lz, -w.HALF + 2 * w.CELL, w.HALF - 2 * w.CELL)); }
    // still on a road (a junction, a corner) or on a dig site: the nearest vertex off both, ring by ring
    const keep = this.keepClear(); if (this.of[idx] >= 0 || keep.has(idx)) idx = this.offRoad(idx, out, keep);
    lx = -w.HALF + (idx % w.N) * w.CELL; lz = -w.HALF + ((idx / w.N) | 0) * w.CELL;
    const idx2 = w.vertexAt(clamp(lx + out[0] * w.CELL, -w.HALF + 2 * w.CELL, w.HALF - 2 * w.CELL), clamp(lz + out[1] * w.CELL, -w.HALF + 2 * w.CELL, w.HALF - 2 * w.CELL));
    // thrown snow lands loose, whatever it was on the road (packed snow and chipped ice break up)
    const loose = this.cfg.looseMaterial || 'fresh-snow'; let q = 0; for (const v of Object.values(removed)) if (v > 0) q += v;
    if (!(q > 0)) return [lx, lz];
    const d1 = w.depositAt(idx, { [loose]: q * 0.6 }), d2 = w.depositAt(this.of[idx2] >= 0 || keep.has(idx2) ? idx : idx2, { [loose]: q * 0.4 });
    let left = q - (d1[loose] || 0) - (d2[loose] || 0);
    // a full stack refuses snow: try further out, and only as a last resort put it back
    for (let k = 1; k <= 3 && left > 1e-9; k++) { const j = this.offRoad(w.vertexAt(clamp(lx + out[0] * w.CELL * (k + 1), -w.HALF + 2 * w.CELL, w.HALF - 2 * w.CELL), clamp(lz + out[1] * w.CELL * (k + 1), -w.HALF + 2 * w.CELL, w.HALF - 2 * w.CELL)), out, keep); if (this.of[j] >= 0 || keep.has(j)) continue; left -= w.depositAt(j, { [loose]: left })[loose] || 0; }
    if (left > 1e-9) w.deposit(point, { [loose]: left });
    return [lx, lz];
  }

  // where thrown snow must not land: contract roads, and discovery sites still being dug out
  // (snow thrown back on a buried car would undo the digging)
  keepClear() {
    const D = this.e.discoveries, set = new Set();
    for (const d of D.list()) { if (d.complete || d.index >= 2) continue; const s = D.site(d.id); if (s?.vertices) for (const i of s.vertices) set.add(i); }
    return set;
  }
  offRoad(idx, out = [1, 0], keep = this._keep || (this._keep = new Set())) {
    const bad = k => this.of[k] >= 0 || keep.has(k);
    if (!bad(idx)) return idx;
    const w = this.e.world, N = w.N, i0 = idx % N, j0 = (idx / N) | 0;
    for (let r = 1; r <= 8; r++) {
      let best = -1, bs = Infinity;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const i = i0 + di, j = j0 + dj; if (i < 2 || j < 2 || i > N - 3 || j > N - 3) continue;
        const k = j * N + i; if (bad(k)) continue;
        const s = Math.hypot(di, dj) - 0.5 * (di * out[0] + dj * out[1]) / r; if (s < bs) { bs = s; best = k; }
      }
      if (best >= 0) return best;
    }
    return idx;
  }

  // ---- what machines and the bot prefer: deep snow on roads that pay; banks for loaders
  weight(x, z, t) {
    const w = this.e.world, idx = w.vertexAt(x, z), ci = this.of[idx];
    if (t?.harvest === 'ice') { const L = w.town.lake; return L && Math.hypot(x - L.x, z - L.z) < L.r - 2 ? 1 : 0; }
    if (t?.banks || !t) {
      if (ci >= 0) return 0.02;
      const r = roadAt(w, x, z, 14); return r ? Math.max(0.05, Math.min(3, this.depth(idx))) : 0.01;
    }
    return ci >= 0 && this.list[ci].active ? Math.max(0.05, this.depth(idx)) : 0.01;
  }

  // ---- what the simulator needs to play this game (see docs/BALANCE.md)
  get simulator() {
    const self = this;
    return {
      // clear the snowiest paying road near you for a minute, throwing it aside, then come back
      trip(sim) {
        const e = self.e, w = e.world; if (!(e.stats.get('throwDistance') > 0)) { self.mode = 'load'; return undefined; }
        // every few trips the default outing digs out a discovery site (thrown aside, so no load)
        if ((sim.trips || 0) % (sim.strategy === 'exploration-first' ? 2 : 4) === 0) {
          let t = sim.siteTarget();
          if (t) {
            self.mode = 'throw'; const start = e.time;
            while (t && e.time - start < 100) {
              sim.travel(sim.surface(t.point)); sim.interactNearby(); let got = 0;
              for (let i = 0; i < 8; i++) { const r = e.playerExtract({ point: t.point, entityId: t.entityId ?? null }); got += r.total || 0; if (!(r.total > 0)) break; }
              sim.advance(e.actionInterval() * 8 / sim.A.actionEfficiency); sim.interactNearby();
              if (!(got > 0)) break; t = sim.siteTarget();
            }
            sim.travel(sim.home); return true;
          }
        }
        const caps = e.playerCapabilities(), here = e.player.position;
        const pick = (near, within = Infinity) => {
          let best = null, bs = 0;
          for (const c of self.list) {
            if (!c.active) continue; const rate = c.def.rate * (1 + (c.def.bonus || 0) / 30) * (1 + 6 * c.clear * c.clear);   // finish a road that is nearly open
            for (const idx of c.verts) {
              const ex = w.sand[idx] - self.cfg.clearDepth * w.K * 0.5; if (ex <= 0) continue;
              const x = -w.HALF + (idx % w.N) * w.CELL, z = -w.HALF + ((idx / w.N) | 0) * w.CELL, d = Math.hypot(x - near[0], z - near[2]); if (d > within) continue;
              if (!(w.strata.accessible(idx, caps, null).amount > 0)) continue;
              const ci = self.of[idx], N = w.N, inner = ((self.of[idx - 1] === ci) + (self.of[idx + 1] === ci) + (self.of[idx - N] === ci) + (self.of[idx + N] === ci)) / 4;
              const s = Math.min(ex, 400) * rate * inner * inner / (1 + d / 40); if (s > bs) { bs = s; best = { idx, point: [x, 0, z] }; }
            }
          }
          return best;
        };
        let tgt = pick(here);
        if (!tgt) {
          // nothing to clear: every other outing, drive the length of a road you look after (that
          // is how you notice what is under the drifts beside it); otherwise haul snow to sell
          self.idle = (self.idle || 0) + 1;
          const roads = self.list.filter(c => c.active);
          if (self.idle % 2 === 1 && roads.length) {
            const c = roads[(self.idle >> 1) % roads.length], pts = c.road.path;
            for (const q of [pts[0], ...pts.slice(1)]) sim.travel(sim.surface([q[0], 0, q[1]]));
            sim.advance(2); sim.interactNearby(); sim.travel(sim.home); return true;
          }
          self.mode = 'load'; return undefined;
        }
        self.mode = 'throw';
        // a salted road packs no snow and takes less of it: salt the worst road before a storm
        if (e.flags['ability:salt']) {
          const c = self.list[self.of[tgt.idx]], soon = e.systems.weather?.forecast(1)[0];
          if (c && !self.salted(c) && soon && soon.rate > 0.6 && e.wallet.balance > self.saltCost(c) * 12) self.salt(c, 'player');
        }
        const start = e.time; sim.travel(sim.surface(tgt.point)); let actions = 0;
        while (tgt && e.time - start < 75) {
          let got = 0;
          for (let i = 0; i < 6; i++) { const r = e.playerExtract({ point: tgt.point }); actions++; got += r.total || 0; if (!(r.total > 0)) break; }
          sim.advance(e.actionInterval() * 6 / sim.A.actionEfficiency);
          if (!(got > 0) || w.sand[tgt.idx] < self.cfg.clearDepth * w.K * 0.5) { const n = pick(tgt.point, 18); if (!n) break; if (n.idx !== tgt.idx) sim.travel(sim.surface(n.point)); tgt = n; }
        }
        sim.extractActions = (sim.extractActions || 0) + actions;
        sim.travel(sim.home);
        return true;
      },
      // contract income at the clearing capacity the player and machines have now (or would have)
      income(sim, { node, agents }) {
        const e = self.e, w = e.world, Wx = e.systems.weather; if (!Wx) return 0;
        let cap = 0;
        if (e.stats.get('throwDistance') > 0) cap += e.stats.get('extractionAmount') / Math.max(0.05, e.stats.get('extractionInterval')) * 0.35;
        for (const [id, t] of e.automation.types) { if (!t.plow) continue; const n = e.automation.count(id) + (agents?.[id] || 0); cap += n * t.plow.amount / t.plow.interval * 0.45 * e.stats.get('agentYield') * e.stats.get('agentRate'); }
        const signing = node ? self.list.find(c => c.def.tech === node.id) : null;
        const avg = (Wx.cfg.averageRate ?? 0.5) * Wx.intensity() / 100 / 60 * w.K;   // kg per vertex per second
        const roads = self.list.filter(c => c.active || c === signing).map(c => ({ c, supply: c.verts.length * avg * (self.salted(c) ? 0.35 : 1) })).sort((a, b) => b.c.def.rate - a.c.def.rate);
        let inc = 0;
        for (const { c, supply } of roads) { const take = Math.min(supply, cap); cap -= take; inc += take * c.def.rate * self.pay(); if (take >= supply * 0.95) inc += (c.def.bonus || 0) / 60 * self.pay(); }
        return inc;
      },
      report() { return { contracts: self.list.map(c => ({ id: c.id, active: c.active, paid: Math.round(c.paid), cleared: Math.round(c.removed), openMinutes: Math.round(c.open / 60) })) }; },
    };
  }
  serialize() { return { mode: this.mode, c: this.list.map(c => [c.id, c.active ? 1 : 0, c.mass, c.fallen, c.owed, c.debt, c.paid, c.removed, c.open, c.saltedUntil, c.everOpen ? 1 : 0, c.bonusPaid]) }; }
  restore(s) {
    if (!s) return; this.mode = s.mode || 'throw';
    for (const [id, act, mass, fallen, owed, debt, paid, removed, open, salt, ever, bonus] of s.c || []) {
      const c = this.byId.get(id); if (!c) continue;
      Object.assign(c, { active: !!act, mass, fallen, owed, debt, paid, removed, open, saltedUntil: salt, everOpen: !!ever, bonusPaid: bonus || 0 });
    }
  }
}

// ---------------------------------------------------------------- machines
// plows (and the hired kids with shovels) clear the snowiest active road they can, throwing
// the snow aside; they run on fuel and go back to the garage to fill up
export const plowBehavior = {
  step(a, t, dt, auto) {
    const e = auto.e, C = e.systems.contracts, w = e.world, P = t.plow; if (!C) return;
    const caps = k => (t.capabilities?.[k] ?? 0), home = auto.homePos(t);
    const speedK = e.stats.get('agentRate') || 1, yieldK = e.stats.get('agentYield') || 1;
    for (let guard = 0; guard < 6 && dt > 1e-6; guard++) {
      if (t.energy && a.state !== 'recharge' && a.state !== 'return' && a.energy < t.energy.capacity * 0.12) a.state = 'return';
      switch (a.state) {
        case 'idle': {
          a.timer -= dt; if (a.timer > 0) return; a.timer = 0;
          a.target = pickPlowTarget(a, auto, C, caps, a.pos, Infinity);
          if (!a.target) { a.timer = 3; return; }
          a.state = 'travel'; break;
        }
        case 'travel': { const m = auto.moveTo(a, t, a.target.point, dt); dt -= m.used; if (t.energy) a.energy = Math.max(0, a.energy - t.energy.drain * m.used * 0.5); if (m.arrived) { a.state = 'collect'; a.timer = 0; } else return; break; }
        case 'collect': {
          a.timer += dt * speedK; dt = 0;
          if (t.energy) a.energy = Math.max(0, a.energy - t.energy.drain * 0.016);
          while (a.timer >= P.interval) {
            a.timer -= P.interval;
            const res = w.extract({ point: a.target.point, amount: P.amount * yieldK, radius: P.radius ?? 1.2, limit: { quantity: Infinity, mass: Infinity, volume: Infinity }, capabilities: caps, actor: 'agent' });
            let got = 0; for (const q of Object.values(res.removed)) got += q;
            if (got > 0) { C.throwSnow(a.target.point, res.removed, P.throw ?? 3, [1, 0], [a.pos[0], a.pos[2]]); a.delivered += got; auto.totals.delivered += got; e.count('automation:delivered', got); e.count('plowed', got); }
            if (!(got > 0) || w.sand[a.target.idx] < C.cfg.clearDepth * w.K * 0.5) {
              const n = pickPlowTarget(a, auto, C, caps, a.target.point, 16);
              if (!n) { a.target = null; a.state = 'idle'; a.timer = 0.5; return; }
              a.target = n; a.state = 'travel'; return;
            }
          }
          return;
        }
        case 'return': { const m = auto.moveTo(a, t, home, dt); dt -= m.used; if (m.arrived) a.state = t.energy ? 'recharge' : 'idle'; else return; break; }
        case 'recharge': { a.energy = Math.min(t.energy.capacity, a.energy + t.energy.recharge * dt); dt = 0; if (a.energy >= t.energy.capacity) a.state = 'idle'; return; }
        default: a.state = 'idle';
      }
    }
  },
};
function pickPlowTarget(a, auto, C, caps, near, within) {
  const w = auto.e.world, taken = auto.agents.filter(b => b !== a && b.target?.idx != null).map(b => b.target.point);
  let best = null, bs = 0;
  for (const c of C.list) {
    if (!c.active) continue;
    for (const idx of c.verts) {
      const ex = w.sand[idx] - C.cfg.clearDepth * w.K * 0.5; if (ex <= 0) continue;
      const x = -w.HALF + (idx % w.N) * w.CELL, z = -w.HALF + ((idx / w.N) | 0) * w.CELL, d = Math.hypot(x - near[0], z - near[2]); if (d > within) continue;
      if (taken.some(p => Math.hypot(p[0] - x, p[2] - z) < 7)) continue;
      if (!(w.strata.accessible(idx, caps, null).amount > 0)) continue;
      const s = Math.min(ex, 600) * c.def.rate * (1 + (c.def.bonus || 0) / 30) / (1 + d / 60); if (s > bs) { bs = s; best = { idx, point: [x, 0, z] }; }
    }
  }
  return best;
}
// sander trucks keep the roads salted, paying for the salt out of your account
export const sanderBehavior = {
  step(a, t, dt, auto) {
    const e = auto.e, C = e.systems.contracts; if (!C) return;
    for (let guard = 0; guard < 4 && dt > 1e-6; guard++) {
      switch (a.state) {
        case 'idle': {
          a.timer -= dt; if (a.timer > 0) return;
          const due = C.list.filter(c => c.active && c.saltedUntil < e.time + 20 && e.wallet.balance > C.saltCost(c) * (t.sander?.reserve ?? 4)).sort((p, q) => p.saltedUntil - q.saltedUntil)[0];
          if (!due) { a.timer = 4; return; }
          const [x, z] = pointAt(due.road.path, due.road.path.total / 2); a.target = { contract: due.id, point: [x, 0, z] }; a.state = 'travel'; break;
        }
        case 'travel': { const m = auto.moveTo(a, t, a.target.point, dt); dt -= m.used; if (m.arrived) { a.state = 'collect'; a.timer = 0; } else return; break; }
        case 'collect': { a.timer += dt; dt = 0; if (a.timer >= (t.sander?.time ?? 4)) { const c = C.byId.get(a.target.contract); if (c) { const r = C.salt(c, 'sander'); if (r.cost) a.delivered += 1; } a.state = 'idle'; a.timer = 1; a.target = null; } return; }
        default: a.state = 'idle';
      }
    }
  },
};

export function register({ registries }) {
  registries.systems.register('weather', Weather);
  registries.systems.register('contracts', Contracts);
  registries.behaviors.register('plow', plowBehavior);
  registries.behaviors.register('sander', sanderBehavior);
}
