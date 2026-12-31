// Browser runtime: connects the headless Engine to rendering, input, audio and UI. Everything
// game-specific arrives through the bundle (definitions + extension registries).

import { Engine } from './core/Engine.js';
import { SaveManager } from './core/SaveManager.js?v=save-recovery-1';
import { loadGameBrowser } from './core/GameLoader.js?v=loader-retry-1';
import { fmt } from './core/Quantity.js';
import { evaluate, describe } from './core/Conditions.js';
import { STATES } from './simulation/Discovery.js';
import { Renderer } from './rendering/Renderer.js';
import { AssetLibrary } from './rendering/Assets.js';
import { Particles } from './rendering/Particles.js';
import { Viewmodel } from './rendering/Viewmodel.js';
import { HeightfieldView } from './rendering/HeightfieldView.js?v=decor-defaults-1';
import { FreeSpaceView } from './rendering/FreeSpaceView.js';
import { M4 } from './rendering/Geometry.js';
import { Input } from './input/Input.js';
import { GroundController } from './input/GroundController.js';
import { FlightController } from './input/FlightController.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { Panel, esc, glyphSvg } from './ui/Panels.js';
import { unb64 } from './world/HeightfieldWorld.js';
import './ui/Hud.js?v=landmark-labels-1';

const STEP = 1 / 30;
const VIEWS = { heightfield: HeightfieldView, 'free-space': FreeSpaceView };
const CONTROLLERS = { ground: GroundController, flight: FlightController };

export async function bootGame(base, root) {
  const loaded = await loadGameBrowser(base);
  // ocean rendering is large and WebGL2: only the games that ask for it pay for it
  if (loaded.bundle.game.presentation?.renderer === 'ocean') (await import('./rendering/ocean/install.js')).install(loaded.registries);
  const game = new Game(loaded, root);
  game.start();
  return game;
}

