// Renders a FreeSpaceWorld: tumbling pieces, debris clouds drawn as fragments (meshes up close,
// points far away), salvage whose layers disappear as they are stripped, hidden objects once
// revealed, the station (definition buildings), machines, and a radar layer for the minimap.

import { M4, Quat, MB } from '../../rendering/Geometry.js';
import { SceneCommon } from '../../rendering/SceneCommon.js';
import { mulberry32, hashString } from '../../core/Random.js';
import { evaluate } from '../../core/Conditions.js';

const NEAR = 220, FAR = 6000;

export class FreeSpaceView {
  constructor(game) {
    this.g = game; this.e = game.engine; this.w = game.engine.world; this.r = game.renderer;
    this.common = new SceneCommon(game, this);
    this.ptBuf = this.r.buffer(); this.pts = new Float32Array(40000 * 8);
    this.ring = this.r.mesh(new MB().ring(M4.RX(Math.PI / 2), 1, 0.03, 40, [1, 0.97, 0.85]).data());
    this.offsets = new Map();
  }
  anchor(b) {
    if (b.discovery) { const s = this.e.discoveries.site(b.discovery); b.dynamic = !!s?.entity; return this.w.sitePosition(s); }
    return b.position || [0, 0, 0];
  }
  spin(e, t) { if (!e.spinRate) return M4.I(); return M4.Q(Quat.axis(e.spinAxis, e.spinPhase + e.spinRate * t)); }
  fragOffsets(e) {
    let o = this.offsets.get(e.id); if (o) return o;
    const R = mulberry32(hashString(e.id)), n = Math.max(1, e.fragments || 1); o = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { let x, y, z; do { x = R() * 2 - 1; y = R() * 2 - 1; z = R() * 2 - 1; } while (x * x + y * y + z * z > 1); o.set([x * e.radius, y * e.radius * 0.6, z * e.radius, R()], i * 4); }
    this.offsets.set(e.id, o); return o;
  }
  update(dt) { this.common.update(dt); }
  draw(dt, target, targetOk) {
    const r = this.r, cam = r.cam.pos, t = this.g.time, A = this.g.assets, pts = this.pts;
    this.common.drawBuildings(false);
    let np = 0;
    for (const e of this.w.entities) {
      if (e.gone) this.offsets.delete(e.id);
      if (e.hidden || e.gone) continue;
      const dx = e.pos[0] - cam[0], dy = e.pos[1] - cam[1], dz = e.pos[2] - cam[2], d = Math.hypot(dx, dy, dz);
      if (d > FAR) continue;
      // entities can stay unseen until a condition holds (or the camera is close): { showWhen, showWithin }
      if (e.showWhen && d > (e.showWithin ?? 0) && !evaluate(e.showWhen, this.e)) continue;
      const frac = e.mass0 > 0 ? e.mass / e.mass0 : 1;
      if (e.kind === 'cluster') {
        const off = this.fragOffsets(e), n = Math.ceil((e.fragments || 1) * frac), near = d < NEAR;
        for (let i = 0; i < n && np < 39000; i++) {
          const o = i * 4, rot = t * 0.05 * (off[o + 3] - 0.5) + e.spinPhase, c = Math.cos(rot), s = Math.sin(rot);
          const px = e.pos[0] + off[o] * c - off[o + 2] * s, py = e.pos[1] + off[o + 1], pz = e.pos[2] + off[o] * s + off[o + 2] * c;
          if (near && i < 40 && A.has('debris-shard')) A.draw('debris-shard', M4.chain(M4.T(px, py, pz), M4.RY(rot * 3 + i), M4.RX(i), M4.S(0.6 + off[o + 3])));
          else { const g = 0.55 + off[o + 3] * 0.35; pts.set([px, py, pz, 0.5 + off[o + 3] * 0.9, g, g * 0.97, g * 0.92, 0.95], np * 8); np++; }
        }
        continue;
      }
      if (d > 1500 && e.kind !== 'structure' && e.kind !== 'station') { if (np < 39000) { pts.set([e.pos[0], e.pos[1], e.pos[2], 3 + e.radius * e.scale * 0.3, 0.9, 0.9, 0.95, 1], np * 8); np++; } continue; }
      if (!A.has(e.asset)) continue;
      const m = M4.chain(M4.T(...e.pos), this.spin(e, t), M4.S(e.scale || 1));
      if (e.kind === 'salvage' && e.layers) {
        for (const p of A.parts(e.asset)) {
          if (p.layer !== undefined && e.layers[p.layer] && e.layers[p.layer].mass <= 1e-6) continue;
          r.draw(p.mesh, m, p.mode ?? 0, p.emis || [0, 0, 0], p.alpha ?? 1);
        }
      } else if (e.kind === 'structure') {
        const site = [...this.e.discoveries.sites.values()].find(s => s?.pos && Math.hypot(s.pos[0] - e.pos[0], s.pos[1] - e.pos[1], s.pos[2] - e.pos[2]) < 50);
        const lit = site ? Math.min(1, this.w.siteExposure(site) * 1.3) : 1, pulse = 0.7 + 0.3 * Math.sin(t * 1.7);
        A.draw(e.asset, m, { emis: null }); if (A.has(e.asset + '-glow')) A.draw(e.asset + '-glow', m, { emis: [0.3 * lit * pulse, 0.9 * lit * pulse, 1.0 * lit * pulse] });
      } else if (e.kind === 'artifact') A.draw(e.asset, m, { emis: [0.2, 0.8 + 0.2 * Math.sin(t * 3), 0.9] });
      else A.draw(e.asset, m);
    }
    if (np) r.points(this.ptBuf, pts, np);
    this.common.drawAgents(dt);
    this.common.drawCollectibles(null);
    this.common.drawBuildings(true);
    if (target?.entityId) {
      const en = this.w.byId.get(target.entityId);
      if (en) { const rr = Math.max(0.8, en.radius * (en.scale || 1)) * 1.15; r.transparent(true); r.draw(this.ring, M4.chain(M4.T(...en.pos), r.cam.rot, M4.S(rr)), 3, targetOk ? [0, 0, 0] : [0.6, 0, 0], targetOk ? 0.8 : 0.6); r.transparent(false); }
    }
    this.common.drawParticles();
    return this.common.drawGlints(null);
  }
  agentWorkFx(a) { this.g.particles.burst(5, a.pos, 2, { speed: 3, up: 0.5, life: 0.8, size: 0.15, col: [0.8, 0.85, 0.9] }); }
  // radar centred on the player, north up
  mapLayer(full = false) {
    const e = this.e, P = e.player.position, R = full ? Math.max(3000, this.w.def.bounds / 2 || 3000) : Math.max(120, Math.min(2500, e.stats.get('scanRange') * 1.6));
    const cx = full ? 0 : P[0], cz = full ? 0 : P[2];
    const project = (x, z) => [(x - cx) / (2 * R) + 0.5, (z - cz) / (2 * R) + 0.5];
    return {
      project,
      draw: (ctx, size) => {
        ctx.fillStyle = '#060b16'; ctx.fillRect(0, 0, size, size);
        ctx.strokeStyle = 'rgba(120,200,255,.18)'; ctx.lineWidth = 1;
        for (const k of [0.25, 0.5]) { ctx.beginPath(); ctx.arc(size / 2, size / 2, size * k, 0, 6.29); ctx.stroke(); }
        const scan = e.stats.get('scanRange');
        for (const en of this.w.entities) {
          if (en.hidden || en.gone || en.kind === 'artifact') continue;
          const [u, v] = project(en.pos[0], en.pos[2]); if (u < 0 || v < 0 || u > 1 || v > 1) continue;
          const d = Math.hypot(en.pos[0] - P[0], en.pos[1] - P[1], en.pos[2] - P[2]);
          if (!full && d > scan && en.kind !== 'station') continue;
          const above = en.pos[1] - P[1];
          ctx.fillStyle = en.kind === 'salvage' ? '#ffd25e' : en.kind === 'structure' ? '#8ff5e6' : en.kind === 'cluster' ? `rgba(200,210,230,${0.35 + 0.5 * (en.mass / en.mass0)})` : 'rgba(200,210,230,.7)';
          const s = en.kind === 'cluster' ? 2 + Math.min(4, en.radius / 6) : en.kind === 'salvage' ? 3.5 : 1.6;
          ctx.fillRect(u * size - s, v * size - s, s * 2, s * 2);
          if (en.kind === 'salvage' && Math.abs(above) > 40) { ctx.fillStyle = above > 0 ? '#7fd6ff' : '#ff9f6b'; ctx.fillRect(u * size - 1, v * size - (above > 0 ? 8 : -4), 2, 4); }
        }
      },
    };
  }
}
