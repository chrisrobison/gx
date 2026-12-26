// The nautical chart: what the survey has drawn so far, the contacts it turned up, contract
// areas and the course line. Used by the ocean view's minimap and by the chart panel tab.
// Presentation only; the one thing it writes is the course the player marks.

const RAMP = [[0, [214, 205, 160]], [6, [168, 214, 204]], [20, [112, 188, 200]], [45, [70, 150, 184]], [90, [46, 112, 160]], [200, [34, 78, 132]], [600, [24, 48, 100]], [1500, [18, 30, 70]], [4000, [10, 14, 38]]];
export function depthColour(d, level = 2) {
  let c = RAMP[RAMP.length - 1][1];
  for (let i = 1; i < RAMP.length; i++) if (d <= RAMP[i][0]) {
    const [a, ca] = RAMP[i - 1], [b, cb] = RAMP[i], t = Math.max(0, (d - a) / (b - a));
    c = ca.map((v, k) => v + (cb[k] - v) * t); break;
  }
  if (level < 2) c = c.map((v, k) => v * 0.55 + [217, 207, 174][k] * 0.45);    // soundings only: washed out
  if (level > 2 && (Math.round(d / 4) & 1)) c = c.map(v => v * 0.93);          // detail: contour bands
  return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
}

function island(ctx, I, X) {
  ctx.beginPath();
  for (let i = 0; i <= 64; i++) {
    const th = i / 64 * 6.2832, s = I.seed ?? 3, R = I.R * (1 + 0.05 * Math.sin(th * 3 + s) + 0.03 * Math.sin(th * 5 + s * 2.1) + 0.02 * Math.sin(th * 9 + s));
    const [u, v] = X(I.x + Math.cos(th) * R, I.z + Math.sin(th) * R);
    i ? ctx.lineTo(u, v) : ctx.moveTo(u, v);
  }
  ctx.fillStyle = '#b9b071'; ctx.strokeStyle = '#5c4a2a'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
}

const caches = new WeakMap();           // surveyed cells are drawn once per view, not every frame
function cells(survey, size, cx, cz, span) {
  let list = caches.get(survey); if (!list) caches.set(survey, list = new Map());
  const key = `${size}:${span}`, step = span / 32, ax = Math.round(cx / step) * step, az = Math.round(cz / step) * step;
  let c = list.get(key);
  if (c && c.ax === ax && c.az === az && c.version === survey.grid.version) return c;
  c ||= { canvas: document.createElement('canvas') };
  const wide = span * 1.1, px = Math.ceil(size * 1.1);
  c.canvas.width = c.canvas.height = px;
  const g = c.canvas.getContext('2d'), k = px / wide, w = survey.grid.cell * k;
  survey.grid.forEach((x, z, level, depth) => {
    const u = (x - ax) * k + px / 2, v = (z - az) * k + px / 2;
    if (u < -w || v < -w || u > px || v > px) return;
    g.fillStyle = depthColour(depth, level); g.fillRect(u, v, w + 0.6, w + 0.6);
  });
  Object.assign(c, { ax, az, wide, version: survey.grid.version });
  list.set(key, c);
  return c;
}

