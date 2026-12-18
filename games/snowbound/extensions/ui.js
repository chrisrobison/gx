// Snowbound interface: weather and contract readouts, the throw/load switch, salt, dumping,
// the contracts and weather panels, the road map layer, falling snow and the wind.

import { onPath, pointAt } from './town.js';
import { fmtUnit } from '../../../engine/core/Quantity.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const mmss = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ICON = { clear: '☀', flurries: '❄', snow: '❄❄', heavy: '❄❄❄', storm: '⚠', thaw: '💧' };
const CSS = `
.sb-weather{display:flex;gap:.4em;align-items:center}.sb-weather b{letter-spacing:.02em}
.sb-bar{height:6px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden;margin-top:3px}.sb-bar i{display:block;height:100%;background:var(--gx-good,#3a8)}
.sb-table{width:100%;border-collapse:collapse;font-size:.92em}.sb-table td,.sb-table th{padding:.45em .5em;border-bottom:1px solid var(--gx-line,#ccd);text-align:left;vertical-align:top}
.sb-table th{font-weight:800;font-size:.8em;text-transform:uppercase;letter-spacing:.06em;opacity:.7}.sb-off{opacity:.5}
.sb-forecast{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:.5em;margin:.6em 0}.sb-forecast div{background:rgba(0,0,0,.06);border-radius:10px;padding:.55em .6em;font-size:.9em}
.sb-forecast b{display:block;font-size:1.05em}.sb-mode{display:inline-block;padding:.05em .45em;border-radius:6px;background:rgba(255,255,255,.16);font-weight:800}
`;

