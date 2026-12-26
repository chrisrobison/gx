// Scene content shared by every world view: definition-driven buildings (with conditions,
// facility glow and stockpiles), automated agents, collectible finds, discovery glints,
// particle emitters and the particle draw. Views supply `anchor(building)` and `ground(x,z)`.

import { M4, trs } from './Geometry.js';
import { evaluate } from '../core/Conditions.js';

export class SceneCommon {
  constructor(game, view) {
    const e = game.engine;
    this.g = game; this.e = e; this.r = game.renderer; this.assets = game.assets; this.view = view;
    this.pres = e.def.presentation || {};
    this.heat = {}; this.ptBuf = this.r.buffer(); this.stBuf = this.r.buffer(); this.stars = new Float32Array(600 * 8);
    this.emitT = (this.pres.emitters || []).map(() => 0);
    // emitters can sit at a named site of the world generator (a waterfall): resolved once
    this.emitters = (this.pres.emitters || []).map(em => {
      if (!em.site || !e.world.placementXZ) return em;
      const [x, z] = e.world.placementXZ({ site: em.site, offset: em.offset }), y = (e.world.surfaceHeight?.(x, z) ?? 0) + (em.offset?.[1] ?? 0);
      return { ...em, position: [x, y, z] };
    });
    e.events.on('facility:deposit', ({ facility }) => { this.heat[facility] = 1; });
    this.buildings = (e.def.buildings || []).map(b => ({ ...b }));
    this.agentAnim = 0;
  }
  // buildings are placed again; those shaped from the ground itself (`followGround`) are rebuilt,
  // at most a few times a second while the digging goes on
  groundChanged() { for (const b of this.buildings) b._m = null; this.stale = true; }
  refresh(dt) {
    this.wait = Math.max(0, (this.wait || 0) - dt);
    if (!this.stale || this.wait) return;
    this.stale = false; this.wait = 0.3;
    for (const b of this.buildings) if (b.followGround) this.assets.forget(b.asset);
  }
  buildingMatrix(b) {
    if (b._m && !b.dynamic) return b._m;
    const p = this.view.anchor(b);
    const r = b.rotation || [0, 0, 0];
    b._m = M4.chain(M4.T(p[0], p[1], p[2]), M4.RY(r[1] || 0), M4.RX(r[0] || 0), M4.RZ(r[2] || 0), M4.S(b.scale || 1));
    return b._m;
  }
  update(dt) {
    this.refresh(dt);
    for (const k in this.heat) this.heat[k] = Math.max(0, this.heat[k] - dt * 0.35);
    const P = this.g.particles, pres = this.pres;
    this.emitters.forEach((em, i) => {
      if (em.when && !evaluate(em.when, this.e)) return;
      const heat = em.heatFacility ? this.heat[em.heatFacility] || 0 : 0;
      if (em.kind === 'mist') { const sp = em.spread ?? 3; if (Math.random() < (em.rate ?? 0.6)) P.emit(1, em.position[0] + (Math.random() - 0.5) * sp, em.position[1] + Math.random() * (em.height ?? 1), em.position[2] + (Math.random() - 0.5) * sp, (Math.random() - 0.5) * 1.2, 0.6 + Math.random() * 1.2, (Math.random() - 0.5) * 1.2, 1.6 + Math.random(), em.size ?? 0.9, em.color || [0.9, 0.95, 1], em.alpha ?? 0.3, 1.2); return; }
      if (em.kind === 'splash') { const sp = em.spread ?? 2; for (let k = 0; k < (em.count ?? 2); k++) P.emit(0, em.position[0] + (Math.random() - 0.5) * sp, em.position[1] + (em.height ?? 0) * Math.random(), em.position[2] + (Math.random() - 0.5) * sp, (Math.random() - 0.5) * 2.5, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 2.5, 0.9, em.size ?? 0.08, em.color || [0.85, 0.93, 1], 0.8); return; }
      if (em.kind === 'embers') { if (Math.random() < heat * 0.6) P.emit(2, em.position[0] + (Math.random() - 0.5) * 1.2, em.position[1], em.position[2] + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 1.2, 1 + Math.random() * 2, 0.8 + Math.random(), 0.9, 0.06, [1, 0.6, 0.2], 1); return; }
      this.emitT[i] -= dt; if (this.emitT[i] > 0) return;
      this.emitT[i] = (em.interval ?? 0.1) - heat * 0.05;
      const gcol = (em.color?.[0] ?? 0.62) - heat * 0.25, sp = em.spread ?? 0.4;
      P.emit(1, em.position[0] + (Math.random() - 0.5) * sp, em.position[1], em.position[2] + (Math.random() - 0.5) * sp, (Math.random() - 0.5) * 0.4, 1.4 + Math.random() * 0.8 + heat * 1.5, (Math.random() - 0.5) * 0.4, 7 + Math.random() * 3, em.size ?? 1.1, [gcol, gcol * 0.97, gcol * 0.93], em.alpha ?? 0.42, 1.6);
    });
  }
  drawBuildings(transparentPass = false) {
    for (const b of this.buildings) {
      if (b.when && !evaluate(b.when, this.e)) continue;
      if (b.discovery && !this.e.discoveries.site(b.discovery)) continue;
      if (b.visibleFrom && this.e.discoveries.stateIndex(b.discovery) < b.visibleFrom) continue;
      const isT = (b.alpha ?? 1) < 1 || b.material === 'water' || b.material === 'river';
      if (isT !== transparentPass) continue;
      const m = this.buildingMatrix(b);
      let emis = b.emissive || null;
      if (b.glow) { const h = this.heat[b.glow.facility] || 0, f = 0.55 + 0.2 * Math.sin(this.g.time * 13) * Math.sin(this.g.time * 7.3) + h * 2.2; emis = b.glow.color.map(c => c * f); }
      if (b.pulse) { const f = 0.75 + 0.25 * Math.sin(this.g.time * (b.pulse.speed ?? 2)); emis = (emis || [0, 0, 0]).map(c => c * f); }
      if (isT) this.r.transparent(true);
      // materials: water (still), river (flowing; mesh colours carry flow x, flow z, depth), glass, unlit
      const MODES = { water: 2, river: 5, glass: 4, unlit: 3 };
      this.assets.draw(b.asset, m, { emis, alpha: b.material === 'water' ? 0.9 : b.material === 'river' ? b.alpha ?? 0.88 : b.alpha ?? 1, mode: MODES[b.material] ?? 0 });
      if (isT) this.r.transparent(false);
      if (b.stock && transparentPass === false) this.drawStock(b, m);
    }
  }
  drawStock(b, m) {
    const s = b.stock; let q = 0; for (const r of s.resources) q += this.e.inventories.storage.amount(r);
    const n = q > 0 ? Math.min(s.max ?? 9, 1 + Math.floor(Math.log10(q + 1) * 1.4)) : 0;
    if (!n) return;
    this.r.transparent(true);
    for (let i = 0; i < n; i++) this.assets.draw(s.asset, M4.chain(m, M4.T(i % 2 ? 0.45 : -0.45, 0.16, 0.38 - Math.floor(i / 2) * 0.09), M4.RX(-0.22), M4.RY(Math.PI / 2)), { mode: 4, alpha: 0.5 });
    this.r.transparent(false);
  }
  drawAgents(dt) {
    this.agentAnim += dt;
    const cam = this.r.cam.pos;
    for (const a of this.e.automation.agents) {
      if (Math.abs(a.pos[0] - cam[0]) > 600 || Math.abs(a.pos[2] - cam[2]) > 600) continue;
      const t = this.e.automation.type(a.type);
      if (!this.assets.has(t.asset)) continue;
      const bob = t.movement === 'air' ? Math.sin(this.agentAnim * 2 + a.id) * 0.4 : t.movement === 'ground' && a.state !== 'collect' && a.state !== 'idle' ? Math.abs(Math.sin(this.agentAnim * 6 + a.id)) * 0.08 : 0;
      let m = trs(a.pos[0], a.pos[1] + bob, a.pos[2], a.heading || 0);
      if (t.movement === 'space') m = M4.mul(m, M4.RX(Math.sin(this.agentAnim + a.id) * 0.2));
      this.assets.draw(t.asset, m, { emis: t.emissive || null });
      if (a.state === 'collect' && Math.random() < 0.3) this.view.agentWorkFx?.(a, t);
    }
  }
  drawCollectibles(ground) {
    for (const c of this.e.collectibles.active) {
      if (!(c.progress > 0)) continue;
      const t = this.e.collectibles.types.get(c.type); if (!t?.asset || !this.assets.has(t.asset)) continue;
      const pr = Math.min(1, c.progress / (t.need || 1)), y = ground ? ground(c.pos[0], c.pos[2]) - (t.height || 0.5) * (1 - pr * 0.75) - 0.02 : c.pos[1];
      this.assets.draw(t.asset, trs(c.pos[0], y, c.pos[2], c.spin || 0), { emis: [0.25 + 0.15 * Math.sin(this.g.time * 6), 0.18, 0.02] });
    }
  }
  // star glints for finds in sight and for detected artifacts
  drawGlints(ground) {
    const e = this.e, cam = this.r.cam.pos, sight = e.stats.get('scanRange'), cols = this.pres.glints || {}, out = this.stars;
    let n = 0, near = 0;
    for (const c of e.collectibles.active) {
      const d = Math.hypot(c.pos[0] - cam[0], c.pos[2] - cam[2], ground ? 0 : c.pos[1] - cam[1]); if (d > sight || n >= 500) continue;
      const t = e.collectibles.types.get(c.type), tw = 0.5 + 0.5 * Math.sin(this.g.time * 5 + c.pos[0] * 3.1 + c.pos[2]), rare = (t.rarity || 1) >= 3, col = rare ? cols.rare || [1, 0.75, 0.35] : cols.collectible || [1, 0.95, 0.7];
      const y = ground ? ground(c.pos[0], c.pos[2]) + 0.18 + (c.progress > 0 ? (t.height || 0.5) * 0.4 : 0) : c.pos[1];
      out.set([c.pos[0], y, c.pos[2], (0.35 + tw * 0.5) * (rare ? 1.5 : 1) * Math.max(1, d / 25) * (ground ? 1 : 3), ...col, 0.55 + tw * 0.45], n * 8); n++;
      if (d < 30) near++;
    }
    for (const d of e.discoveries.defs.values()) {
      if (d.type !== 'artifact' && d.type !== 'anomaly') continue;
      const st = e.discoveries.stateIndex(d.id); if (st < 1 || st >= 3) continue;
      const site = e.discoveries.site(d.id); if (!site) continue;
      const p = e.world.sitePosition(site), dist = Math.hypot(p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]);
      if (dist > Math.max(sight * 1.5, 40) || n >= 600) continue;
      const tw = 0.5 + 0.5 * Math.sin(this.g.time * 3 + p[0]);
      out.set([p[0], p[1] + (ground ? 0.25 : 0), p[2], (0.7 + tw * 0.6) * Math.max(1, dist / 25) * (ground ? 1 : 3), ...(cols.artifact || [0.55, 1, 0.95]), 0.7 + tw * 0.3], n * 8); n++;
      if (dist < 30) near++;
    }
    this.r.points(this.stBuf, out, n, { star: true, additive: true });
    return near;
  }
  drawParticles() { const P = this.g.particles, n = P.fill(); this.r.points(this.ptBuf, P.data, n); }
}
