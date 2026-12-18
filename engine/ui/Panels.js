// The tabbed panel ("Glass & Gear", "Station terminal"...). Every tab is generated from the
// game definitions and reads engine state through public interfaces; actions go through engine
// methods (tech.buy, processing.enqueue/sell, discoveries.interact...).

import { fmt, fmtFull, fmtTime } from '../core/Quantity.js';
import { describe, progress } from '../core/Conditions.js';
import { STATES } from '../simulation/Discovery.js';
import { drawMap } from './Minimap.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = {
  carry: '<path d="M10 5h12l-2.5 5c5 2.5 7.5 7 7.5 11.5 0 5.5-4.5 7.5-11 7.5S5 27 5 21.5C5 17 7.5 12.5 12.5 10z"/>',
  tool: '<path d="M24 2l6 6-2.2 2.2-1.8-1.8-8.6 8.6 1.9 1.9c1 1 1 2.6 0 3.6l-5 5c-2.2 2.2-6.6 2.2-8.8 0s-2.2-6.6 0-8.8l5-5c1-1 2.6-1 3.6 0l1.9 1.9 8.6-8.6-1.8-1.8z"/>',
  gloves: '<path d="M9 30V15.5c0-1.4 1-2.5 2.2-2.5s2.3 1.1 2.3 2.5V7c0-1.4 1-2.5 2.2-2.5S18 5.6 18 7v6-8.5C18 3.1 19 2 20.2 2s2.3 1.1 2.3 2.5V13 7.5C22.5 6.1 23.5 5 24.7 5S27 6.1 27 7.5V20c0 4-1.5 7-4 8.5V30z"/>',
  feet: '<path d="M8 3h10v13l8.5 3.5c2 .8 3.5 2.7 3.5 5V29H4v-7.5L8 18z"/>',
  sight: '<circle cx="13" cy="13" r="8.5" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M19 19l9 9" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/>',
  ship: '<path d="M16 2l5 9v8l5 4v5l-5-2-2 4h-6l-2-4-5 2v-5l5-4v-8z"/>',
  scan: '<circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" stroke-width="3"/><path d="M16 16L26 9" stroke="currentColor" stroke-width="3"/><circle cx="16" cy="16" r="3"/>',
  gear: '<path d="M14 2h4l1 4 3 1 3-2 3 3-2 3 1 3 4 1v4l-4 1-1 3 2 3-3 3-3-2-3 1-1 4h-4l-1-4-3-1-3 2-3-3 2-3-1-3-4-1v-4l4-1 1-3-2-3 3-3 3 2 3-1z"/>',
  glyph: '<circle cx="16" cy="5" r="2.6"/><circle cx="26.5" cy="12.5" r="2.6"/><circle cx="22.5" cy="25" r="2.6"/><circle cx="9.5" cy="25" r="2.6"/><circle cx="5.5" cy="12.5" r="2.6"/>',
};
export const icon = k => `<svg viewBox="0 0 32 32">${ICON[k] || ICON.gear}</svg>`;
export function glyphSvg(game, id) { const p = game.engine.def.ui?.glyphs?.[id]; return `<svg viewBox="0 0 24 24"><path d="${esc(p || 'M4 12h16M12 4v16')}"/></svg>`; }

const TABS = {
  upgrades: { label: g => g.term('upgradesTab', 'Upgrades'), render: renderUpgrades },
  research: { label: g => g.term('researchTab', 'Research'), render: renderResearch },
  processing: { label: g => g.term('processingTab', 'Processing'), render: renderProcessing },
  market: { label: g => g.term('marketTab', 'Market'), render: renderMarket },
  journal: { label: g => g.term('journal', 'Journal'), render: renderJournal },
  goals: { label: () => 'Goals', render: renderGoals },
  stats: { label: () => 'Stats', render: renderStats },
  settings: { label: () => 'Settings', render: renderSettings },
};