// Draws the chart into a size×size context centred on (cx, cz) and `span` metres across.
export function drawChart(ctx, size, engine, { cx, cz, span, full = false }) {
  const e = engine, survey = e.systems.chart, boat = e.systems.expedition.boat;
  const X = (x, z) => [((x - cx) / span + 0.5) * size, ((z - cz) / span + 0.5) * size];
  ctx.fillStyle = '#d9cfae'; ctx.fillRect(0, 0, size, size);
  if (survey) {
    const c = cells(survey, size, cx, cz, span), [u, v] = X(c.ax - c.wide / 2, c.az - c.wide / 2), w = c.wide / span * size;
    ctx.drawImage(c.canvas, u, v, w, w);
  }
  const grid = span > 2500 ? 500 : 100;
  ctx.strokeStyle = 'rgba(70,90,110,.2)'; ctx.lineWidth = 1;
  for (let gx = Math.ceil((cx - span / 2) / grid) * grid; gx < cx + span / 2; gx += grid) { const [u] = X(gx, 0); ctx.beginPath(); ctx.moveTo(u, 0); ctx.lineTo(u, size); ctx.stroke(); }
  for (let gz = Math.ceil((cz - span / 2) / grid) * grid; gz < cz + span / 2; gz += grid) { const [, v] = X(0, gz); ctx.beginPath(); ctx.moveTo(0, v); ctx.lineTo(size, v); ctx.stroke(); }
  for (const I of e.world.def.islands || []) island(ctx, I, X);
  if (survey && full) {
    ctx.setLineDash([7, 6]); ctx.lineWidth = 2;
    for (const c of survey.contracts()) {
      const [u, v] = X(c.area.x, c.area.z);
      ctx.strokeStyle = c.done ? 'rgba(30,120,60,.7)' : 'rgba(150,60,30,.8)';
      ctx.beginPath(); ctx.arc(u, v, c.area.r / span * size, 0, 6.29); ctx.stroke();
      ctx.fillStyle = '#3d220e'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(c.done ? '✓' : `${Math.min(99, Math.round(c.coverage / c.fraction * 100))}%`, u, v);
    }
    ctx.setLineDash([]);
  }
  if (survey) {
    for (const c of survey.contacts.values()) {
      const [u, v] = X(c.x, c.z); if (u < -8 || v < -8 || u > size + 8 || v > size + 8) continue;
      ctx.fillStyle = c.visited ? '#4c7a4a' : '#c8761e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(u, v - 7); ctx.lineTo(u + 7, v); ctx.lineTo(u, v + 7); ctx.lineTo(u - 7, v); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (full && span < 2500) { ctx.fillStyle = '#20140a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(c.visited ? survey.cfg.kinds[c.kind]?.name || '' : `${Math.round(c.depth)} m`, u, v + 19); }
    }
    if (survey.course) {
      const [u, v] = X(...survey.course), [bu, bv] = X(boat.x, boat.z);
      ctx.strokeStyle = '#c8321e'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(bu, bv); ctx.lineTo(u, v); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(u, v, 6, 0, 6.29); ctx.moveTo(u - 10, v); ctx.lineTo(u + 10, v); ctx.moveTo(u, v - 10); ctx.lineTo(u, v + 10); ctx.stroke();
    }
  }
  const fleet = e.systems.fleet;
  if (fleet) for (const a of fleet.agents) { const [u, v] = X(a.x, a.z); ctx.fillStyle = '#7a2fb0'; ctx.fillRect(u - 3, v - 3, 6, 6); }
  const [u, v] = X(boat.x, boat.z);
  ctx.save(); ctx.translate(u, v); ctx.rotate(-boat.yaw); ctx.fillStyle = '#c8321e'; ctx.fillRect(-4, -9, 8, 18); ctx.restore();
}

const SPANS = [['Near', 700], ['Region', 1800], ['Wide', 6000]];