export function installUi(game) {
  const e = game.engine, W = e.systems.weather, C = e.systems.contracts, au = game.audio;
  if (!W || !C) return;
  if (!game.sb) { game.sb = { flakeAcc: 0 }; const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); }
  const sb = game.sb, say = (m, t) => game.setMsg(m, t);
  // ---- actions
  game.addAction({ id: 'mode', key: 'KeyF', label: 'Throw snow aside / load it', touchLabel: 'LOAD', run: () => {
    if (!(e.stats.get('throwDistance') > 0)) return say('Your tool cannot throw snow');
    C.mode = C.mode === 'throw' ? 'load' : 'throw';
    say(C.mode === 'throw' ? 'Throwing snow off the road' : 'Loading snow to sell: take it to the ski hill or the melter', 2.5);
  } });
  game.addAction({ id: 'salt', key: 'KeyT', label: 'Salt this road', touchLabel: 'SALT', run: () => {
    if (!e.flags['ability:salt']) return say('Buy salt at the garage first');
    const p = e.player.position, r = C.saltAt(p[0], p[2]);
    if (r.reason) return say(r.reason, 2.5);
    au.play('salt'); say(`${r.contract.def.name} salted for ${mmss(e.stats.get('saltDuration'))} (${e.wallet.format(r.cost)})`, 2.5);
  } });
  game.addAction({ id: 'dump', key: 'KeyG', label: 'Tip out your load', touchLabel: 'DUMP', run: () => {
    const inv = e.inventories.carried; if (inv.isEmpty()) return say('Nothing to tip out');
    const p = e.player.position, yaw = e.player.yaw || 0, back = [p[0] + Math.sin(yaw) * 2.5, 0, p[2] + Math.cos(yaw) * 2.5], out = {};
    for (const [r, q] of inv.entries()) { if (!e.world.strata.index.has(r)) continue; out[r] = inv.remove(r, q); }
    const put = e.world.deposit(back, out); let n = 0; for (const q of Object.values(put)) n += q;
    for (const [r, q] of Object.entries(out)) { const left = q - (put[r] || 0); if (left > 1e-9) inv.add(r, left, { force: true }); }
    au.play('dump'); say(`Tipped out ${fmtUnit(n, 'kg')}${C.contractAt(back[0], back[2]) ? ' (on a road: the town will want that cleared)' : ''}`);
  } });
  // ---- hud: weather now and next, the road you are on
  game.addHudLine(() => {
    const p = W.now, cm = W.rate(), f = e.stats.get('forecast') || 0, next = f > 0 ? W.forecast(1)[0] : null;
    return `<span class="sb-weather"><b>${ICON[p.id] || ''} ${esc(p.label)}</b>${cm > 0 ? ` <small>${cm.toFixed(1)} cm/min</small>` : ''}${next ? ` <small>· ${esc(next.label.toLowerCase())} in ${mmss(next.in)}</small>` : ''}</span>`;
  });
  game.addHudLine(() => {
    const p = e.player.position, c = C.contractAt(p[0], p[2]) || C.nearestContract(p[0], p[2], 4); if (!c) return C.mode === 'load' ? '<span class="sb-mode">LOADING</span>' : '';
    if (!c.active) return `<small>${esc(c.def.name)}: not under contract</small>`;
    const salt = C.salted(c) ? ` · <small>salted ${mmss(c.saltedUntil - e.time)}</small>` : '', ice = c.ice > 0.02 ? ` · <small>icy ${Math.round(c.ice * 100)}%</small>` : '';
    return `<b>${esc(c.def.name)}</b> ${Math.round(c.clear * 100)}% clear${salt}${ice}${c.debt > 1 ? ` · <small>owes ${fmtUnit(c.debt, 'kg')}</small>` : ''}${C.mode === 'load' ? ' · <span class="sb-mode">LOADING</span>' : ''}<div class="sb-bar"><i style="width:${Math.round(c.clear * 100)}%;background:${c.clear >= C.cfg.openFraction ? '#3a9a62' : c.clear > 0.5 ? '#d6a23a' : '#c2553f'}"></i></div>`;
  });
  // ---- map: roads coloured by how clear they are
  game.addMapLayer((ctx, size, X, { full, scale }) => {
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const L = e.world.town.lake; if (L) { const [a, b] = X(L.x, L.z), [c] = X(L.x + L.r, L.z); ctx.fillStyle = 'rgba(150,200,230,.55)'; ctx.beginPath(); ctx.arc(a, b, Math.abs(c - a), 0, 6.283); ctx.fill(); }
    const rail = e.world.town.rail; if (rail) { ctx.strokeStyle = 'rgba(60,60,70,.5)'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5 * scale; ctx.beginPath(); rail.path.forEach(([x, z], i) => { const [px, py] = X(x, z); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }); ctx.stroke(); ctx.setLineDash([]); }
    for (const c of C.list) {
      const col = !c.active ? 'rgba(120,120,130,.55)' : c.clear >= C.cfg.openFraction ? 'rgba(50,160,100,.95)' : c.clear > 0.5 ? 'rgba(220,160,40,.95)' : 'rgba(200,70,50,.95)';
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, c.road.width * 0.45 * scale * (full ? 1.6 : 1));
      ctx.beginPath(); c.road.path.forEach(([x, z], i) => { const [px, py] = X(x, z); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }); ctx.stroke();
      if (C.salted(c)) { ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.stroke(); ctx.setLineDash([]); }
      if (full) { const [x, z] = pointAt(c.road.path, c.road.path.total / 2), [px, py] = X(x, z); ctx.fillStyle = '#123'; ctx.font = `700 ${Math.round(11 * scale)}px sans-serif`; ctx.fillText(c.def.name, px + 6, py - 6); }
    }
    ctx.restore();
  });
  // ---- panels
  game.addTab('contracts', 'Contracts', renderContracts);
  game.addTab('weather', 'Weather', renderWeather);
  // ---- sound: the wind rises with the storm
  game.addLoopGain(() => { const p = W.now, k = W.rate() > 0 ? Math.min(1, W.rate() / 2.5) : 0.05; return { wind: 0.03 + 0.09 * k, gale: p.id === 'storm' ? 0.12 : 0 }; });
  // ---- falling snow around the camera, drifting with the wind
  game.addFrame(dt => {
    if (game.state !== 'play' && game.state !== 'title') return;
    const P = game.particles, cm = W.rate(), wind = W.now.wind || 0; if (!P) return;
    P.wind[0] = 0.6 + wind * 4; P.wind[2] = wind * 1.5;
    sb.flakeAcc += dt * Math.min(420, cm * 160 + (cm > 0 ? 25 : 0));
    // flakes fall around and ahead of the camera, so the air in view is full of them
    const p = game.cam?.pos || e.player.position, yaw = e.player.yaw || 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    while (sb.flakeAcc >= 1) { sb.flakeAcc -= 1; const a = Math.random() * 6.283, r = 1.5 + Math.random() * 16, ahead = 6 * Math.random(); const x = p[0] + Math.cos(a) * r + fx * ahead, z = p[2] + Math.sin(a) * r + fz * ahead; P.emit(6, x, p[1] - 2 + Math.random() * 9, z, P.wind[0], -1.3 - Math.random() * 0.9 - wind * 1.2, P.wind[2], 5 + Math.random() * 2, 0.12 + Math.random() * 0.1, [1, 1, 1], 0.95); }
    // the sky closes in with the snow: denser, greyer fog and a paler sky in heavy snow and storms
    const env = game.renderer?.env; if (env) {
      sb.env = sb.env || { fogD: env.fogD, fog: [...env.fog], zenith: [...env.zenith], ambK: env.ambK };
      const k = Math.min(1, cm / 2.2), t = 1 - Math.exp(-dt * 0.6); sb.thick = (sb.thick ?? k) + (k - (sb.thick ?? k)) * t;
      const q = sb.thick, grey = [0.78, 0.81, 0.86];
      env.fogD = sb.env.fogD * (1 + q * 5);
      for (let i = 0; i < 3; i++) { env.fog[i] = sb.env.fog[i] + (grey[i] - sb.env.fog[i]) * q; env.zenith[i] = sb.env.zenith[i] + (0.62 - sb.env.zenith[i]) * q * 0.9; }
      env.ambK = sb.env.ambK * (1 - q * 0.15);
    }
  });
  // ---- feedback
  e.events.on('weather:phase', p => { if (game.state !== 'play') return; if (p.id === 'storm') game.toast('Storm coming over the pass', 'Heavy snow and wind. Salt the roads you can and keep the plows moving.', 'rare', '⚠'); else if (p.thaw) say('A thaw: slush now, ice when it freezes again', 3); });
  e.events.on('weather:glaze', () => { if (game.state === 'play') game.toast('Black ice', 'The thaw froze on every unsalted road. Ice needs a steel blade or a grader.', 'info', '❄'); });
  e.events.on('contract:open', c => { if (game.state === 'play') { au.play('sell'); game.toast(`${c.def.name} is open`, `${Math.round(C.cfg.openFraction * 100)}% clear. The town pays ${e.wallet.format(c.def.bonus * C.pay())} a minute while it stays that way.`, 'money', '✓'); } });
  e.events.on('contract:signed', c => { if (game.state === 'play' && !c.def.start) game.toast(`Contract: ${c.def.name}`, `${e.wallet.format(c.def.rate * C.pay())} for every kilogram of snow you move off it.`, 'info', '✎'); });
  e.events.on('world:extracted', ev => { if (ev.actor === 'player' && C.mode === 'throw' && e.stats.get('throwDistance') > 0 && game.state === 'play') throwPuff(game, ev); });
}

