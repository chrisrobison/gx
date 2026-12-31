// <gx-hud>: currency, stock, cargo bar, equipment, gauges, goal bar, crosshair, prompt,
// home arrow, world labels, floaters and toasts. It only reads engine state.

import { fmt, fmtFull, fmtUnit } from '../core/Quantity.js';
import { esc } from './Panels.js';
import './Minimap.js';

export class HudElement extends (globalThis.HTMLElement || Object) {
  connectedCallback() {
    if (this.built) return; this.built = true;
    this.innerHTML = `<div class="gx-labels"></div>
      <div class="gx-stats gx-p"><div class="gx-money num"></div><div class="gx-stock"></div>
        <div class="gx-lbl"><span class="gx-carry-name"></span><span class="gx-carry-txt num"></span></div><div class="gx-bar gx-carry"><i></i></div>
        <div class="gx-small gx-tool"></div><div class="gx-small gx-readout"></div><div class="gx-gauges"></div></div>
      <div class="gx-goal gx-p" hidden><div class="gx-lbl"></div><div class="num"></div><div class="gx-bar"><i></i></div><div class="gx-ticks"></div></div>
      <gx-minimap></gx-minimap><div class="gx-cross"></div><div class="gx-float"></div>
      <div class="gx-home" hidden><div class="rot"><svg viewBox="0 0 40 40"><path d="M20 3 L35 35 L20 27 L5 35 Z"/></svg></div><span class="num"></span></div>
      <div class="gx-prompt"></div><div class="gx-toasts" aria-live="polite"></div>`;
    this.q = s => this.querySelector(s); this.cache = new Map(); this.mapT = 0; this.labelEls = [];
  }
  txt(sel, s) { if (this.cache.get(sel) !== s) { this.cache.set(sel, s); this.q(sel).textContent = s; } }
  html(sel, s) { if (this.cache.get(sel) !== s) { this.cache.set(sel, s); this.q(sel).innerHTML = s; } }
  css(el, prop, v) { if (el.style[prop] !== v) el.style[prop] = v; }
  update(g, dt, frame) {
    const e = g.engine, cfg = e.def.ui?.hud || {}, carried = e.inventories.carried;
    this.txt('.gx-money', e.wallet.format(e.wallet.balance));
    this.html('.gx-stock', (cfg.storage || []).map(x => (typeof x === 'string' ? { resource: x } : x)).map(x => [x, e.inventories.storage.amount(x.resource)]).filter(([, q], i) => q > 0 || i === 0).map(([x, q]) => `<div class="gx-row"><span>${esc(x.label || e.catalog.name(x.resource))}</span><b class="num">${esc(fmtUnit(q, e.catalog.get(x.resource).unit))}</b></div>`).join(''));
    for (const el of this.querySelectorAll('.gx-carry, .gx-carry-name, .gx-carry-txt, .gx-tool, .gx-cross')) this.css(el, 'display', cfg.hideCargo || (cfg.hideTool && el.classList.contains('gx-tool')) ? 'none' : '');
    const rule = carried.rules[0], cap = carried.limit(rule), used = carried.used(rule), unit = rule.type === 'mass' ? ' kg' : '';
    // a limit on particular resources is counted in their unit (a bucket holds litres)
    const held = (rule.resources && e.catalog.get(rule.resources[0]).unit) || 'kg';
    this.txt('.gx-carry-name', g.equipped(cfg.carrySlot)?.name || g.term('cargo', 'Cargo'));
    this.txt('.gx-carry-txt', rule.type === 'mass' ? `${fmtUnit(used, held)} / ${fmtUnit(cap, held)}` : `${fmt(used)} / ${fmt(cap)}`);
    this.css(this.q('.gx-carry i'), 'width', (Math.min(1, used / cap) * 100).toFixed(1) + '%');
    this.q('.gx-carry').classList.toggle('full', carried.isFull());
    const tool = g.equipped(g.toolSlot());
    this.txt('.gx-tool', tool?.visual?.noAmount ? `${tool.name} in hand` : `${tool?.name || ''} · ${fmt(e.stats.get('extractionAmount'))}${unit} ${g.term('perAction', 'per scoop')}`);
    // what the crosshair is on (layered worlds name the surface material) plus extension lines
    const lines = [];
    if (frame.target && !frame.target.entityId && e.world.materialAt && e.world.strata) {
      const m = e.world.materialAt(frame.target.point);
      if (m) {
        const res = e.catalog.get(m.resource), shown = res.looksLike ? e.catalog.name(res.looksLike) : res.name;
        const miss = Object.entries(m.requires || {}).filter(([k, v]) => !(e.stats.get(k) >= v));
        lines.push(`<span class="gx-target">${esc(shown)}</span>${miss.length ? ` <span class="gx-warn">· needs ${esc(miss.map(([k, v]) => `${e.stats.label(k)} ${v}`).join(', '))}</span>` : ''}`);
      }
    }
    for (const f of g.ext?.hudLines || []) { const l = f(g, frame); if (l) lines.push(l); }
    this.html('.gx-readout', lines.join('<br>'));
    this.html('.gx-gauges', e.gaugeDefs.map(gd => { const max = e.gaugeMax(gd), v = e.gauges[gd.id] ?? max, inf = !Number.isFinite(max); return `<div class="gx-lbl"><span>${esc(gd.label)}</span><span class="num">${inf ? '∞' : Math.ceil(v) + ' s'}</span></div><div class="gx-bar gauge ${!inf && v / max < (gd.warnAt ?? 0.25) ? 'low' : ''}"><i style="width:${inf ? 100 : (v / max * 100).toFixed(1)}%"></i></div>`; }).join(''));
    // goal bar from the objective marked with hud
    const goal = e.objectives.list.find(o => o.id === cfg.goal) || e.objectives.list.find(o => o.hud);
    const gEl = this.q('.gx-goal');
    if (goal?.hud) {
      gEl.hidden = false; const h = goal.hud, v = h.counter ? e.counters[h.counter] || 0 : h.world ? e.world.metric(h.world) * (h.scale ?? 1) : 0, T = h.target ?? 1;
      this.txt('.gx-goal .gx-lbl', h.label || goal.title);
      this.txt('.gx-goal .num', h.percent ? `${(v / T * 100).toFixed(v / T < 0.01 ? 4 : 1)}%` : innerWidth < 760 ? `${fmt(v)} / ${fmt(T)}` : `${fmtFull(v)} / ${fmtFull(T)}`);
      const frac = h.log ? (v < 1 ? 0 : Math.min(1, Math.log10(v) / Math.log10(T))) : Math.min(1, v / T);
      this.css(this.q('.gx-goal .gx-bar i'), 'width', (frac * 100).toFixed(2) + '%');
      this.html('.gx-ticks', h.log ? '<span>1</span><span>1K</span><span>1M</span><span>1B</span><span>1T</span>' : (h.ticks || []).map(t => `<span>${esc(t)}</span>`).join(''));
    } else gEl.hidden = true;
    // crosshair
    this.q('.gx-cross').className = 'gx-cross ' + (frame.target && frame.targetOk ? 'ok' : frame.target ? '' : 'dim');
    // arrow home
    // a controller can point the arrow at something that moves (a boat) when there is no home facility
    const home = g.homeFacility() || g.controller.homeTarget?.(), hEl = this.q('.gx-home');
    if (home && g.state === 'play') {
      const p = e.player.position, hp = home.def.position, d = Math.hypot(p[0] - hp[0], p[1] - hp[1], p[2] - hp[2]);
      const show = d > (cfg.homeArrowDistance ?? 16); if (hEl.hidden === show) hEl.hidden = !show;
      if (show) {
        const rel = g.relativeBearing(hp);
        this.css(this.q('.gx-home .rot'), 'transform', `rotate(${(-rel * 180 / Math.PI).toFixed(0)}deg)`);
        this.txt('.gx-home .num', `${cfg.homeLabel || home.def.name} ${fmt(Math.round(d))} m`);
        hEl.classList.toggle('pulse', carried.isFull());
      }
    } else hEl.hidden = true;
    this.txt('.gx-prompt', frame.prompt || ''); this.q('.gx-prompt').classList.toggle('warn', !!frame.warn);
    // world labels: facilities and nearby identified sites
    const labels = [];
    for (const l of cfg.labels || []) {
      const f = l.facility ? e.processing.facilities.get(l.facility) : null;
      const p = f?.unlocked ? f.def.position : !l.facility ? l.position : null;
      if (p) labels.push({ text: l.text, p: [p[0], (p[1] || 0) + (l.height ?? 4), p[2]], cls: '' });
    }
    for (const d of e.discoveries.defs.values()) {
      if (e.discoveries.stateIndex(d.id) < 1 || d.type === 'artifact') continue;
      const s = e.discoveries.site(d.id); if (!s) continue; const p = e.world.sitePosition(s);
      labels.push({ text: e.discoveries.displayName(d.id), p: [p[0], p[1] + (d.labelHeight ?? 4), p[2]], cls: 'site', range: cfg.siteLabelRange ?? 90 });
    }
    const box = this.q('.gx-labels'); while (this.labelEls.length < labels.length) { const el = document.createElement('div'); el.className = 'gx-label'; box.appendChild(el); this.labelEls.push(el); }
    const cam = g.renderer.cam?.pos || [0, 0, 0];
    this.labelEls.forEach((el, i) => {
      const L = labels[i]; const d = L ? Math.hypot(cam[0] - L.p[0], cam[1] - L.p[1], cam[2] - L.p[2]) : 0;
      const pr = L && d < (L.range ?? 70) && g.state === 'play' ? g.renderer.project(L.p) : null;
      if (!pr) { if (!el.hidden) el.hidden = true; return; }
      if (el.hidden) el.hidden = false; if (el.textContent !== L.text) el.textContent = L.text; el.className = 'gx-label ' + L.cls;
      el.style.transform = `translate(${pr[0].toFixed(0)}px,${pr[1].toFixed(0)}px) translate(-50%,-100%)`;
    });
    this.mapT -= dt; if (this.mapT <= 0) { this.mapT = 0.25; this.q('gx-minimap').render(g); }
  }
  toast(title, sub = '', cls = '', ic = '!') {
    const t = document.createElement('div'); t.className = 'gx-toast ' + cls;
    t.innerHTML = '<div class="ic"></div><div><b></b><small></small></div>';
    if (ic.startsWith('<svg')) t.querySelector('.ic').innerHTML = ic; else t.querySelector('.ic').textContent = ic;
    t.querySelector('b').textContent = title; t.querySelector('small').textContent = sub;
    const box = this.q('.gx-toasts'); box.prepend(t); while (box.children.length > 4) box.lastChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 450); }, cls === 'story' ? 6500 : 4200);
  }
  floater(text, cls = '', x, y) {
    const s = document.createElement('span'); s.textContent = text; s.className = cls;
    s.style.left = (x ?? innerWidth / 2 + (Math.random() - 0.5) * 60) + 'px'; s.style.top = (y ?? innerHeight / 2 - 40) + 'px';
    this.q('.gx-float').appendChild(s); setTimeout(() => s.remove(), 1150);
  }
}
if (typeof customElements !== 'undefined' && !customElements.get('gx-hud')) customElements.define('gx-hud', HudElement);
