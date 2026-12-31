// Map rendering shared by the HUD minimap and the journal's reconstructed map.
// The world view supplies a layer: { canvas, project(x,z)->[u,v] } (a top-down image) or
// { draw(ctx, size), project } (a radar). Markers come from engine state, so nothing is drawn
// for places the player has not found.

import { evaluate } from '../core/Conditions.js';

// a detected site marked "map" is charted at once; others wait until exposed, or the map sites upgrade
export const siteShown = (d, stage, showSites) => stage >= 1 && (showSites || stage >= 2 || d.map === true);

export function drawMap(ctx, size, game, { full = false } = {}) {
  const e = game.engine, view = game.view, L = view.mapLayer(full), P = e.player;
  ctx.clearRect(0, 0, size, size);
  if (L.canvas) { ctx.imageSmoothingEnabled = true; ctx.drawImage(L.canvas, 0, 0, size, size); }
  else L.draw(ctx, size);
  const X = (x, z) => { const [u, v] = L.project(x, z); return [u * size, v * size]; };
  const s = size / 352;
  for (const f of game.ext?.mapLayers || []) f(ctx, size, X, { full, scale: s });
  // map features declared on buildings (e.g. ancient roads), shown when their condition holds
  for (const b of e.def.buildings || []) {
    if (!b.map || !b.params?.paths || !evaluate(b.map.when, e)) continue;
    ctx.strokeStyle = b.map.color || 'rgba(70,40,20,.75)'; ctx.lineWidth = 4 * s; ctx.setLineDash([8 * s, 6 * s]);
    for (const path of b.params.paths) { ctx.beginPath(); path.forEach(([x, z], i) => { const [px, py] = X(x, z); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  const marks = e.def.presentation?.markers || {};
  const showSites = full || evaluate({ flag: 'map-sites' }, e);
  for (const d of e.discoveries.defs.values()) {
    const st = e.discoveries.stateIndex(d.id), site = e.discoveries.site(d.id);
    if (!site || !siteShown(d, st, showSites)) continue;
    const p = e.world.sitePosition(site), [x, y] = X(p[0], p[2]);
    if (x < -10 || y < -10 || x > size + 10 || y > size + 10) continue;
    const art = d.type === 'artifact' || d.type === 'anomaly';
    ctx.fillStyle = art ? marks.artifact || '#2aa198' : marks.structure || '#3d220e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * s;
    ctx.beginPath(); if (art) ctx.arc(x, y, 6 * s, 0, 6.29); else ctx.rect(x - 7 * s, y - 7 * s, 14 * s, 14 * s); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${13 * s}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(e.discoveries.isComplete(d.id) ? '★' : e.discoveries.identified(d.id) ? '•' : '?', x, y + 0.5);
    if (full) { ctx.fillStyle = '#fff'; ctx.font = `bold ${12 * s}px sans-serif`; ctx.fillText(e.discoveries.displayName(d.id), x, y - 16 * s); }
  }
  if (e.stats.get('mapFinds') > 0) {
    const r = e.stats.get('scanRange'); ctx.fillStyle = '#ffd25e'; ctx.strokeStyle = '#5a3008'; ctx.lineWidth = 2 * s;
    for (const c of e.collectibles.active) if (Math.hypot(c.pos[0] - P.position[0], c.pos[2] - P.position[2]) <= r) { const [x, y] = X(c.pos[0], c.pos[2]); ctx.beginPath(); ctx.arc(x, y, ((e.collectibles.types.get(c.type)?.rarity || 1) >= 3 ? 7 : 5) * s, 0, 6.29); ctx.fill(); ctx.stroke(); }
  }
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (const a of e.automation.agents) { const [x, y] = X(a.pos[0], a.pos[2]); ctx.fillRect(x - 2 * s, y - 2 * s, 4 * s, 4 * s); }
  const home = game.homeFacility();
  for (const f of e.processing.facilities.values()) {
    if (!f.unlocked || !f.def.position) continue;
    const [x, y] = X(f.def.position[0], f.def.position[2]);
    if (f === home) { ctx.fillStyle = '#ff7a2a'; ctx.strokeStyle = '#3d220e'; ctx.lineWidth = 3 * s; ctx.beginPath(); ctx.arc(x, y, 9 * s, 0, 6.29); ctx.fill(); ctx.stroke(); }
    else { ctx.fillStyle = '#c8321e'; ctx.fillRect(x - 5 * s, y - 5 * s, 10 * s, 10 * s); }
  }
  const [px, py] = X(P.position[0], P.position[2]);
  ctx.save(); ctx.translate(px, py); ctx.rotate(-(P.yaw || 0) + (L.rotation || 0)); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#3d220e'; ctx.lineWidth = 3 * s;
  ctx.beginPath(); ctx.moveTo(0, -14 * s); ctx.lineTo(9 * s, 10 * s); ctx.lineTo(0, 5 * s); ctx.lineTo(-9 * s, 10 * s); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
}

// (no HTMLElement in Node, where the tests import this file)
export class MinimapElement extends (globalThis.HTMLElement || Object) {
  connectedCallback() {
    if (this.canvas) return;
    this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = 352; this.canvas.setAttribute('aria-label', 'Map');
    this.appendChild(this.canvas); this.ctx = this.canvas.getContext('2d');
  }
  render(game) { if (this.ctx) drawMap(this.ctx, 352, game); }
}
if (typeof customElements !== 'undefined' && !customElements.get('gx-minimap')) customElements.define('gx-minimap', MinimapElement);