export class Panel {
  constructor(game, root) {
    this.g = game; this.root = root; this.tab = null; this.sub = {};
  }
  tabDef(t) { return TABS[t] || this.g.ext?.tabs.get(t); }
  get tabs() { return (this.g.def.ui?.tabs || Object.keys(TABS)).filter(t => this.tabDef(t)); }
  open(tab) { this.tab = tab && this.tabs.includes(tab) ? tab : this.tab || this.tabs[0]; this.render(); }
  render() {
    const g = this.g, e = g.engine;
    this.root.querySelector('.gx-wallet .num').textContent = e.wallet.format(e.wallet.balance);
    const tabs = this.root.querySelector('.gx-tabs');
    tabs.innerHTML = this.tabs.map(t => `<button class="gx-tab" role="tab" data-t="${t}" aria-selected="${t === this.tab}">${esc(this.tabDef(t).label(g))}${t === 'journal' && g.unread ? '<span class="dot"></span>' : ''}</button>`).join('');
    tabs.querySelectorAll('.gx-tab').forEach(b => b.onclick = () => { this.tab = b.dataset.t; this.render(); });
    const body = this.root.querySelector('.gx-body'), y = body.scrollTop;
    this.tabDef(this.tab).render(g, body, this);
    body.scrollTop = y;
    if (this.tab === 'journal') g.unread = 0;
  }
  // number keys buy the next tier of each ladder on the upgrades tab
  key(n) { if (this.tab !== 'upgrades') return; const t = ladderTracks(this.g)[n - 1]; if (!t) return; const nx = this.g.engine.tech.ladderPosition(t.id).next; if (nx) this.g.buyTech(nx.id); }
}
const ladderTracks = g => g.engine.tech.tracks.filter(t => t.ladder);

function statLine(g, n) { return g.engine.tech.describeEffects(n.id).join(' · '); }
function itemStats(g, itemId) {
  const it = g.engine.equipment.items.get(itemId); if (!it) return '';
  const show = g.engine.def.ui?.itemStats?.[it.slot] || Object.keys(it.stats || {}).slice(0, 2);
  return show.map(k => `${esc(g.engine.stats.label(k))} ${fmt(it.stats[k] ?? 0)}${esc(g.engine.def.stats?.[k]?.unit ? ' ' + g.engine.def.stats[k].unit : '')}`).join(' · ');
}

function renderUpgrades(g, body) {
  const e = g.engine;
  body.innerHTML = '<div class="gx-ups">' + ladderTracks(g).map((t, n) => {
    const { current, next, all } = e.tech.ladderPosition(t.id);
    const curItem = current?.effects.find(x => x.type === 'equip')?.item;
    const pips = all.map(x => `<i class="${e.tech.has(x.id) ? 'on' : ''}"></i>`).join('');
    let nx = '<div class="next"><div class="nm">Maxed out</div><div class="ds">Nothing bigger exists. Yet.</div></div>';
    if (next) {
      const st = e.tech.status(next.id), item = next.effects.find(x => x.type === 'equip')?.item, miss = st === 'available' ? [] : e.tech.missing(next.id);
      nx = `<div class="next"><div class="nm">${esc(next.name)}</div><div class="ds">${esc(next.description)}</div><div class="st">${item ? itemStats(g, item) : esc(statLine(g, next))}</div>
        <button class="gx-buy" data-id="${next.id}" ${e.tech.canBuy(next.id) ? '' : 'disabled'}>${miss.length ? 'Needs ' + esc(miss.join(', ')) : `<span class="key">${n + 1}</span> Buy · <span class="num">${esc(e.tech.costText(next.id))}</span>`}</button></div>`;
    }
    return `<div class="gx-up"><div class="icon">${icon(t.icon)}</div><h3>${esc(t.name)}</h3><div class="cur">${esc(current?.name || '—')}${curItem ? ' · ' + itemStats(g, curItem) : ''}<div class="gx-pips">${pips}</div></div>${nx}</div>`;
  }).join('') + '</div>';
  body.querySelectorAll('.gx-buy').forEach(b => b.onclick = () => g.buyTech(b.dataset.id));
}

