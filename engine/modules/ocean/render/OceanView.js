// World view of an ocean game (both quality tiers): hands the sea state to the renderer, then
// draws terrain, scattered life, wrecks and the boat, the water, and suspended matter.
// Reads the simulation; never changes it.

import { M4, basis } from '../../../rendering/Geometry.js';
import { SceneCommon } from '../../../rendering/SceneCommon.js';
import { OceanTerrain } from './OceanTerrain.js';
import { CHUNK } from '../sim/OceanWorld.js';
import { hash2 } from '../../../core/Random.js';
import { daylight } from './WaterOptics.js';
import { drawChart } from '../Chart.js';

const SNOW = 420, BUBBLES = 160, GLOW = 220, CELL = 6.4;

export class OceanView {
  constructor(game) {
    this.g = game; this.e = game.engine; this.r = game.renderer; this.assets = game.assets;
    this.pres = this.e.def.presentation || {};
    this.common = new SceneCommon(game, { anchor: b => [b.position[0], b.position[1] ?? this.e.world.surfaceHeight(b.position[0], b.position[2]), b.position[2]] });
    this.terrain = new OceanTerrain(this.r, this.e.world);
    this.scatter = new Map(); this.scatterVersion = this.e.world.version;
    this.ptBuf = this.r.buffer(); this.pts = new Float32Array((SNOW + BUBBLES + GLOW) * 8);
    this.bubbles = []; this.boat = null; this.time = 0; this.rippleT = 0; this.lastMode = null; this.breathT = 0;
    this.chart = null;
    this.update(0);
  }
  get x() { return this.e.systems.expedition; }
  get sea() { return this.e.systems.sea; }
  state() {
    const sea = this.sea, w = sea.waves, look = sea.look(), s = sea.state;
    const sub = this.x.mode === 'sub', power = (this.e.stats.get('lampPower') || 1) * (sub ? 2.4 : 1), lamp = this.g.controller?.lamp || sub ? [6 * power, 6.4 * power, 6.8 * power] : [0, 0, 0];
    return {
      time: this.e.time, hour: sea.hour(), spectrum: sea.spectrum(s.cur, s.windB), weatherKey: s.cur + '|' + Math.round(s.windB),
      chop: look.chop, foam: look.foam, cloud: look.cloud, wind: look.wind, lamp, lampReach: sub ? 3 : 1,
      islands: this.e.world.def.islands, modes: w.a.modes,
      heightAt: (x, z) => sea.height(x, z),
      upAt: (x, z) => { const h = sea.height(x, z), nx = h - sea.height(x + 1, z), nz = h - sea.height(x, z + 1), l = Math.hypot(nx, 1, nz); return [nx / l, 1 / l, nz / l]; },
    };
  }
  // where the drawn boat is: its float pose from the water, or the simulation's height
  boatMatrix() {
    const B = this.x.boat, spec = this.x.spec, p = this.r.floats.get('boat');
    const h = p ? p.height : this.sea.height(B.x, B.z), up = p ? [p.up[0] * 0.8, p.up[1], p.up[2] * 0.8] : [0, 1, 0];
    return basis([-Math.sin(B.yaw), 0, -Math.cos(B.yaw)], up, [B.x, h, B.z]);
  }
  deckPoint(lx, lz, eye) {
    const m = this.boatMatrix(), y = this.x.spec.deck;
    return [m[0] * lx + m[4] * y + m[8] * lz + m[12], m[1] * lx + m[5] * y + m[9] * lz + m[13] + eye, m[2] * lx + m[6] * y + m[10] * lz + m[14]];
  }
  update(dt) {
    this.time += dt;
    this.common.update(dt);
    const B = this.x.boat, spec = this.x.spec;
    this.r.setSea(this.state());
    this.r.floats.want('boat', B.x, B.z, spec.length, 0.9);
    // wakes and splashes
    this.rippleT -= dt;
    if (this.rippleT <= 0) {
      this.rippleT = 0.05;
      const sp = Math.abs(B.v);
      if (sp > 0.6) {
        const fx = -Math.sin(B.yaw), fz = -Math.cos(B.yaw), h = spec.length / 2;
        this.r.splash(B.x + fx * h, B.z + fz * h, Math.min(0.09, sp * 0.014), 1.1);
        this.r.splash(B.x - fx * h, B.z - fz * h, -Math.min(0.12, sp * 0.02), 1.3);
      }
      const d = this.x.diver;
      if (this.x.mode === 'swim' && this.x.depth() < 0.8 && Math.hypot(d.vx, d.vz) > 0.5) this.r.splash(d.x, d.z, 0.03, 0.6);
    }
    if (this.lastMode && this.lastMode !== this.x.mode && this.x.under) {
      const d = this.x.body; this.r.splash(d.x, d.z, -0.5, 1.2);
      this.g.audio.play('splash');
      for (let i = 0; i < 50; i++) this.bubble(d.x + (Math.random() - 0.5) * 1.6, d.y - Math.random() * 1.2, d.z + (Math.random() - 0.5) * 1.6);
    }
    this.lastMode = this.x.mode;
    // breathing
    if (this.x.mode === 'swim' && this.x.depth() > 0.8 && this.g.cam && (this.breathT -= dt) <= 0) {
      this.breathT = 3.4; const p = this.g.cam.pos, f = this.g.controller.forward;
      for (let i = 0; i < 14; i++) this.bubble(p[0] + f[0] * 0.5 + (Math.random() - 0.5) * 0.5, p[1] - 0.45 - Math.random() * 0.3, p[2] + f[2] * 0.5 + (Math.random() - 0.5) * 0.5);
    }
    for (const b of this.bubbles) { b.y += b.v * dt; b.x += Math.sin(this.time * 5 + b.p) * dt * 0.12; b.life -= dt; }
    this.bubbles = this.bubbles.filter(b => b.life > 0 && b.y < this.sea.height(b.x, b.z));
  }
  bubble(x, y, z) { if (this.bubbles.length < BUBBLES) this.bubbles.push({ x, y, z, v: 0.6 + Math.random() * 1.1, life: 5 + Math.random() * 4, p: Math.random() * 6.3, s: 0.02 + Math.random() * 0.05 }); }

