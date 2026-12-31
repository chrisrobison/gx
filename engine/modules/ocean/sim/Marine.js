// Extension system "life": the animals of the sea. Where each group lives is decided by the seed
// and where it is at any moment by the clock, so nothing moves in the save except the field guide.
//
// game.json systems.life: { "cell": metres, "species": [ { id, name, text, asset, depth: [min, max],
//   density (chance per cell), school: [min, max], size, speed, roam, lift: [min, max] metres above
//   the floor (omit to swim anywhere in the depth band), fixed?: true, glow?: [r,g,b],
//   reward, near?: [x, z, radius] (only there) } ] }

import { hash2 } from '../../../core/Random.js';

const between = ([a, b], t) => a + (b - a) * t;

export class Marine {
  constructor(engine, config = {}) {
    this.e = engine; this.cfg = { cell: 48, species: [], ...config };
    this.byId = new Map(this.cfg.species.map(s => [s.id, s]));
    this.documented = new Map();        // id -> depth it was first photographed at
    this.groups = new Map();
    // how far from its group's home any animal can be noticed from, beyond the range asked for
    this.big = Math.max(0, ...this.cfg.species.map(s => s.size * 14));
    this.stray = Math.max(0, ...this.cfg.species.map(s => (s.roam || 0) + s.size * 2));
  }
  // the groups that live in one cell
  cell(i, j) {
    const key = i + ',' + j;
    let list = this.groups.get(key);
    if (list) return list;
    list = [];
    const size = this.cfg.cell, seed = this.e.seed + 6007;
    this.cfg.species.forEach((s, k) => {
      const r = n => hash2(i * 131 + k, j * 131 - k, seed + n);
      if (r(0) >= s.density) return;
      const x = (i + 0.1 + 0.8 * r(1)) * size, z = (j + 0.1 + 0.8 * r(2)) * size;
      if (s.near && Math.hypot(x - s.near[0], z - s.near[1]) > s.near[2]) return;
      const floor = this.e.world.surfaceHeight(x, z), bottom = -floor;
      if (bottom < s.depth[0]) return;
      let y;
      if (s.lift) { if (bottom > s.depth[1]) return; y = floor + between(s.lift, r(3)); }
      else y = -between([s.depth[0], Math.min(s.depth[1], bottom - 2)], r(3));
      if (y > -0.6) return;
      list.push({ key: `${key}:${s.id}`, species: s, x, y, z, n: Math.round(between(s.school || [1, 1], r(4))), phase: r(5) * 6.283 });
    });
    this.groups.set(key, list);
    if (this.groups.size > 900) this.groups.delete(this.groups.keys().next().value);
    return list;
  }
  // every animal within `range` of a point, where it is at time t
  near(x, y, z, range, t = this.e.time) {
    const size = this.cfg.cell, out = [], reach = Math.max(range, this.big) + this.stray;
    for (let j = Math.floor((z - reach) / size); j <= Math.floor((z + reach) / size); j++) for (let i = Math.floor((x - reach) / size); i <= Math.floor((x + reach) / size); i++) {
      for (const g of this.cell(i, j)) {
        const s = g.species, big = Math.max(range, s.size * 14);
        if (Math.abs(g.x - x) > big + (s.roam || 0) || Math.abs(g.y - y) > big || Math.abs(g.z - z) > big + (s.roam || 0)) continue;
        for (let m = 0; m < g.n; m++) {
          const a = this.animal(g, m, t);
          if (Math.hypot(a.x - x, a.y - y, a.z - z) <= big) out.push(a);
        }
      }
    }
    return out;
  }
  animal(g, m, t) {
    const s = g.species, h = hash2(m, 7, Math.round(g.phase * 1000));
    if (s.fixed) {
      const a = m * 2.4 + g.phase, r = m ? 0.5 + 0.35 * Math.sqrt(m) * s.size * 2 : 0, x = g.x + Math.cos(a) * r, z = g.z + Math.sin(a) * r;
      return { species: s, x, y: this.e.world.surfaceHeight(x, z), z, heading: a, seed: h };
    }
    const roam = (s.roam || 8) * (0.55 + 0.45 * h), w = (s.speed || 1) / roam, a = g.phase + t * w + m * 0.55 + h;
    const x = g.x + Math.cos(a) * roam + Math.sin(m * 3.1) * s.size * 1.5, z = g.z + Math.sin(a) * roam * 0.7 + Math.cos(m * 2.3) * s.size * 1.5;
    let y = g.y + Math.sin(t * 0.5 + m * 1.7) * 0.4 * s.size + (h - 0.5) * 2 * s.size;
    y = Math.min(-0.4, Math.max(y, this.e.world.surfaceHeight(x, z) + 0.3 + s.size * 0.3));
    return { species: s, x, y, z, heading: Math.atan2(Math.sin(a), -Math.cos(a) * 0.7), seed: h };
  }
  // how far the camera can make something out: further by daylight or with a bright lamp
  reach() { return 9 + 3 * (this.e.stats.get('lampPower') || 1); }
  // the animal the player is looking at
  target() {
    const x = this.e.systems.expedition;
    if (!x || (x.mode !== 'swim' && x.mode !== 'sub')) return null;
    const p = this.e.player.position, i = x.intent, cp = Math.cos(i.pitch);
    const dir = [-Math.sin(i.yaw) * cp, Math.sin(i.pitch), -Math.cos(i.yaw) * cp];
    let best = null, score = 0.9;
    for (const a of this.near(p[0], p[1], p[2], this.reach())) {
      const dx = a.x - p[0], dy = a.y - p[1], dz = a.z - p[2], d = Math.hypot(dx, dy, dz) || 1;
      const facing = (dx * dir[0] + dy * dir[1] + dz * dir[2]) / d;
      // a big animal fills the frame even when the camera is not dead on it
      const value = facing + Math.min(0.08, a.species.size / d * 0.15) + (this.documented.has(a.species.id) ? -0.02 : 0);
      if (value > score) { score = value; best = { ...a, distance: d }; }
    }
    return best;
  }
  photograph() {
    const x = this.e.systems.expedition;
    if (x.mode !== 'swim' && x.mode !== 'sub') return { ok: false, reason: 'Get in the water first' };
    const a = this.target();
    if (!a) return { ok: false, reason: 'Nothing in the frame' };
    const s = a.species, fresh = !this.documented.has(s.id);
    if (fresh) {
      this.documented.set(s.id, Math.round(-a.y));
      this.e.wallet.earn(s.reward || 0, 'guide:' + s.id);
      this.e.count('documented', 1); this.e.count(`documented:${s.id}`, 1);
    }
    this.e.events.emit('life:photo', { species: s, fresh });
    return { ok: true, fresh, species: s };
  }
  update() {}
  serialize() { return { documented: [...this.documented] }; }
  restore(s) {
    if (!s) return;
    if (!Array.isArray(s.documented)) throw new Error('Saved field guide is damaged');
    this.documented = new Map(s.documented.filter(([id]) => this.byId.has(id)));
  }
}