function depthOf(e, id, memo = new Map()) {
  if (memo.has(id)) return memo.get(id);
  const n = e.tech.node(id); const d = n.requires.length ? 1 + Math.max(...n.requires.filter(r => e.tech.node(r).track === n.track).map(r => depthOf(e, r, memo)), -1) : 0;
  memo.set(id, d); return d;
}
function renderResearch(g, body) {
  const e = g.engine, branches = e.tech.tracks.filter(t => !t.ladder);
  body.innerHTML = branches.map(t => {
    const nodes = [...e.tech.nodes.values()].filter(n => n.track === t.id && e.tech.status(n.id) !== 'hidden');
    if (!nodes.length) return '';
    const cols = []; for (const n of nodes) (cols[depthOf(e, n.id)] ||= []).push(n);
    return `<section class="gx-branch"><h3>${esc(t.name)}</h3><div class="gx-cols">${cols.filter(Boolean).map(col => `<div class="gx-col">${col.map(n => {
      const st = e.tech.status(n.id), lvl = e.tech.level(n.id), max = e.tech.maxLevel(n), miss = e.tech.missing(n.id), ex = e.tech.excludedBy(n.id);
      const btn = st === 'owned' ? '<div class="fx">✓ Done</div>' : st === 'excluded' ? `<div class="req">You chose ${esc(e.tech.name(ex))} instead</div>` :
        `<button class="gx-buy" data-id="${n.id}" ${e.tech.canBuy(n.id) ? '' : 'disabled'}>${st === 'available' ? `${n.repeatable && lvl ? 'Another' : 'Get it'} · <span class="num">${esc(e.tech.costText(n.id))}</span>` : 'Needs ' + esc(miss.join(', '))}</button>`;
      return `<div class="gx-node ${st}">${n.repeatable ? `<span class="lvl">${lvl}${Number.isFinite(max) ? '/' + max : ''}</span>` : ''}<div class="nm">${esc(n.name)}</div><div class="ds">${esc(n.description)}</div><div class="fx">${esc(statLine(g, n))}</div>${n.exclusiveGroup && st !== 'owned' && !ex ? '<div class="req">Choose one: this excludes its rival</div>' : ''}${btn}</div>`;
    }).join('')}</div>`).join('')}</div></section>`;
  }).join('') || '<p>No research is available yet.</p>';
  body.querySelectorAll('.gx-buy').forEach(b => b.onclick = () => g.buyTech(b.dataset.id));
}

function renderProcessing(g, body) {
  const e = g.engine, P = e.processing;
  const energyCap = e.stats.get('energyCapacity');
  let html = energyCap > 0 ? `<div class="gx-item" style="margin-bottom:10px"><b>Station power</b>${fmt(P.energy.stored)} / ${fmt(energyCap)} stored · +${fmt(e.stats.get('energyGeneration'))}/s<div class="gx-prog"><i style="width:${(P.energy.stored / energyCap * 100).toFixed(1)}%"></i></div></div>` : '';
  for (const f of P.facilities.values()) {
    if (f.def.kind !== 'processor' || !f.unlocked) continue;
    const hold = f.input.entries().map(([r, q]) => `${fmt(q)} ${esc(e.catalog.name(r))}`).join(', ') || 'empty';
    const job = f.queue[0];
    html += `<section class="gx-branch"><h3>${esc(f.def.name)} ${f.auto ? '<span class="gx-chip" aria-pressed="true">automatic</span>' : ''}</h3><p style="margin:0 0 8px">${esc(f.def.description || '')} <b>Hold:</b> ${esc(hold)}</p>`;
    if (f.queue.length) html += f.queue.map((j, i) => `<div class="gx-item">${i === 0 ? 'Working: ' : 'Queued: '}<b>${esc(P.recipeName(j.recipe))}</b> ${fmt(j.done)} / ${fmt(j.total)} batches${i === 0 ? `<div class="gx-prog"><i style="width:${(j.done / j.total * 100).toFixed(1)}%"></i></div>` : ''}</div>`).join('');
    html += '<div class="gx-grid" style="margin-top:8px">' + P.recipesFor(f.def.id).map(r => {
      const ok = P.recipeAvailable(r); if (!ok && r.locked) return '';
      const n = P.maxBatches(f.def.id, r), io = obj => Object.entries(obj).map(([k, v]) => `${fmt(v)} ${esc(e.catalog.name(k))}`).join(' + ');
      return `<div class="gx-item ${ok ? '' : 'no'}"><b>${esc(r.name)}</b>${io(r.inputs)} → ${io(r.outputs)}<br><small>${r.duration ? r.duration + ' s per batch' : 'instant'}${r.energy ? ` · ${r.energy} power` : ''}</small>
        ${ok ? `<button class="gx-small-btn" style="margin-top:6px" data-f="${f.def.id}" data-r="${r.id}" ${n >= 1 ? '' : 'disabled'}>${n >= 1 ? `Process ${fmt(n)}` : f.auto ? 'Runs automatically' : 'Nothing to process'}</button>` : `<small>Needs ${esc(describe(r.requires, e))}</small>`}</div>`;
    }).join('') + '</div>';
    if (P.availableRecipesFor(f.def.id).some(r => P.maxBatches(f.def.id, r) >= 1)) html += `<div class="gx-btns"><button class="gx-big" data-all="${f.def.id}">Process everything</button></div>`;
    html += '</section>';
    void job;
  }
  body.innerHTML = html || '<p>No processing facilities yet.</p>';
  body.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { e.processing.enqueue(b.dataset.f, b.dataset.r); g.audio.play('deposit'); g.panel.render(); });
  body.querySelectorAll('[data-all]').forEach(b => b.onclick = () => { for (const r of P.availableRecipesFor(b.dataset.all)) P.enqueue(b.dataset.all, r.id); g.audio.play('deposit'); g.panel.render(); });
}