// Adds the "Chart" tab to a game that has the chart system.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function installChartTab(game) {
  const e = game.engine, survey = e.systems.chart;
  game.addTab('chart', 'Chart', (g, body, panel) => {
    const span = panel.sub.span || 700, b = e.systems.expedition.boat;
    const rows = survey.contracts().map(c => `<div class="gx-item ${c.done ? 'done' : ''}"><b>${esc(c.title)}</b>${c.done ? '✓ Paid' : `${esc(e.wallet.format(c.reward))} · ${c.level > 1 ? 'needs sonar images' : 'soundings will do'}<div class="gx-prog"><i style="width:${Math.min(100, c.coverage / c.fraction * 100).toFixed(0)}%"></i></div>`}</div>`).join('');
    body.innerHTML = `<div class="gx-sub">${SPANS.map(([l, s]) => `<button class="gx-chip" data-span="${s}" aria-pressed="${s === span}">${l}</button>`).join('')}${survey.course ? '<button class="gx-chip" id="gx-nocourse" aria-pressed="false">Clear course</button>' : ''}</div>
      <div class="gx-mapwrap"><canvas width="704" height="704" id="gx-chart" aria-label="Chart. Click to mark a course."></canvas>
      <div style="flex:1 1 240px"><p>Click the chart to mark a course, then press <b>G</b> at the helm to steer for it. Orange diamonds are unvisited returns.</p>
      <p><small>${(survey.grid.known * survey.grid.cell ** 2 / 1e6).toFixed(2)} km² charted · ${survey.contacts.size} contacts · ${e.counters.sheets || 0} chart sheets drawn</small></p>${rows}</div></div>`;
    const cv = body.querySelector('#gx-chart');
    drawChart(cv.getContext('2d'), 704, e, { cx: b.x, cz: b.z, span, full: true });
    cv.onclick = ev => { const r = cv.getBoundingClientRect(); survey.setCourse(b.x + ((ev.clientX - r.left) / r.width - 0.5) * span, b.z + ((ev.clientY - r.top) / r.height - 0.5) * span); g.panel.render(); };
    body.querySelectorAll('[data-span]').forEach(n => n.onclick = () => { panel.sub.span = +n.dataset.span; panel.render(); });
    const clear = body.querySelector('#gx-nocourse'); if (clear) clear.onclick = () => { survey.setCourse(null); panel.render(); };
  });
}

// Adds the "Fleet" tab: hire and buy, then send each kind to the boat or to your mark.
export function installFleetTab(game) {
  const e = game.engine, fleet = e.systems.fleet;
  game.addTab('fleet', 'Crew', (g, body, panel) => {
    const boat = e.systems.expedition.boat, course = e.systems.chart?.course;
    const buy = id => { const n = e.tech.node(id), st = e.tech.status(id), lvl = e.tech.level(id), max = e.tech.maxLevel(n), miss = e.tech.missing(id);
      return st === 'owned' && lvl >= max ? '' : `<button class="gx-buy" data-buy="${id}" ${e.tech.canBuy(id) ? '' : 'disabled'}>${miss.length ? 'Needs ' + esc(miss.join(', ')) : `${lvl ? 'Another' : 'Get'} · <span class="num">${esc(e.tech.costText(id))}</span>`}</button>`; };
    const nodes = [...e.tech.nodes.values()].filter(n => n.track === 'fleet');
    body.innerHTML = `<p style="margin:0 0 8px">They work round a station: where the boat is now, or your mark on the chart. What they recover comes aboard.</p>
      <div class="gx-grid">${Object.entries(fleet.cfg.types).map(([id, T]) => `<div class="gx-item ${fleet.owned(id) ? '' : 'no'}"><b>${esc(T.name)} × ${fleet.owned(id)}</b>${esc(T.description)}<br><small>${esc(fleet.status(id))}</small>
        ${fleet.owned(id) ? `<div class="gx-btns"><button class="gx-small-btn" data-here="${id}">Work here</button>${course ? `<button class="gx-small-btn" data-mark="${id}">Work at the mark</button>` : ''}${fleet.stations[id] ? `<button class="gx-small-btn" data-back="${id}">Call back</button>` : ''}</div>` : ''}</div>`).join('')}</div>
      <h3 style="margin:14px 0 6px">Hire and buy</h3><div class="gx-grid">${nodes.map(n => `<div class="gx-item"><b>${esc(n.name)}</b>${esc(n.description)}<br>${buy(n.id) || '<small>✓ All you can have</small>'}</div>`).join('')}</div>`;
    const on = (sel, fn) => body.querySelectorAll(sel).forEach(b => b.onclick = () => { fn(b); panel.render(); });
    on('[data-buy]', b => g.buyTech(b.dataset.buy));
    on('[data-here]', b => fleet.deploy(b.dataset.here, boat.x, boat.z));
    on('[data-mark]', b => fleet.deploy(b.dataset.mark, ...course));
    on('[data-back]', b => fleet.recall(b.dataset.back));
  });
}