export class Game {
  constructor({ bundle, registries, legacySaves }, root) {
    this.bundle = bundle; this.registries = registries; this.def = bundle.game; this.root = root;
    this.touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    if (this.touch) document.body.classList.add('touch');
    this.settings = { sens: 1, vol: 0.7, invert: false, mute: false };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('gx-settings') || '{}')); } catch { /* defaults */ }
    this.applyTheme(this.def.ui?.theme || {});
    this.buildDom();
    // a game may name its own renderer (presentation.renderer); everyone else gets the WebGL1 one
    const pres = this.def.presentation || {}, make = pres.renderer ? registries.renderers.get(pres.renderer) : null;
    this.renderer = make ? make(this.canvas, pres) : new Renderer(this.canvas, pres);
    this.canvas = this.renderer.canvas;
    this.renderer.loadGroundTextures(bundle.base, this.def.presentation?.terrain?.textures);
    this.audio = new AudioEngine(this.def.audio, this.settings);
    this.input = new Input(this.canvas, { touch: this.touch, onLockLost: why => { if (this.state === 'play') { this.setState('pause'); if (why === 'retry') this.$('.gx-pausenote').textContent = 'Click the button again to grab the mouse.'; } }, onNotice: (t, s) => this.toast(t, s, '', '↔') });
    this.input.onKey(ev => this.onKey(ev));
    this.saves = new SaveManager({ gameId: this.def.id, contentVersion: this.def.version, seed: this.def.seed, legacy: legacySaves });
    this.time = 0; this.acc = 0; this.state = 'title'; this.unread = 0; this.actTimer = 0; this.grainAcc = 0; this.grainT = 0; this.msg = ''; this.msgT = 0; this.bonk = 0; this.saveT = 15; this.beepT = 0; this.sellAcc = 0;
    const loaded = this.saves.loadEngine(state => this.makeEngine(state));
    this.hasSave = loaded.hasSave;
    this.recovery = loaded.recovery;
    this.setEngine(loaded.engine);
    this.legacy = !this.hasSave && !this.recovery ? this.saves.findLegacy() : null;
  }
  makeEngine(state = null) { return new Engine(this.bundle, { registries: this.registries, state }); }
  $(s) { return this.root.querySelector(s); }
  term(k, d) { return this.def.ui?.terms?.[k] ?? d; }
  applyTheme(t) {
    const r = document.documentElement.style, map = { ink: 'ink', panel: 'panel', line: 'line', gold: 'gold', glass: 'glass', accent: 'accent', accentDark: 'accent-dark', card: 'card', cardInk: 'card-ink', soft: 'soft', cline: 'cline', titleGradient: 'title-gradient', titleShadow: 'title-shadow', titleColor: 'title-color', titleAccent: 'title-accent', good: 'good' };
    for (const [k, v] of Object.entries(map)) if (t[k]) r.setProperty('--gx-' + v, t[k]);
    if (t.line) r.setProperty('--gx-cline', t.line);
    if (t.font) r.setProperty('--gx-font', `"${t.font}"`); if (t.display) r.setProperty('--gx-display', `"${t.display}"`);
    if (t.fontsUrl && !document.querySelector(`link[href="${t.fontsUrl}"]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = t.fontsUrl; document.head.appendChild(l); }
    document.title = this.def.title;
  }
  buildDom() {
    const d = this.def, ui = d.ui || {}, title = ui.title || {};
    this.root.classList.add('gx');
    this.root.innerHTML = `<canvas class="gx-view"></canvas><gx-hud hidden></gx-hud>
      <div class="gx-ov gx-title"><div class="inner"><h1>${esc(title.heading?.[0] || d.title)}${title.heading?.[1] ? `<span>${esc(title.heading[1])}</span>` : ''}</h1>
        <p class="tag">${esc(d.tagline || d.description || '')}</p><div class="info"></div>
        <div class="gx-btns"><button class="gx-big gx-start"></button><button class="gx-big alt gx-new" hidden>New game</button><a class="gx-big alt" href="./" style="text-decoration:none;display:inline-grid;place-items:center">All games</a></div>
        <button class="gx-big alt gx-recover" hidden>Download original save</button>
        <div class="ctrl">${(d.controls || []).map(([k, v]) => `<span>${k.split(' ').map(x => `<span class="key">${esc(x)}</span>`).join('')} ${esc(v)}</span>`).join('')}</div></div></div>
      <div class="gx-ov gx-pause" hidden><div class="gx-card"><h2>Paused</h2><p>${esc(ui.pauseText || 'Take a breath. Everything waits for you.')}</p><div class="gx-btns"><button class="gx-big gx-resume">Back to it</button><button class="gx-big alt gx-menu">${esc(this.term('menu', 'Menu'))}</button></div><p class="gx-note gx-pausenote"></p></div></div>
      <div class="gx-ov gx-panel" hidden><div class="gx-card" role="dialog" aria-label="${esc(this.term('shop', 'Menu'))}"><div class="gx-head"><h2>${esc(this.term('shop', 'Menu'))}</h2><div class="gx-wallet"><span>${esc(this.term('walletLabel', 'Cash'))}</span><span class="num"></span></div></div>
        <div class="gx-tabs" role="tablist"></div><div class="gx-body"></div><div class="gx-foot"><span><span class="key">1</span>–<span class="key">5</span> buy upgrades · <span class="key">E</span> closes · <span class="key">J</span> journal</span><button class="gx-big gx-close">Back</button></div></div></div>
      <div class="gx-ov gx-confirm" hidden><div class="gx-card" style="max-width:460px"><h2>Start over?</h2><p>This wipes your money, upgrades, discoveries and every change to the world.</p><div class="gx-btns"><button class="gx-big gx-yes">Wipe and restart</button><button class="gx-big alt gx-no">Keep playing</button></div></div></div>
      <div class="gx-ov gx-win" hidden><div class="gx-card"><h2 class="gx-wintitle"></h2><p class="gx-wintext"></p><div class="gx-statgrid gx-winstats"></div><div class="gx-btns"><button class="gx-big gx-wingo">Keep going</button></div></div></div>
      <div class="gx-touch" hidden><div class="gx-stick"><i></i></div><button class="gx-tb primary">${esc(this.term('touchPrimary', 'DIG'))}</button><button class="gx-tb jump">JUMP</button><button class="gx-tb down" hidden>DOWN</button><button class="gx-tb act">USE</button><button class="gx-tb journal">LOG</button></div>`;
    this.canvas = this.$('canvas'); this.hud = this.$('gx-hud');
    this.panel = new Panel(this, this.$('.gx-panel'));
    this.$('.gx-start').onclick = () => this.startFromTitle();
    this.$('.gx-new').onclick = () => this.confirmReset();
    this.$('.gx-resume').onclick = () => this.play();
    this.$('.gx-menu').onclick = () => this.openPanel('settings');
    this.$('.gx-close').onclick = () => this.play();
    this.$('.gx-recover').onclick = () => {
      const url = URL.createObjectURL(new Blob([this.recovery.text], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = `${this.def.id}-recovery.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    this.$('.gx-yes').onclick = () => this.resetGame();
    this.$('.gx-no').onclick = () => this.setState(this.prevState || 'title');
    this.$('.gx-wingo').onclick = () => this.play();
  }
  // ---------------------------------------------------------------- engine wiring
  setEngine(engine) {
    this.engine = engine; const e = engine;
    this.assets = new AssetLibrary(this.renderer, this.registries.assets, this.bundle.assets || {}, { world: e.world, engine: e });
    this.particles = new Particles(2500, { gravity: e.def.world.gravity ?? 9, ground: e.world.surfaceHeight ? (x, z) => e.world.surfaceHeight(x, z) : null });
    this.view = new (VIEWS[e.def.world.adapter] || this.registries.views.get(e.def.world.adapter))(this);
    this.controller = this.makeController();
    this.viewmodel = new Viewmodel(this.renderer, this.assets);
    // extension UI: games add panels, key actions, minimap layers and HUD lines through
    // registries.ui plugins ({ install(game) }), re-installed whenever a new engine is set
    this.ext = { tabs: new Map(), actions: [], mapLayers: [], hudLines: [], loopGains: [], frames: [] };
    this.$('.gx-touch')?.querySelectorAll('.gx-tb.ext').forEach(b => b.remove());
    for (const id of this.registries.ui.ids()) this.registries.ui.get(id).install?.(this);
    const labels = this.controller.touchLabels?.() || {};
    if (this.touch) { this.$('.gx-tb.jump').textContent = labels.jump || 'JUMP'; this.$('.gx-tb.down').hidden = !labels.down; this.$('.gx-tb.primary').hidden = labels.primary === false; this.$('.gx-touch').classList.toggle('vertical', !!labels.down); }
    if (this.touch && !this.touchBound) { this.touchBound = true; const q = s => this.$('.gx-tb.' + s); this.input.bindTouch(this.$('.gx-stick'), { primary: q('primary'), jump: q('jump'), down: q('down'), act: q('act'), journal: q('journal') }); }
    const ev = e.events, P = this.particles;
    // deliveries are summed for a moment so a stream of small drop-offs reads as one number
    ev.on('facility:deposit', ({ moved }) => {
      if (!this.depAcc) { this.depAcc = {}; this.depT = 0.6; this.audio.play('deposit'); }
      for (const [r, q] of Object.entries(moved)) this.depAcc[r] = (this.depAcc[r] || 0) + q;
      this.saveSoon();
    });
    ev.on('facility:produced', ({ outputs, batches }) => { if (this.state === 'play' && !this.prodShown) { this.prodShown = true; setTimeout(() => { this.prodShown = false; }, 300); this.floater('→ ' + Object.entries(outputs).map(([r, q]) => `${fmt(q * batches)} ${e.catalog.name(r)}`).join(', '), 'glass', innerWidth / 2, innerHeight / 2 - 80); } });
    ev.on('market:sold', ({ value }) => { this.sellAcc += value; });
    ev.on('tech:acquired', ({ node, cost }) => { if (!Object.keys(cost).length) return; this.audio.play('buy'); this.toast('Got ' + node.name, e.tech.describeEffects(node.id).join(' · '), '', '+'); this.saveSoon(); });
    ev.on('collectible:found', ({ def, value, pos, lucky }) => {
      this.audio.play((def.rarity || 1) >= 3 ? 'find-rare' : 'find');
      P.burst(3, [pos[0], (e.world.surfaceHeight ? e.world.surfaceHeight(pos[0], pos[2]) : pos[1]) + 0.4, pos[2]], 30 + (def.rarity || 1) * 15, { speed: 3, up: 4, life: 1.2, size: 0.1, col: [1, 0.85, 0.35] });
      this.toast((lucky ? 'Lucky find! ' : '') + def.name, `+${e.wallet.format(value)} · ${def.description || ''}`, (def.rarity || 1) >= 3 ? 'rare' : '', def.name.split(' ').map(s => s[0]).join('').slice(0, 2));
      this.floater('+' + e.wallet.format(value), 'money');
    });
    ev.on('discovery:state', ({ id, state, def, cause }) => {
      if (cause === 'initial' || cause === 'restore') return;
      if (cause === 'auto' && !def.hints?.[state]) { this.saveSoon(); return; } // undefined stages pass silently
      const name = e.discoveries.displayName(id), txt = def.hints?.[state] || { detected: 'You spotted something.', exposed: 'Uncovered.', accessible: 'It can be opened now.', investigated: 'Investigated.', understood: 'Understood.' }[state];
      if (['detected', 'exposed', 'investigated', 'understood', 'accessible'].includes(state)) { this.toast(name, txt, 'story', glyphSvg(this, def.glyph || (def.type === 'artifact' ? 'five-dots' : 'eye'))); if (state !== 'detected') this.audio.play('discovery'); }
      this.saveSoon();
    });
    ev.on('journal:entry', ({ entry }) => { this.unread++; this.toast('Journal: ' + entry.title, this.touch ? 'Tap LOG to read it.' : 'Press J to read it.', 'story', glyphSvg(this, entry.glyph)); this.audio.play('journal'); });
    ev.on('mystery:resolved', ({ mystery }) => { this.toast('Solved: ' + mystery.title, 'A question answered. See your journal.', 'story', '✓'); });
    ev.on('set:complete', ({ set }) => this.toast('Collection complete: ' + set.name, '', 'rare', '★'));
    ev.on('objective:complete', ({ objective }) => { if (objective.kind === 'victory') { this.won = objective; setTimeout(() => this.showWin(objective), 1200); } else this.toast('Goal: ' + objective.title, 'Done.', '', '✓'); });
    ev.on('notify', ({ title, text, kind }) => this.toast(title, text || '', kind === 'warn' ? 'warn' : '', kind === 'warn' ? '!' : 'i'));
    ev.on('player:recalled', ({ message }) => { this.toast(message || 'Emergency recall', 'You were towed home. Some cargo was lost and left drifting.', 'warn', '!'); this.controller = this.makeController(); });
    ev.on('world:revealed', () => this.toast(this.term('revealed', 'Something was hidden in there'), this.term('revealedSub', 'Take a closer look.'), 'story', '?'));
    ev.on('tech:unlocked', id => this.toast('New research: ' + e.tech.name(id), 'Something you found made this possible.', 'story', '★'));
    this.updateTitle();
  }
  makeController() { const id = this.engine.def.player.controller; return new (CONTROLLERS[id] || this.registries.controllers.get(id))(this); }
  equipped(slot) { return slot ? this.engine.equipment.equipped(slot) : null; }
  addTab(id, label, render) { this.ext.tabs.set(id, { label: typeof label === 'function' ? label : () => label, render }); }
  addMapLayer(fn) { this.ext.mapLayers.push(fn); }
  addHudLine(fn) { this.ext.hudLines.push(fn); }
  // fn(game, dt) -> { loopId: gain } each frame (e.g. a river that gets louder as you approach)
  addLoopGain(fn) { this.ext.loopGains.push(fn); }
  // fn(dt) every frame, in every state (overlays, timers)
  addFrame(fn) { this.ext.frames.push(fn); }
  // { id, key: 'KeyQ', label, touchLabel?, run(game), hint? } — runs in play state on its key or touch button
  addAction(a) {
    this.ext.actions.push(a);
    if (this.touch && a.touchLabel) {
      const b = document.createElement('button'), n = this.ext.actions.filter(x => x.touchLabel).length - 1;
      b.className = 'gx-tb ext'; b.textContent = a.touchLabel; b.style.cssText = `right:${28 + n * 76}px;bottom:${232}px;width:64px;height:64px;font-size:13px`;
      b.addEventListener('pointerdown', ev => { ev.preventDefault(); if (this.state === 'play') a.run(this); });
      this.$('.gx-touch').appendChild(b);
    }
  }
  homeFacility() { const id = this.def.ui?.hud?.home; return id ? this.engine.processing.facilities.get(id) : null; }
  relativeBearing(p) {
    const P = this.engine.player.position, fwd = this.controller.forward, yaw = Math.atan2(-fwd[0], -fwd[2]);
    let rel = Math.atan2(-(p[0] - P[0]), -(p[2] - P[2])) - yaw; return Math.atan2(Math.sin(rel), Math.cos(rel));
  }
  // ---------------------------------------------------------------- states
  setState(s) {
    if (s === 'confirm') this.prevState = this.state;
    this.state = s;
    this.$('.gx-title').hidden = s !== 'title'; this.$('.gx-pause').hidden = s !== 'pause'; this.$('.gx-panel').hidden = s !== 'panel';
    this.$('.gx-win').hidden = s !== 'win'; this.$('.gx-confirm').hidden = s !== 'confirm';
    this.hud.hidden = s === 'title' || (s === 'confirm' && this.prevState === 'title');
    this.$('.gx-touch').hidden = !(this.touch && s === 'play');
    this.input.active = s === 'play';
    if (s !== 'play') { this.input.reset(); this.input.unlock(); }
    if (this.touch && s === 'play') this.input.fallback = true;
  }
  play() { this.audio.init(); this.$('.gx-pausenote').textContent = ''; this.setState('play'); this.input.lock(); }
  startFromTitle() {
    if (this.recovery) {
      // If storage is full, keep the original autosave and disable automatic overwrites.
      this.recoverySaveBlocked = !this.saves.preserveRecovery(this.recovery.text);
      if (this.recoverySaveBlocked) this.toast('Automatic saving paused', 'Download your original save from the title screen before freeing browser storage.', '', '★');
    }
    if (!this.hasSave && this.legacy) {
      try { this.setEngine(this.makeEngine(this.legacy.convert(this.legacy.raw, { makeEngine: () => this.makeEngine(), unb64 }).state)); this.toast('Welcome back', 'Your desert from the original version was carried over.', 'rare', '★'); }
      catch (err) { console.warn('Legacy save not converted:', err); }
      this.legacy = null; this.hasSave = true; this.saveNow();
    }
    this.play();
  }
  updateTitle() {
    const e = this.engine, t = this.def.ui?.title || {};
    this.$('.gx-start').textContent = this.recovery ? 'Start fresh' : this.hasSave ? t.continue || 'Continue' : this.legacy ? 'Continue your original game' : t.button || 'Start';
    this.$('.gx-new').hidden = !this.hasSave;
    this.$('.gx-recover').hidden = !this.recovery;
    this.$('.gx-title .info').textContent = this.recovery ? `Your saved game could not be restored: ${this.recovery.message}. Download the original save for recovery, or start fresh. The original is kept in this browser.` : this.hasSave ? `Saved: ${e.wallet.format(e.wallet.balance)}, ${fmt(e.time / 60)} minutes played, ${e.narrative.known.size} journal entries.` : this.legacy ? 'A save from the original single-file version was found. It will be converted.' : '';
  }
  openPanel(tab) { this.setState('panel'); this.panel.open(tab); }
  confirmReset() { this.setState('confirm'); }
  resetGame() {
    if (this.recovery && !this.saves.preserveRecovery(this.recovery.text)) {
      this.toast('Original save kept', 'Free browser storage before starting over.', '', '★');
      return;
    }
    this.saves.clear(); this.recovery = null; this.recoverySaveBlocked = false;
    this.hasSave = false; this.legacy = null; this.won = null;
    this.setEngine(this.makeEngine()); this.saveNow(); this.play();
  }
  importSave(text) {
    const s = this.saves.parse(text), engine = this.makeEngine(s.state);
    if (this.recovery && !this.saves.preserveRecovery(this.recovery.text)) throw new Error('Could not preserve your original save. Free browser storage before importing.');
    this.setEngine(engine); this.recovery = null; this.recoverySaveBlocked = false; this.hasSave = true; this.updateTitle(); this.saveNow();
  }
  saveSoon() { this.saveT = Math.min(this.saveT, 2); }
  saveNow() { if (!this.recoverySaveBlocked && !(this.recovery && this.state === 'title') && (this.state !== 'title' || this.hasSave)) this.saves.write(this.engine); }
  saveSettings() { try { localStorage.setItem('gx-settings', JSON.stringify(this.settings)); } catch { /* none */ } }
  showWin(o) {
    const e = this.engine;
    this.$('.gx-wintitle').textContent = o.winTitle || o.title; this.$('.gx-wintext').textContent = o.winText || o.description || '';
    this.$('.gx-winstats').innerHTML = [['Time', `${fmt(e.time / 60)} min`], ['Earned', e.wallet.format(e.wallet.totalEarned)], ['Trips', fmt(e.counters.trips || 0)], ['Finds', fmt(e.counters.finds || 0)], ['Machines', fmt(e.automation.count())], ['Journal', fmt(e.narrative.known.size)]].map(([a, b]) => `<div>${esc(a)}<b>${esc(b)}</b></div>`).join('');
    this.setState('win'); this.audio.play('discovery');
  }
  toast(t, s, c, i) { this.hud.toast(t, s, c, i); }
  floater(t, c, x, y) { if (this.state === 'play') this.hud.floater(t, c, x, y); }
  buyTech(id) { const ok = this.engine.tech.buy(id); if (ok) this.panel.render(); return ok; }
  // ---------------------------------------------------------------- input
  onKey(ev) {
    const c = ev.code;
    // browser shortcuts and auto-repeat are not game input (Ctrl is also a flight key, so it still works in play)
    if (ev.repeat || ev.metaKey || ev.altKey || (ev.ctrlKey && this.state !== 'play')) return;
    if (c === 'KeyM') { this.settings.mute = !this.settings.mute; this.audio.volume(); this.saveSettings(); this.toast(this.settings.mute ? 'Sound off' : 'Sound on', 'Press M to toggle', '', '♪'); return; }
    if (c === 'Backquote' && this.devEnabled()) { this.toggleDev(); return; }
    if (this.state === 'panel') {
      if (c === 'KeyE' || c === 'Escape') this.play();
      else if (c === 'KeyJ') { this.panel.tab = 'journal'; this.panel.render(); }
      else { const n = parseInt(ev.key, 10); if (n >= 1 && n <= 9) this.panel.key(n); }
    } else if (this.state === 'play') {
      const act = this.ext?.actions.find(a => a.key === c);
      if (act) act.run(this);
      else if (c === 'KeyJ') this.openPanel('journal');
      else if (c === 'KeyE') this.interact();
      else if ((c === 'KeyF' || c === 'KeyV') && this.controller.toggle) this.toggleControl(c === 'KeyF' ? 'assist' : 'stabilize');
      else if (c === 'Escape' && this.input.fallback) this.setState('pause');
    } else if (this.state === 'pause' && c === 'Escape' && this.input.fallback) this.play();
  }
  toggleControl(kind) { this.toast(this.controller.toggle(kind), '', '', this.controller.toggleIcon || '✈'); }
  interact() {
    const e = this.engine, pos = e.player.position;
    const f = e.facilitiesNear(pos).find(f => f.def.opensPanel);
    if (f) { this.openPanel(f.def.opensPanel === 'shop' ? undefined : f.def.opensPanel); return; }
    const it = e.discoveries.interactables(pos)[0];
    if (it) { const r = e.discoveries.interact(it.id); if (!r.ok) this.setMsg(r.reason); return; }
    this.controller.interact?.();   // moving between vehicles, water and shore
  }
  setMsg(m, t = 1.4) { this.msg = m; this.msgT = t; }
  // ---------------------------------------------------------------- loop
  start() {
    this.last = performance.now();
    addEventListener('visibilitychange', () => { if (document.hidden) this.saveNow(); });
    addEventListener('pagehide', () => this.saveNow());
    this.setState('title');
    this.installDebug();
    if (!globalThis.GX_TEST) requestAnimationFrame(t => this.frame(t));
  }
  frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000)); this.last = now;
    try { this.step(dt); this.render(dt); } catch (err) { console.error(err); }
    requestAnimationFrame(t => this.frame(t));
  }
  step(dt) {
    this.time += dt;
    const e = this.engine;
    if (this.state === 'play') {
      this.acc += dt; let n = 0;
      while (this.acc >= STEP && n++ < 8) { e.update(STEP); this.acc -= STEP; }
      if (n >= 8) this.acc = 0;
      this.cam = this.controller.update(dt, this.input, this.settings);
      this.gameplay(dt);
      this.saveT -= dt; if (this.saveT <= 0) { this.saveT = 15; this.saveNow(); }
    } else if (this.state === 'title') {
      const tc = this.def.presentation?.titleCamera || {}, c = tc.center || this.def.player.spawn || [0, 0, 0], a = this.time * (tc.speed ?? 0.06) + 2.3, R = tc.radius ?? 26;
      const pos = [c[0] + Math.sin(a) * R, (c[1] || 0) + (tc.height ?? 6.5), c[2] + Math.cos(a) * R], look = tc.look || c;
      const yaw = Math.atan2(-(look[0] - pos[0]), -(look[2] - pos[2])), pitch = tc.pitch ?? -0.12;
      this.cam = { pos, rot: M4.mul(M4.RY(yaw), M4.RX(pitch)), fov: this.renderer.env.fov };
      e.world.update(dt);
    } else if (!this.cam) this.cam = this.controller.update(0, this.input, this.settings);
    this.particles.update(dt);
    this.view.update(dt);
    for (const f of this.ext.frames) f(dt);
    this.input.endFrame();
  }
  gameplay(dt) {
    const e = this.engine, inp = this.input, carried = e.inventories.carried, terms = this.def.ui?.terms || {};
    const target = this.controller.target(this.cam);
    const R = e.stats.get('extractionRadius');
    const avail = target ? Object.values(e.world.queryResources({ center: target.point, radius: Math.max(R, target.entityId ? 2 : 0) })).reduce((a, b) => a + b, 0) : 0;
    this.frameInfo = { target, targetOk: !!target && avail > 0 && !carried.isFull(), prompt: '', warn: false };
    this.bonk -= dt; this.msgT -= dt; this.actTimer -= dt;
    const tool = this.equipped(this.def.ui?.hud?.toolSlot)?.visual || {};
    let working = false;
    if (inp.primary && !this.controller.handlesPrimary) {    // vehicles with their own tools say so
      if (this.actTimer <= 0) {
        this.actTimer += e.actionInterval(); if (this.actTimer < 0) this.actTimer = 0;
        if (!target) this.setMsg(terms.aim || 'Aim at something to collect');
        else {
          const r = e.playerExtract(target);
          if (r.total > 0) {
            working = true; this.viewmodel.trigger(); if (tool.sound) this.audio.play(tool.sound); this.grainAcc += r.total;
            this.extractFx(target, tool);
          } else if (r.reason === 'full') { if (this.bonk <= 0) { this.audio.play('full'); this.bonk = 0.6; } }
          else if (r.reason === 'blocked') this.setMsg(`${terms.blocked || 'Your equipment cannot handle this'}: needs ${describe(Object.entries(r.blocked.requires).map(([k, v]) => ({ stat: k, gte: v })), e)}`);
          else this.setMsg(terms.empty || 'Nothing to collect here');
        }
      } else working = !!target && avail > 0 && !carried.isFull();
    } else this.actTimer = Math.max(0, this.actTimer);
    this.viewmodel.update(dt, e.actionInterval(), working);
    const loops = {}; if (tool.loop) loops[tool.loop] = inp.primary && this.frameInfo.targetOk ? tool.loopGain ?? 0.15 : 0;
    const feet = this.equipped(this.rideSlot())?.visual || this.equipped('transport')?.visual || {};
    if (feet.loop) loops[feet.loop] = Math.max(loops[feet.loop] || 0, 0.04 + Math.min(0.08, (this.controller.speed || 0) * 0.004));
    for (const f of this.ext.loopGains) for (const [id, v] of Object.entries(f(this, dt) || {})) loops[id] = Math.max(loops[id] || 0, v);
    for (const id of Object.keys(this.def.audio?.loops || {})) if (id !== this.def.audio?.ambient) this.audio.set(id, loops[id] || 0);
    if (this.def.audio?.ambient) this.audio.set(this.def.audio.ambient, (this.def.audio.loops[this.def.audio.ambient].gain ?? 0.05) * (0.7 + 0.3 * Math.sin(this.time * 0.37)));
    this.grainT -= dt; if (this.grainAcc > 0 && this.grainT <= 0) { this.floater('+' + fmt(this.grainAcc) + (this.def.ui?.terms?.floaterUnit || ''), '', innerWidth / 2 + 30 + Math.random() * 90, innerHeight / 2 - 10 - Math.random() * 50); this.grainAcc = 0; this.grainT = 0.3; }
    if (this.depAcc && (this.depT -= dt) <= 0) {
      const ent = Object.entries(this.depAcc), units = new Set(ent.map(([r]) => e.catalog.get(r).unit || ''));
      const txt = units.size === 1 && [...units][0] ? `${fmt(ent.reduce((t, [, q]) => t + q, 0))} ${[...units][0]}` : ent.map(([r, q]) => `${fmt(q)} ${e.catalog.name(r)}`).join(', ');
      this.floater(txt + ' delivered', 'glass'); this.depAcc = null;
    }
    if (this.sellAcc > 0) { this.audio.play('sell'); this.floater('+' + e.wallet.format(this.sellAcc), 'money'); this.sellAcc = 0; }
    // facilities and sites nearby
    const pos = e.player.position; let prompt = '', warn = false;
    for (const f of e.facilitiesNear(pos)) {
      if (f.def.kind === 'processor' && f.def.autoDeposit && !carried.isEmpty()) e.visitFacility(f.def.id);
      if (f.def.kind === 'market' && f.def.autoSell && f.def.autoSell.some(r => e.inventories.storage.amount(r) > 0)) e.visitFacility(f.def.id);
      if (f.def.opensPanel && !prompt) prompt = this.touch ? `Tap USE to open ${f.def.name}` : `Press E to open ${f.def.name}`;
    }
    if (carried.isFull()) { prompt = (terms.full || '{carry} full! Head back to {home}').replace('{carry}', this.equipped(this.def.ui?.hud?.carrySlot)?.name || 'Cargo').replace('{home}', this.def.ui?.hud?.homeLabel || 'base'); warn = true; }
    if (!prompt) { const it = e.discoveries.interactables(pos)[0]; if (it) prompt = it.ready ? `${this.touch ? 'Tap USE' : 'Press E'}: ${it.verb} · ${it.name}${it.cost ? ' (' + it.cost + ')' : ''}` : `${it.name}: ${it.reason}`; }
    if (!prompt) { const own = this.controller.prompt?.(); if (own) prompt = `${this.touch ? 'Tap USE' : 'Press E'}: ${own}`; }
    for (const gd of e.gaugeDefs) { const max = e.gaugeMax(gd), v = e.gauges[gd.id]; if (Number.isFinite(max) && v / max < (gd.warnAt ?? 0.25)) { prompt = `${gd.label} low: ${Math.ceil(v)} s left. ${gd.warnText || ''}`; warn = true; } }
    if (this.controller.outOfRange) { prompt = terms.outOfRange || 'Beyond your operating range: upgrade to go further'; warn = true; }
    if (!prompt && this.msgT > 0) prompt = this.msg;
    if (!prompt) for (const t of this.def.ui?.tutorial || []) if (evaluate(t.when, e)) { prompt = (this.touch && t.textTouch) || t.text; break; }
    if (!prompt && this.nearGlints && !e.flags['hint:glint']) prompt = terms.glint || 'Something glints nearby. Work right on top of it!';
    this.frameInfo.prompt = prompt; this.frameInfo.warn = warn;
    if (inp.hit('touch:act')) this.interact();
    if (inp.hit('touch:journal')) this.openPanel('journal');
    // detector beeps
    if (e.stats.get('detector') > 0) {
      let nd = 1e9; for (const c of e.collectibles.active) nd = Math.min(nd, Math.hypot(c.pos[0] - pos[0], c.pos[2] - pos[2]));
      const lim = e.stats.get('detector') >= 2 ? 34 : 24; this.beepT -= dt;
      if (nd < lim && this.beepT <= 0) { this.audio.play('beep'); this.beepT = 0.12 + nd / lim * 1.1; }
    }
  }
  extractFx(target, tool) {
    const P = this.particles, p = target.point, r = this.engine.stats.get('extractionRadius'), cnt = tool.particleCount ?? 10, sz = tool.particleScale ?? 0.06;
    const col = this.def.presentation?.particles?.sand || [0.93, 0.78, 0.5];
    if (tool.particles === 'suck' || tool.particles === 'beam') {
      P.target = this.viewmodel.anchor(M4.mul(M4.T(...this.cam.pos), this.cam.rot));
      for (let k = 0; k < cnt; k++) P.emit(4, p[0] + (Math.random() - 0.5) * r * 1.4, p[1] + (Math.random() - 0.5) * (target.entityId ? r : 0.1), p[2] + (Math.random() - 0.5) * r * 1.4, 0, 0, 0, 0.8, sz, tool.color || col, 1);
    } else {
      const space = !this.engine.world.surfaceHeight;
      for (let k = 0; k < cnt; k++) P.emit(space ? 5 : 0, p[0] + (Math.random() - 0.5) * r * 1.4, p[1] + 0.05, p[2] + (Math.random() - 0.5) * r * 1.4, (Math.random() - 0.5) * 3, (space ? (Math.random() - 0.5) * 3 : 2 + Math.random() * 3), (Math.random() - 0.5) * 3, 1.2, sz * (0.6 + Math.random() * 0.8), tool.color || col, 1);
    }
  }
  // the equipment slot whose item is drawn at the player's feet (ui.hud.rideSlot, default "feet")
  rideSlot() { return this.def.ui?.hud?.rideSlot || 'feet'; }
  drawRide() {
    const feet = this.equipped(this.rideSlot())?.visual; if (!feet?.ride || this.state === 'title') return;
    const m = this.controller.rideMatrix?.(); if (!m) return;
    // ride parts tagged kind "load" (a heap in a barrow) grow with how full the cargo is
    const inv = this.engine.inventories.carried, rule = inv.rules[0], f = rule ? Math.min(1, inv.used(rule) / Math.max(1e-9, inv.limit(rule))) : 0;
    for (const p of this.assets.parts(feet.ride)) {
      if (p.kind === 'load') { if (f < 0.02) continue; const o = p.pos || [0, 0, 0]; this.renderer.draw(p.mesh, M4.chain(m, M4.T(o[0], o[1], o[2]), M4.S(0.35 + 0.65 * f, f, 0.35 + 0.65 * f)), p.mode ?? 0, p.emis || [0, 0, 0]); }
      else this.renderer.draw(p.mesh, m, p.mode ?? 0, p.emis || [0, 0, 0]);
    }
  }
  render(dt) {
    if (!this.cam) return;
    const r = this.renderer;
    r.begin(this.cam, this.time);
    const fi = this.state === 'play' ? this.frameInfo || {} : {};
    this.nearGlints = this.view.draw(dt, fi.target, fi.targetOk);
    if (this.state !== 'title') {
      const camW = M4.mul(M4.T(...this.cam.pos), this.cam.rot), eq = this.equipped(this.def.ui?.hud?.toolSlot), glove = this.equipped('gloves');
      const cockpit = this.equipped('transport')?.visual?.cockpit;
      if (cockpit) { r.clearDepth(); this.assets.draw(cockpit, camW); }
      if (eq?.visual?.viewmodel) this.viewmodel.set(eq.visual.viewmodel, { tool: eq.visual.tool ?? eq.tier, gloveColor: glove?.visual?.color });
      this.viewmodel.draw(camW, { step: this.controller.step || 0, speed: this.controller.speed || 0, time: this.time });
    }
    if (this.state !== 'title') this.hud.update(this, dt, fi);
  }
  // ---------------------------------------------------------------- debugging & tests
  devEnabled() { try { return localStorage.getItem('gx-dev') === '1'; } catch { return false; } }
  toggleDev() {
    let p = document.getElementById('gx-dev');
    if (p) { p.remove(); return; }
    p = document.createElement('div'); p.id = 'gx-dev';
    p.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:40;background:#111d;color:#fff;padding:10px;border-radius:10px;font:12px monospace;display:grid;gap:6px;max-width:260px';
    const d = this.engine.dev(), btn = (t, fn) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { fn(); this.panel.render?.(); }; p.appendChild(b); };
    p.append('Developer tools');
    btn('+ 1,000,000 money', () => d.grant(1e6)); btn('× 1000 money', () => d.grant(this.engine.wallet.balance * 999 + 1000));
    btn('Unlock all technology', () => d.unlockAll()); btn('Reveal all discoveries', () => d.revealAll());
    btn('Skip 10 minutes', () => d.advance(600, 0.5)); btn('Teleport home', () => { const h = this.homeFacility()?.def.position || [0, 0, 0]; d.teleport(h[0] + 8, h[1], h[2] + 8); });
    btn('Log state to console', () => console.log(d.inspect()));
    document.body.appendChild(p);
  }
  installDebug() {
    const g = this;
    globalThis.ENGINE = {
      game: g, get engine() { return g.engine; }, step: dt => g.step(dt), render: () => g.render(0.016), play: () => g.play(),
      setState: s => g.setState(s), target: () => g.frameInfo?.target, dev: () => g.engine.dev(),
      enableDevTools() { try { localStorage.setItem('gx-dev', '1'); } catch { /* none */ } return 'Press ` (backquote) in game to toggle the developer panel.'; },
      save: () => g.saveNow(), load: text => g.importSave(text),
    };
    globalThis.advanceTime = ms => { for (let t = 0; t < ms / 1000; t += STEP) g.step(Math.min(STEP, ms / 1000 - t)); g.render(0.016); };
    globalThis.render_game_to_text = () => JSON.stringify({
      game: g.def.id, mode: g.state, coordinates: 'Y up; X/Z ground plane; origin at world center',
      player: g.engine.player, balance: g.engine.wallet.balance,
      carried: g.engine.inventories.carried.serialize(), target: g.frameInfo?.target || null,
      recovery: !!g.recovery, savingBlocked: !!g.recoverySaveBlocked,
    });
    if (this.def.id === 'trillion-grains') {
      // compatibility with the original window.OTG test hooks
      const track = { bag: 'carry', tool: 'tool', glove: 'gloves', feet: 'feet', eye: 'sight' };
      globalThis.OTG = {
        G: () => { const e = g.engine; return { money: e.wallet.balance, panes: e.inventories.storage.amount('glass-pane'), carried: e.inventories.carried.amount('sand'), delivered: e.counters['delivered:sand'] || 0, tier: Object.fromEntries(Object.entries(track).map(([k, t]) => [k, Math.max(0, e.tech.ladder(t).filter(n => e.tech.has(n.id)).length - 1)])), stats: { trips: e.counters.trips || 0, finds: e.counters.finds || 0 } }; },
        P: () => g.engine.player, update: dt => g.step(dt), render: () => g.render(0.016), setState: s => g.setState(s === 'shop' ? 'panel' : s), startPlay: () => g.play(),
        deposit: () => g.engine.visitFacility('kiln'), sell: () => g.engine.visitFacility('glass-gear'),
        buy: k => { const nx = g.engine.tech.ladderPosition(track[k] || k).next; return nx ? g.engine.tech.buy(nx.id) : false; },
        attemptDig: () => { const t = g.frameInfo?.target; return t ? g.engine.playerExtract(t) : null; },
        get target() { return g.frameInfo?.target; }, set digHeld(v) { g.input.primary = v; }, save: () => g.saveNow(),
      };
    }
  }
}