function renderMarket(g, body) {
  const e = g.engine, mk = [...e.processing.facilities.values()].find(f => f.def.kind === 'market' && f.unlocked);
  if (!mk) { body.innerHTML = '<p>No market.</p>'; return; }
  const P = e.processing, rows = e.inventories.storage.entries().map(([r, q]) => ({ r, q, p: P.price(mk.def.id, r), src: 'storage' }));
  // raw material still waiting in a processor's hold can be sold as-is, at raw prices
  const holds = [...P.facilities.values()].filter(f => f.unlocked && f.def.kind === 'processor' && f.def.sellFromHold !== false);
  const raw = [];
  for (const f of holds) for (const [r, q] of f.input.entries()) { const p = P.price(mk.def.id, r); if (p > 0 && q > 1e-9) raw.push({ r, q, p, src: f.def.id }); }
  const row = x => `<tr><td>${esc(e.catalog.name(x.r))}</td><td class="n">${fmt(x.q)}</td><td class="n">${x.p > 0 ? esc(e.wallet.format(x.p)) : '—'}</td><td>${x.p > 0 ? `<button class="gx-small-btn" data-r="${x.r}" data-src="${x.src}">Sell all · ${esc(e.wallet.format(x.p * x.q))}</button>` : '<small>not for sale</small>'}</td></tr>`;
  body.innerHTML = `<p style="margin:0 0 8px">${esc(mk.def.description || '')} Some materials are worth keeping: research and construction use them.</p>
    <table class="gx-table"><thead><tr><th>Material</th><th class="n">In storage</th><th class="n">Price</th><th></th></tr></thead><tbody>${rows.map(row).join('') || '<tr><td colspan="4">Storage is empty. Process some salvage first.</td></tr>'}</tbody></table>
    <div class="gx-btns"><button class="gx-big" id="gx-sellsurplus" title="Keeps what available research and your recipes need">Sell surplus</button><button class="gx-big" id="gx-sellall" style="opacity:.9">Sell everything</button></div>
    ${raw.length ? `<h3 style="margin:14px 0 6px">Unprocessed, in the hold</h3><p style="margin:0 0 8px">Processing is usually worth far more, but raw material sells too.</p>
    <table class="gx-table"><thead><tr><th>Material</th><th class="n">In hold</th><th class="n">Raw price</th><th></th></tr></thead><tbody>${raw.map(row).join('')}</tbody></table>
    <div class="gx-btns"><button class="gx-big" id="gx-sellraw" style="opacity:.92">Sell the whole hold · ${esc(e.wallet.format(raw.reduce((s, x) => s + x.p * x.q, 0)))}</button></div>` : ''}`;
  // resources that available research or discoveries are waiting on, if the market sells them
  const need = P.researchReserve(), stock = e.stock(), short = Object.entries(need).map(([r, q]) => ({ r, n: q - stock.amount(r), p: P.buyPrice(mk.def.id, r) })).filter(x => x.n > 1e-9 && x.p > 0);
  if (short.length) body.insertAdjacentHTML('beforeend', `<h3 style="margin:14px 0 6px">Buy what research is waiting on</h3><p style="margin:0 0 8px">The exchange sells materials at ${fmt(mk.def.buyMarkup ?? 3)}× their price.</p><div class="gx-grid">${short.map(x => `<div class="gx-item"><b>${esc(e.catalog.name(x.r))}</b>${fmt(x.n)} short<br><button class="gx-small-btn" data-buy="${x.r}" data-n="${x.n}" ${e.wallet.canAfford(x.n * x.p) ? '' : 'disabled'}>Buy ${fmt(Math.ceil(x.n))} · ${esc(e.wallet.format(Math.ceil(x.n) * x.p))}</button></div>`).join('')}</div>`);
  body.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => { P.buy(mk.def.id, b.dataset.buy, Math.ceil(+b.dataset.n)); g.audio.play('buy'); g.panel.render(); });
  const inv = src => src === 'storage' ? e.inventories.storage : P.facility(src).input;
  body.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { P.sell(mk.def.id, b.dataset.r, Infinity, inv(b.dataset.src)); g.panel.render(); });
  body.querySelector('#gx-sellall').onclick = () => { P.sellList(mk.def.id, 'all'); g.panel.render(); };
  body.querySelector('#gx-sellsurplus').onclick = () => { P.sellList(mk.def.id, 'all', P.researchReserve()); g.panel.render(); };
  const sr = body.querySelector('#gx-sellraw'); if (sr) sr.onclick = () => { for (const x of raw) P.sell(mk.def.id, x.r, Infinity, inv(x.src)); g.panel.render(); };
}