function throwPuff(game, ev) {
  const P = game.particles, e = game.engine, p = ev.point, yaw = e.player.yaw || 0, D = e.stats.get('throwDistance');
  const n = Math.min(24, 4 + Math.round(D * 1.2)), vx = Math.cos(yaw) * D * 0.9, vz = -Math.sin(yaw) * D * 0.9;
  for (let k = 0; k < n; k++) P.emit(0, p[0] + (Math.random() - 0.5) * 0.5, e.world.surfaceHeight(p[0], p[2]) + 0.4, p[2] + (Math.random() - 0.5) * 0.5, vx * (0.6 + Math.random() * 0.6), 3 + Math.random() * 2.5, vz * (0.6 + Math.random() * 0.6), 1.2, 0.07 + Math.random() * 0.06, [0.97, 0.98, 1], 0.95);
}

function renderContracts(g, body) {
  const e = g.engine, C = e.systems.contracts;
  const rows = C.list.map(c => {
    const tech = c.def.tech ? e.tech.node(c.def.tech) : null;
    const how = c.active ? `${Math.round(c.clear * 100)}% clear${C.salted(c) ? ' · salted' : ''}${c.ice > 0.02 ? ` · icy ${Math.round(c.ice * 100)}%` : ''}<div class="sb-bar"><i style="width:${Math.round(c.clear * 100)}%"></i></div>`
      : tech ? `Sign at the town hall (${e.wallet.format(tech.cost?.dollars || 0)})` : 'Not available';
    return `<tr class="${c.active ? '' : 'sb-off'}"><td><b>${esc(c.def.name)}</b><br><small>${esc(c.def.description || '')}</small></td><td>${e.wallet.format(c.def.rate * C.pay())}/kg<br><small>+${e.wallet.format((c.def.bonus || 0) * C.pay())}/min open</small></td><td>${how}</td><td>${e.wallet.format(c.paid)}<br><small>${fmtUnit(c.removed, 'kg')} moved</small></td></tr>`;
  }).join('');
  body.innerHTML = `<p>The town pays for every kilogram of snow that leaves a road under contract, and a bonus by the minute while the road is open (${Math.round(C.cfg.openFraction * 100)}% clear). Snow thrown back onto a road has to be cleared again before pay resumes. <b>F</b> switches between throwing snow aside and loading it to sell; <b>T</b> salts the road you are on.</p>
  <table class="sb-table"><tr><th>Road</th><th>Pays</th><th>Now</th><th>Earned</th></tr>${rows}</table>`;
}
function renderWeather(g, body) {
  const e = g.engine, W = e.systems.weather, f = e.stats.get('forecast') || 0, n = [0, 1, 3, 5, 8][Math.min(4, f)] ?? f;
  const list = W.forecast(n).map(p => `<div><b>${ICON[p.id] || ''} ${esc(p.label)}</b>in ${mmss(p.in)}<br><small>${p.rate > 0 ? `${(p.rate * W.intensity()).toFixed(1)} cm/min` : p.thaw ? 'melting, then ice' : 'no snow'} · ${mmss(p.dur)}</small></div>`).join('');
  body.innerHTML = `<p><b>${ICON[W.now.id] || ''} ${esc(W.now.label)}</b> for another ${mmss(W.now.dur - W.t)}${W.rate() > 0 ? `, ${W.rate().toFixed(1)} cm a minute` : ''}.</p>
  ${n ? `<div class="sb-forecast">${list}</div>` : '<p>You can only read the sky. A barometer at the garage would tell you what is coming.</p>'}
  <p><small>${fmtUnit(W.total, 'kg')} of snow has fallen on Harrow since you arrived. The storms ${W.intensity() > 1.05 ? `are ${Math.round((W.intensity() - 1) * 100)}% heavier than when you came` : W.intensity() < 0.95 ? 'have eased' : 'are what the old-timers call normal'}.</small></p>`;
}

export function register({ registries }) { registries.ui.register('snowbound', { install: installUi }); }
