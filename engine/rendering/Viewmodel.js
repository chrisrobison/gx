// First-person held equipment. The asset (from the equipped item's visual.viewmodel) returns
// parts tagged with an animation kind; this module animates them in camera space:
//   hand / tool   swing about the wrist on each action, bob while walking
//   held          a rigid pose M0 that tips forward on each action
//   fixed         rigidly attached to the camera (canisters, cockpit frames)
//   arm           rotates about `pivot` (hydraulic booms)
//   wheel         spins while working
//   orb / ring    pulse and rotate (emissive)
//   swing         a big overhead arc about `pivot` (pickaxes)
//   shake         rigid, vibrating while working (drills, machinery)
// It also draws world-space "rides" at the player's feet (camel, buggy...).

import { M4 } from './Geometry.js';

export class Viewmodel {
  constructor(renderer, assets) { this.r = renderer; this.assets = assets; this.anim = 0; this.spin = 0; this.vm = null; this.vmKey = ''; }
  set(assetId, params) {
    const k = assetId ? assetId + JSON.stringify(params || {}) : '';
    if (k === this.vmKey) return;
    this.vmKey = k; this.vm = assetId && this.assets.has(assetId) ? this.assets.parts(assetId, params) : null;
  }
  trigger() { this.anim = 1; }
  update(dt, actionTime, working) {
    this.anim = Math.max(0, this.anim - dt / Math.min(0.42, Math.max(0.12, actionTime)));
    this.spin += working ? 7 * dt : 0.3 * dt; this.working = working;
  }
  draw(camW, { step = 0, speed = 0, time = 0, scale = 1 } = {}) {
    if (!this.vm) return;
    this.r.clearDepth();
    const sw = Math.sin(this.anim * Math.PI), k = Math.min(1, speed / 5);
    const wb = Math.sin(step * Math.PI * 2) * 0.012 * k, wb2 = Math.abs(Math.cos(step * Math.PI)) * 0.012 * k;
    for (const p of this.vm) {
      let L;
      if (p.kind === 'hand' || p.kind === 'tool') {
        const [x, y, z] = p.pos, [rx, ry, rz] = p.rot, sgn = p.mirror ? -1 : 1;
        L = M4.chain(M4.T(x + wb, y - wb2 - sw * 0.1, z - sw * 0.12), M4.RY(ry), M4.RX(rx - sw * (p.kind === 'hand' ? 0.9 : 0.55)), M4.RZ(rz + sgn * sw * 0.1));
      } else if (p.kind === 'held') L = M4.chain(M4.T(wb, -wb2 - sw * 0.05, -sw * 0.06), p.M0, M4.RX(-sw * 0.85));
      else if (p.kind === 'swing') { const a = p.pivot || [0.3, -0.3, -0.4], u = this.anim, arc = u > 0.6 ? (1 - u) / 0.4 * 1.4 : u / 0.6 * 1.4; L = M4.chain(M4.T(a[0] + wb, a[1] - wb2, a[2]), M4.RX(-arc + 0.5 * sw), p.M0 || M4.I()); }
      else if (p.kind === 'shake') { const j = this.working ? 0.006 : 0, [x, y, z] = p.pos || [0, 0, 0], [rx, ry, rz] = p.rot || [0, 0, 0]; L = M4.chain(M4.T(x + wb + (Math.random() - 0.5) * j, y - wb2 + (Math.random() - 0.5) * j - sw * 0.03, z), M4.RY(ry), M4.RX(rx), M4.RZ(rz)); }
      else if (p.kind === 'arm') { const a = p.pivot; L = M4.chain(M4.T(a[0], a[1] - sw * 0.25, a[2]), M4.RX(-sw * 0.35), M4.RZ(sw * 0.06), M4.T(-a[0], -a[1], -a[2])); }
      else if (p.kind === 'wheel') L = M4.chain(M4.T(p.pos[0], p.pos[1] - sw * 0.1, p.pos[2]), M4.RX(this.spin));
      else if (p.kind === 'orb') { const s = 1 + sw * 0.5 + 0.08 * Math.sin(time * 4); L = M4.chain(M4.T(p.pos[0], p.pos[1] + Math.sin(time * 2) * 0.01, p.pos[2]), M4.S(s)); }
      else if (p.kind === 'ring') L = M4.chain(M4.T(p.pos[0], p.pos[1] + Math.sin(time * 2) * 0.01, p.pos[2]), M4.RY(time * 2), M4.RX(0.6 + Math.sin(time) * 0.3), M4.S(1 + sw * 0.6));
      else if (p.kind === 'beam') { if (sw < 0.05) continue; L = M4.chain(M4.T(...(p.pos || [0, 0, 0])), M4.S(1, 1, 0.4 + sw)); }
      else { const [x, y, z] = p.pos || [0, 0, 0], [rx, ry, rz] = p.rot || [0, 0, 0]; L = M4.chain(M4.T(x + wb, y - wb2, z), M4.RY(ry), M4.RX(rx), M4.RZ(rz)); }
      if (scale !== 1) L = M4.mul(M4.S(scale), L);
      const emis = p.emis ? p.emis.map(v => v * (0.8 + sw)) : [0, 0, 0];
      if (p.alpha) { this.r.transparent(true); this.r.draw(p.mesh, M4.mul(camW, L), p.mode ?? 3, emis, p.alpha * (0.4 + sw)); this.r.transparent(false); }
      else this.r.draw(p.mesh, M4.mul(camW, L), p.mode ?? 0, emis);
    }
  }
  // hand position in world space, for suction particles
  anchor(camW, local = [0.18, -0.15, -0.6]) { const m = M4.mul(camW, M4.T(...local)); return [m[12], m[13], m[14]]; }
}