function renderJournal(g, body, panel) {
  const e = g.engine, N = e.narrative, sub = panel.sub.journal || 'records';
  const chips = [['records', 'Records'], ['finds', 'Discoveries'], ['mysteries', 'Mysteries'], ['map', 'Map'], ['sets', 'Collections']];
  let html = `<div class="gx-sub">${chips.map(([k, l]) => `<button class="gx-chip" data-s="${k}" aria-pressed="${k === sub}">${l}</button>`).join('')}</div>`;
  if (sub === 'records') {
    const known = [...N.known.keys()].reverse();
    html += known.length ? known.map(id => { const x = N.entries.get(id); return `<div class="gx-entry ${esc(x.category)}">${glyphSvg(g, x.glyph)}<div><b>${esc(x.title)}</b><span class="cat">${esc(x.category)}</span><p>${esc(x.text)}</p></div></div>`; }).join('') : '<p>Nothing written down yet. Things worth noting turn up when you dig.</p>';
    const conns = N.activeConnections();
    if (conns.length) html += '<h3 style="margin:14px 0 8px">Connections</h3>' + conns.map(c => `<div class="gx-item done">${esc(N.entryTitle(c.a))} ↔ ${esc(N.entryTitle(c.b))}<br>${esc(c.text)}</div>`).join('');
  } else if (sub === 'finds') {
    const list = e.discoveries.list().filter(d => d.index > 0);
    html += list.length ? '<div class="gx-grid">' + list.map(d => { const hint = d.def.hints?.[d.state]; const nx = e.discoveries.nextStage(d.id);
      return `<div class="gx-item ${d.complete ? 'done' : ''}"><b>${esc(d.name)}</b>${esc(d.identified ? d.def.type : 'unidentified')} · ${esc(d.state)}<div class="gx-prog"><i style="width:${(d.index / d.def.final * 100).toFixed(0)}%"></i></div>${hint ? `<small>${esc(hint)}</small>` : nx?.stage?.type === 'interact' ? `<small>${esc(nx.stage.verb || 'Use it')} when you are there${nx.stage.when ? ' · needs ' + esc(describe(nx.stage.when, e)) : ''}</small>` : nx?.stage?.type === 'material-removed' ? '<small>Clear the material around it</small>' : nx?.stage?.type === 'dig' ? '<small>Dig right on top of it</small>' : nx?.stage?.type === 'when' ? `<small>Needs ${esc(describe(nx.stage.when, e))}</small>` : ''}</div>`; }).join('') + '</div>'
      : '<p>You have not found anything unusual yet.</p>';
    const hidden = e.discoveries.list().filter(d => d.index === 0).length;
    if (hidden) html += `<p style="margin-top:12px;opacity:.75">${hidden} more ${hidden === 1 ? 'thing is' : 'things are'} still waiting to be found.</p>`;
  } else if (sub === 'mysteries') {
    const ms = [...N.mysteries.values()].filter(m => N.mysteryStatus(m.id).visible);
    html += ms.length ? ms.map(m => { const s = N.mysteryStatus(m.id); return `<div class="gx-myst ${s.resolved ? 'solved' : ''}"><b>${esc(m.title)}</b> ${s.resolved ? '✓' : ''}<p style="margin:4px 0 0">${esc(m.question)}</p><ul>${m.clues.map(c => `<li>${N.hasEntry(c) ? esc(N.entryTitle(c)) : '<i>a clue you have not found</i>'}</li>`).join('')}</ul>${s.resolved && m.resolution ? `<p style="margin:6px 0 0"><b style="font-size:16px">${esc(N.entryTitle(m.resolution))}</b></p>` : ''}</div>`; }).join('') : '<p>No open questions yet.</p>';
  } else if (sub === 'map') {
    html += '<div class="gx-mapwrap"><canvas width="704" height="704" id="gx-bigmap"></canvas><div style="flex:1 1 240px"><p>Everything you have found, drawn where you found it. Squares are structures, circles are smaller finds; ? marks something not yet identified.</p></div></div>';
  } else {
    const sets = [...N.sets.values()];
    html += sets.map(s => { const p = N.setProgress(s.id); return `<div class="gx-myst ${N.setComplete(s.id) ? 'solved' : ''}"><b>${esc(s.name)}</b> ${p.done}/${p.total}<p style="margin:4px 0 0">${esc(s.description || '')}</p><div class="gx-prog"><i style="width:${(p.done / p.total * 100).toFixed(0)}%"></i></div></div>`; }).join('');
    const types = [...e.collectibles.types.values()];
    if (types.length) html += `<h3 style="margin:14px 0 8px">Finds</h3><div class="gx-grid">${types.map(t => e.collectibles.found[t.id] ? `<div class="gx-item"><span class="cnt">×${e.collectibles.found[t.id]}</span><b>${esc(t.name)}</b>${esc(t.description || '')}<br><small>Worth about ${esc(e.wallet.format(e.collectibles.value(t)))} now</small></div>` : '<div class="gx-item no"><b>???</b>Still out there somewhere.</div>').join('')}</div>`;
  }
  body.innerHTML = html;
  body.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { panel.sub.journal = b.dataset.s; panel.render(); });
  const cv = body.querySelector('#gx-bigmap'); if (cv) drawMap(cv.getContext('2d'), 704, g, { full: true });
}