  // plants, rocks and coral, placed from the seed in 32 m cells near the viewer
  cell(cx, cz) {
    const key = cx + ',' + cz; let list = this.scatter.get(key);
    if (list) return list;
    list = [];
    const w = this.e.world, b = w.bathymetry, seed = this.e.seed, size = 32;
    for (let j = 0; j < size / CELL; j++) for (let i = 0; i < size / CELL; i++) {
      const gx = cx * size / CELL + i, gz = cz * size / CELL + j;
      const r1 = hash2(gx, gz, seed + 1), r2 = hash2(gx, gz, seed + 2), r3 = hash2(gx, gz, seed + 3), r4 = hash2(gx, gz, seed + 4);
      const x = (gx + r1) * CELL, z = (gz + r2) * CELL, y = w.surfaceHeight(x, z);
      const slope = Math.hypot(w.surfaceHeight(x + 1, z) - y, w.surfaceHeight(x, z + 1) - y);
      if (w.structures.some(s => Math.hypot(s.x - x, s.z - z) < 13)) continue;
      const mat = b.material(x, z, y, slope);
      let id = null, scale = 0.7 + r4 * 0.8, sway = false;
      if (y > 2.4 && mat === 'grass') id = r3 < 0.3 ? 'palm' : r3 < 0.62 ? 'bush' : r3 < 0.68 ? 'rock' : null;
      else if (y > 0.4) id = r3 < 0.04 ? 'rock' : null;
      else if (mat === 'reef' && y < -2) id = r3 < 0.3 ? 'coral-branch' : r3 < 0.55 ? 'coral-dome' : r3 < 0.7 ? 'coral-fan' : null;
      else if (mat === 'seagrass' && y < -2.5) { id = r3 < 0.6 ? 'seagrass' : null; sway = true; }
      else if (mat === 'sand' && y < -8 && y > -28 && r3 < 0.22) { id = 'kelp'; sway = true; scale = Math.min(scale, (-y - 2) / 9); }
      else if (y < -1.5 && r3 > 0.76) id = r3 > 0.95 ? 'coral-dome' : r3 > 0.91 ? 'rock' : r3 > 0.88 ? 'coral-fan' : 'seagrass';
      if (!id || !this.assets.has(id)) continue;
      list.push({ id, x, z, y, sway, m: M4.chain(M4.T(x, y - 0.05, z), M4.RY(r4 * 6.283), M4.S(scale)) });
    }
    this.scatter.set(key, list);
    if (this.scatter.size > 400) this.scatter.delete(this.scatter.keys().next().value);
    return list;
  }
  // plants standing on dug or piled ground are placed again
  refreshScatter() {
    const w = this.e.world;
    if (w.version === this.scatterVersion) return;
    for (const key of w.changedSince(this.scatterVersion)) {
      const [cx, cz] = key.split(',').map(n => Number(n) * CHUNK);
      for (let i = Math.floor((cx - 1) / 32); i <= Math.floor((cx + CHUNK + 1) / 32); i++)
        for (let j = Math.floor((cz - 1) / 32); j <= Math.floor((cz + CHUNK + 1) / 32); j++) this.scatter.delete(i + ',' + j);
    }
    this.scatterVersion = w.version;
  }
  drawScatter(eye, fwd) {
    this.refreshScatter();
    const under = this.r.camDepth > 0, range = this.r.tier === 'lite' ? 55 : under ? 75 : 130, n = Math.ceil(range / 32);
    const ox = Math.floor(eye[0] / 32), oz = Math.floor(eye[2] / 32);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) for (const p of this.cell(ox + i, oz + j)) {
      const dx = p.x - eye[0], dz = p.z - eye[2], d2 = dx * dx + dz * dz;
      const far = p.y > 0 ? range * 2 : p.id === 'seagrass' ? 40 : range;
      if (d2 > far * far || (d2 > 100 && dx * fwd[0] + dz * fwd[2] < -4)) continue;
      this.assets.draw(p.id, p.m, { mode: p.sway && this.r.tier === 'full' ? 6 : 0 });
    }
  }
  drawFish(eye) {
    if (!this.assets.has('fish')) return;
    for (const [k, s] of this.e.world.structures.entries()) {
      if (Math.hypot(s.x - eye[0], s.z - eye[2]) > 70) continue;
      for (let i = 0; i < 34; i++) {
        const h = hash2(i, k, 7), a = this.time * (0.22 + 0.1 * hash2(i, k, 8)) + h * 6.283, rad = 4 + 9 * hash2(i, k, 9);
        const x = s.x + Math.cos(a) * rad, z = s.z + Math.sin(a) * rad * 0.7, y = s.y + 1.5 + 4.5 * hash2(i, k, 10) + Math.sin(this.time * 1.3 + i) * 0.25;
        // fish shy away from the viewer
        const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2], d = Math.hypot(dx, dy, dz), push = d < 4 ? (4 - d) / Math.max(d, 0.1) : 0;
        this.assets.draw('fish', M4.chain(M4.T(x + dx * push, y + dy * push, z + dz * push), M4.RY(Math.atan2(Math.sin(a), -Math.cos(a) * 0.7)), M4.RY(Math.sin(this.time * 9 + i) * 0.12), M4.S(0.7 + h * 0.7)));
      }
    }
  }
  // animals the life system places around the viewer; the glowing ones show in the dark
  drawLife(eye) {
    const life = this.e.systems.life; if (!life || this.r.camDepth < -1) return;
    const out = [], t = this.time;
    for (const a of life.near(eye[0], eye[1], eye[2], this.r.tier === 'lite' ? 34 : 55)) {
      const s = a.species;
      if (this.assets.has(s.asset)) {
        const flap = s.fixed ? 0 : Math.sin(t * (2 + (s.speed || 1) * 3) / Math.max(0.6, s.size) + a.seed * 20) * 0.1;
        this.assets.draw(s.asset, M4.chain(M4.T(a.x, a.y, a.z), M4.RY(a.heading + flap), M4.S(s.size * (0.85 + 0.3 * a.seed))));
      }
      if (s.glow && out.length < 90) out.push([a.x, a.y + 0.35 * s.size, a.z, 0.07 + 0.1 * s.size, ...s.glow, 0.55 + 0.45 * Math.sin(t * 2 + a.seed * 9)]);
    }
    this.lifeGlow = out;
  }
  // hired divers and robots at work, and the support ship over them
  drawFleet(eye) {
    const fleet = this.e.systems.fleet; if (!fleet) return;
    for (const a of fleet.agents) {
      const T = fleet.cfg.types[a.type];
      if (Math.hypot(a.x - eye[0], a.y - eye[1], a.z - eye[2]) > 130 || !this.assets.has(T.asset)) continue;
      // face the way it is heading
      const to = a.task && !a.task.home ? a.task : { x: fleet.stations[a.type]?.[0] ?? a.x, z: fleet.stations[a.type]?.[1] ?? a.z };
      this.assets.draw(T.asset, M4.chain(M4.T(a.x, a.y, a.z), M4.RY(Math.atan2(a.x - to.x, a.z - to.z))));
    }
    const station = Object.values(fleet.stations)[0];
    if (station && (this.e.stats.get('tender') || 0) > 0 && Math.hypot(station[0] - eye[0], station[1] - eye[2]) < 900 && this.r.camDepth < 30) {
      const x = station[0] + 22, z = station[1] - 14;
      this.assets.draw('boat', M4.chain(M4.T(x, this.sea.height(x, z), z), M4.RY(0.7), M4.S(1.7)));
    }
  }
  // the submersible: seen from outside when it hangs at the crane, its arms from inside
  drawCraft() {
    if (!this.assets.has('submersible') || !((this.e.stats.get('subDepth') || 0) > 0)) return;
    if (this.x.mode === 'sub') {
      const cam = this.r.cam;                  // fixed to the view, so they never swing into it
      this.assets.draw('sub-arms', M4.mul(M4.T(...cam.pos), cam.rot));
    } else this.assets.draw('submersible', M4.mul(this.boatMatrix(), M4.chain(M4.T(-this.x.spec.beam / 2 - 0.7, this.x.spec.deck + 0.4, 2), M4.S(0.7))));
  }
  // hydrothermal vents: dark water boiling up, lit from below
  drawVents(eye) {
    let n = 0;
    for (const s of this.e.world.structures) {
      if (!s.smoke || Math.hypot(s.x - eye[0], s.z - eye[2]) > 80 || Math.abs(s.y - eye[1]) > 60) continue;
      for (let i = 0; i < 46 && n < SNOW; i++) {
        const k = (this.time * (0.07 + 0.05 * hash2(i, 1, 21)) + hash2(i, 2, 21)) % 1, a = hash2(i, 3, 21) * 6.283, spread = 0.2 + k * 2.6;
        this.pts.set([s.x + Math.cos(a) * spread * hash2(i, 4, 21), s.y + s.smoke + k * 14, s.z + Math.sin(a) * spread * hash2(i, 5, 21), 0.12 + k * 0.7, k < 0.12 ? 1 : 0.1, k < 0.12 ? 0.45 : 0.1, k < 0.12 ? 0.15 : 0.12, (1 - k) * 0.55], n * 8); n++;
      }
    }
    if (n) this.r.points(this.ptBuf, this.pts, n);
  }
  drawStructures() {
    for (const s of this.e.world.structures) {
      if (!this.assets.has(s.asset)) continue;
      this.assets.draw(s.asset, M4.chain(M4.T(s.x, s.y, s.z), M4.RY(s.yaw), M4.RX(s.pitch ?? 0), M4.RZ(s.roll ?? 0)));
    }
  }
  // the wreckage or cargo a sonar contact turned out to be
  drawContacts(eye) {
    const survey = this.e.systems.chart; if (!survey) return;
    for (const c of survey.contacts.values()) {
      const asset = survey.cfg.kinds[c.kind]?.asset;
      if (!asset || this.e.world.structure(c.id) || Math.hypot(c.x - eye[0], c.z - eye[2]) > 110 || !this.assets.has(asset)) continue;
      this.assets.draw(asset, M4.chain(M4.T(c.x, this.e.world.surfaceHeight(c.x, c.z) - 0.1, c.z), M4.RY(hash2(Math.round(c.x), Math.round(c.z), 17) * 6.283)));
    }
  }
  // salvage lying on the sand, and the disturbed ground over what is still buried
  drawFinds(eye) {
    const salvage = this.e.systems.salvage; if (!salvage) return;
    let n = 0;
    for (const it of salvage.items()) {
      const d = Math.hypot(it.x - eye[0], it.y - eye[1], it.z - eye[2]); if (d > 45) continue;
      const turn = hash2(Math.round(it.x * 10), Math.round(it.z * 10), 3) * 6.283;
      if (salvage.uncovered(it)) {
        const asset = it.load ? 'find-bag' : this.e.catalog.get(it.resource).asset;
        if (asset && this.assets.has(asset)) this.assets.draw(asset, M4.chain(M4.T(it.x, it.y - 0.05, it.z), M4.RY(turn), M4.S(1.25)));
        // a slow wink of light helps the eye find it
        const wink = Math.max(0, Math.sin(this.time * 2.2 + turn * 3)) ** 8;
        if (d < 22 && wink > 0.05) { this.pts.set([it.x, it.y + 0.35, it.z, 0.05 * wink, 1, 0.92, 0.6, wink * 0.8], n * 8); n++; }
      } else if (d < 16 && this.assets.has('sand-mark')) this.assets.draw('sand-mark', M4.chain(M4.T(it.x, this.e.world.surfaceHeight(it.x, it.z) - 0.02, it.z), M4.RY(turn)));
    }
    // silt kicked up while fanning
    const f = salvage.fanning;
    if (f) for (let i = 0; i < 40; i++) {
      const k = (this.time * (0.5 + hash2(i, 1, 9)) + hash2(i, 2, 9)) % 1, a = hash2(i, 3, 9) * 6.283;
      this.pts.set([f.point[0] + Math.cos(a) * k * 1.3, f.point[1] + 0.1 + k * 0.7, f.point[2] + Math.sin(a) * k * 1.3, 0.04 + 0.05 * k, 0.78, 0.68, 0.48, (1 - k) * 0.55], n * 8); n++;
    }
    return n;
  }
  drawBoat() {
    const m = this.boatMatrix();
    this.assets.draw(this.x.spec.asset || 'boat', m);
    this.assets.draw('boat-lamp', m, { emis: this.r.tier === 'full' && this.r.celestial.night > 0.3 ? [1.2, 0.9, 0.5] : [0, 0, 0] });
  }
  // marine snow, bubbles and, in the dark, living light
  drawSuspended(eye) {
    const out = this.pts, under = this.r.camDepth > -0.1;
    let n = 0;
    if (under) {
      const R = 14, drift = this.sea.current.at(eye[0], this.r.camDepth, eye[2]);
      for (let i = 0; i < SNOW; i++) {
        const wrap = (v, c) => c + ((((v - c) % (2 * R)) + 3 * R) % (2 * R)) - R;
        const x = wrap(hash2(i, 1, 3) * 2 * R + drift[0] * this.time + Math.sin(this.time * 0.4 + i) * 0.3, eye[0]);
        const y = wrap(hash2(i, 2, 3) * 2 * R - this.time * 0.06 - this.time * 0.04 * hash2(i, 4, 3), eye[1]);
        const z = wrap(hash2(i, 3, 3) * 2 * R + drift[2] * this.time + Math.cos(this.time * 0.3 + i) * 0.3, eye[2]);
        if (y > this.sea.height(x, z) - 0.3) continue;
        out.set([x, y, z, 0.012 + 0.03 * hash2(i, 5, 3), 0.8, 0.85, 0.8, 0.5], n * 8); n++;
      }
    }
    for (const b of this.bubbles) { out.set([b.x, b.y, b.z, b.s, 0.95, 1, 1, 0.6], n * 8); n++; }
    this.r.points(this.ptBuf, out, n);
    this.drawVents(eye);
    // bioluminescence shows where daylight does not
    n = 0;
    const night = this.r.tier === 'full' ? this.r.celestial.night : 0, dark = Math.max(night, 1 - Math.min(1, daylight(Math.max(0, this.r.camDepth)) * 4));
    if (this.r.camDepth > 1 && dark > 0.05) {
      const R = 18;
      for (let i = 0; i < GLOW; i++) {
        const wrap = (v, c) => c + ((((v - c) % (2 * R)) + 3 * R) % (2 * R)) - R;
        const x = wrap(hash2(i, 11, 5) * 2 * R + Math.sin(this.time * 0.2 + i) * 1.5, eye[0]), y = wrap(hash2(i, 12, 5) * 2 * R + Math.sin(this.time * 0.13 + i * 2) * 1.2, eye[1]), z = wrap(hash2(i, 13, 5) * 2 * R + Math.cos(this.time * 0.17 + i) * 1.5, eye[2]);
        if (y > this.sea.height(x, z) - 1) continue;
        const pulse = Math.max(0, Math.sin(this.time * (0.6 + hash2(i, 14, 5)) + i * 2.3)) ** 6;
        if (pulse < 0.05) continue;
        const c = i % 3 ? [0.2, 0.9, 0.8] : [0.35, 0.5, 1];
        out.set([x, y, z, 0.05 + 0.08 * pulse, ...c, pulse * dark], n * 8); n++;
      }
      this.r.points(this.ptBuf, out, n, { additive: true });
    }
    n = 0;
    for (const g of this.lifeGlow || []) { out.set(g, n * 8); n++; }
    if (n) this.r.points(this.ptBuf, out, n, { additive: true });
  }
  draw() {
    const r = this.r, eye = r.cam.pos, rot = r.cam.rot, fwd = [-rot[8], -rot[9], -rot[10]];
    this.terrain.draw(eye, fwd, r.tier === 'full' ? 1 : 0);
    this.drawScatter(eye, fwd);
    this.drawStructures();
    this.drawContacts(eye);
    const sparks = this.drawFinds(eye) || 0, found = sparks ? this.pts.slice(0, sparks * 8) : null;
    this.drawFish(eye);
    this.drawLife(eye);
    this.drawCraft();
    this.drawFleet(eye);
    this.drawBoat();
    this.common.drawBuildings(false);
    r.water();
    this.common.drawBuildings(true);
    if (found) r.points(this.ptBuf, found, sparks);
    this.drawSuspended(eye);
    const near = this.common.drawGlints(null);
    r.shafts();
    return near;
  }
  // Coastlines from the start; surveying fills in the rest.
  mapLayer(full) {
    const P = this.e.player.position, span = full ? 1400 : 420;
    const project = (x, z) => [(x - P[0]) / span + 0.5, (z - P[2]) / span + 0.5];
    return { project, draw: (ctx, size) => drawChart(ctx, size, this.e, { cx: P[0], cz: P[2], span }) };
  }
}