function renderGoals(g, body) {
  const e = g.engine, O = e.objectives;
  body.innerHTML = O.list.filter(o => O.visible(o)).map(o => {
    const done = O.isComplete(o.id), p = O.progress(o.id);
    return `<div class="gx-myst ${done ? 'solved' : ''}"><b>${esc(o.title)}</b> ${done ? '✓' : ''} <small style="font-weight:900;opacity:.6;text-transform:uppercase">${esc(o.kind === 'victory' ? 'completion goal' : o.kind)}</small><p style="margin:4px 0 0">${esc(o.description || '')}</p>${done ? '' : `<div class="gx-prog"><i style="width:${(p * 100).toFixed(1)}%"></i></div><small>${esc(describe(o.when, e))}</small>`}</div>`;
  }).join('');
}

function renderStats(g, body) {
  const e = g.engine, c = e.counters, rem = e.world.metric('removedFraction');
  const rows = [['Time playing', fmtTime(e.time)], ['Trips home', fmtFull(c.trips || 0)], ['Material collected', fmt(c.extracted || 0)], ['Money earned', e.wallet.format(e.wallet.totalEarned)], ['Money spent', e.wallet.format(e.wallet.totalSpent)], ['Finds', fmtFull(c.finds || 0)], ['Machines working', fmtFull(e.automation.count())], ['Delivered by machines', fmt(c['automation:delivered'] || 0)], ['World cleared', (rem * 100).toFixed(rem < 0.01 ? 6 : 2) + '%'], ['Journal entries', fmtFull(e.narrative.known.size)]];
  const produced = Object.entries(c).filter(([k]) => k.startsWith('produced:')).map(([k, v]) => [e.catalog.name(k.slice(9)) + ' made', fmt(v)]);
  body.innerHTML = `<div class="gx-statgrid">${[...rows, ...produced].map(([a, b]) => `<div>${esc(a)}<b>${esc(b)}</b></div>`).join('')}</div>`;
}

function renderSettings(g, body) {
  const S = g.settings, flight = !!g.controller.toggle;
  body.innerHTML = `<div class="gx-set">
    <label for="gx-sens">Mouse sensitivity</label><input type="range" id="gx-sens" min="0.3" max="3" step="0.1" value="${S.sens}">
    <label for="gx-vol">Volume</label><input type="range" id="gx-vol" min="0" max="1" step="0.05" value="${S.vol}">
    <label for="gx-inv">Invert mouse Y</label><input type="checkbox" id="gx-inv" ${S.invert ? 'checked' : ''}>
    ${flight ? `<label>Flight assist (F)</label><button class="gx-small-btn" id="gx-assist">${g.controller.assist ? 'On' : 'Off'}</button><label>View (V)</label><button class="gx-small-btn" id="gx-stab">${g.controller.stabilized ? 'Stabilised' : 'Free rotation'}</button>` : ''}
    <h3 style="grid-column:1/-1;margin:10px 0 0">Saves</h3>
    <label>Export this game</label><button class="gx-small-btn" id="gx-export">Copy save to clipboard</button>
    <textarea id="gx-savetext" placeholder="Your save appears here, or paste one to import" aria-label="Save text"></textarea>
    <label for="gx-file">Import from file</label><input type="file" id="gx-file" accept=".json,.txt,application/json">
    <span></span><button class="gx-small-btn" id="gx-import">Import pasted save</button>
    </div><p class="gx-note" id="gx-savemsg"></p>
    <button class="gx-link" id="gx-reset">Start over from nothing…</button>`;
  const $ = id => body.querySelector('#' + id), msg = t => { $('gx-savemsg').textContent = t; };
  $('gx-sens').oninput = ev => { S.sens = +ev.target.value; g.saveSettings(); };
  $('gx-vol').oninput = ev => { S.vol = +ev.target.value; S.mute = false; g.audio.volume(); g.saveSettings(); };
  $('gx-inv').onchange = ev => { S.invert = ev.target.checked; g.saveSettings(); };
  if (flight) { $('gx-assist').onclick = () => { g.toast(g.controller.toggle('assist'), '', '', '✈'); g.panel.render(); }; $('gx-stab').onclick = () => { g.toast(g.controller.toggle('stabilize'), '', '', '✈'); g.panel.render(); }; }
  $('gx-export').onclick = async () => { const t = g.saves.exportText(g.engine); $('gx-savetext').value = t; try { await navigator.clipboard.writeText(t); msg('Copied. Keep it somewhere safe.'); } catch { msg('Copy the text in the box above.'); } };
  const imp = text => { try { g.importSave(text); msg('Save loaded.'); } catch (err) { msg(err.message); } };
  $('gx-import').onclick = () => imp($('gx-savetext').value.trim());
  $('gx-file').onchange = async ev => { const f = ev.target.files?.[0]; if (f) imp((await f.text()).trim()); };
  $('gx-reset').onclick = () => g.confirmReset();
}
