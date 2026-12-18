// Journal, clue connections, mysteries and collection sets (Narrative), plus objectives.
//
// narrative.json:
//   entries:     [{ id, title, category: 'clue'|'record'|'transmission'|'landmark'|'artifact'|'revelation',
//                   text, glyph?, when? (auto-unlock condition), rewards? }]
//   connections: [{ id, a, b, text, when? }]            shown once both entries are known
//   mysteries:   [{ id, title, question, clues: [entryIds], resolvedWhen, resolution: entryId, rewards? }]
//   sets:        [{ id, name, items: [{ discovery } | { collectible }], rewards }]
// objectives.json: [{ id, title, description, kind: 'victory'|'main'|'optional', when, visibleWhen?, rewards?, hud? }]

import { evaluate, progress } from '../core/Conditions.js';
import { applyEffects } from '../core/Effects.js';

export class Narrative {
  constructor(e, def = {}) {
    this.e = e;
    this.entries = new Map((def.entries || []).map(x => [x.id, x]));
    this.connections = def.connections || [];
    this.mysteries = new Map((def.mysteries || []).map(m => [m.id, m]));
    this.sets = new Map((def.sets || []).map(s => [s.id, s]));
    this.known = new Map(); this.resolved = new Set(); this.setsDone = new Set(); this.timer = 0;
  }
  hasEntry(id) { return this.known.has(id); }
  entryTitle(id) { return this.entries.get(id)?.title || id; }
  mysteryTitle(id) { return this.mysteries.get(id)?.title || id; }
  setName(id) { return this.sets.get(id)?.name || id; }
  isResolved(id) { return this.resolved.has(id); }
  addEntry(id) {
    if (this.known.has(id)) return false;
    const x = this.entries.get(id); if (!x) throw new Error(`Unknown journal entry "${id}"`);
    this.known.set(id, Math.round(this.e.time));
    this.e.events.emit('journal:entry', { id, entry: x });
    if (x.rewards) applyEffects(x.rewards, this.e, 'entry:' + id);
    return true;
  }
  setItemDone(it) {
    if (it.discovery) return this.e.discoveries.stateIndex(it.discovery) >= 4;
    if (it.collectible) return (this.e.collectibles.found[it.collectible] || 0) > 0;
    return false;
  }
  setProgress(id) { const s = this.sets.get(id); const done = s.items.filter(i => this.setItemDone(i)).length; return { done, total: s.items.length }; }
  setComplete(id) { return this.setsDone.has(id); }
  mysteryStatus(id) {
    const m = this.mysteries.get(id), known = m.clues.filter(c => this.known.has(c)).length;
    return { resolved: this.resolved.has(id), visible: this.resolved.has(id) || known > 0, known, total: m.clues.length };
  }
  activeConnections() { return this.connections.filter(c => this.known.has(c.a) && this.known.has(c.b) && evaluate(c.when, this.e)); }
  update(dt) {
    this.timer -= dt; if (this.timer > 0) return; this.timer = 0.5;
    for (const x of this.entries.values()) if (x.when && !this.known.has(x.id) && evaluate(x.when, this.e)) this.addEntry(x.id);
    for (const s of this.sets.values()) if (!this.setsDone.has(s.id) && s.items.every(i => this.setItemDone(i))) {
      this.setsDone.add(s.id); applyEffects(s.rewards, this.e, 'set:' + s.id); this.e.events.emit('set:complete', { id: s.id, set: s });
    }
    for (const m of this.mysteries.values()) if (!this.resolved.has(m.id) && evaluate(m.resolvedWhen, this.e)) {
      this.resolved.add(m.id);
      if (m.resolution) this.addEntry(m.resolution);
      if (m.rewards) applyEffects(m.rewards, this.e, 'mystery:' + m.id);
      this.e.events.emit('mystery:resolved', { id: m.id, mystery: m });
    }
  }
  serialize() { return { known: [...this.known], resolved: [...this.resolved], sets: [...this.setsDone] }; }
  restore(o = {}) {
    this.known = new Map((o.known || []).filter(([id]) => this.entries.has(id)));
    this.resolved = new Set(o.resolved || []); this.setsDone = new Set(o.sets || []);
    for (const id of this.setsDone) applyEffects(this.sets.get(id)?.rewards, this.e, 'set:' + id, { persistentOnly: true });
    for (const id of this.resolved) applyEffects(this.mysteries.get(id)?.rewards, this.e, 'mystery:' + id, { persistentOnly: true });
    for (const [id] of this.known) applyEffects(this.entries.get(id)?.rewards, this.e, 'entry:' + id, { persistentOnly: true });
  }
}

export class Objectives {
  constructor(e, list = []) {
    this.e = e; this.list = list.map(o => ({ kind: 'main', ...o })); this.done = new Map(); this.timer = 0;
    this.byId = new Map(this.list.map(o => [o.id, o]));
  }
  title(id) { return this.byId.get(id)?.title || id; }
  isComplete(id) { return this.done.has(id); }
  visible(o) { return this.done.has(o.id) || evaluate(o.visibleWhen, this.e); }
  progress(id) { return this.done.has(id) ? 1 : progress(this.byId.get(id).when, this.e); }
  complete(id) {
    if (this.done.has(id)) return false;
    const o = this.byId.get(id); this.done.set(id, Math.round(this.e.time));
    if (o.rewards) applyEffects(o.rewards, this.e, 'objective:' + id);
    this.e.events.emit('objective:complete', { id, objective: o });
    return true;
  }
  update(dt) {
    this.timer -= dt; if (this.timer > 0) return; this.timer = 0.5;
    for (const o of this.list) if (!this.done.has(o.id) && evaluate(o.when, this.e)) this.complete(o.id);
  }
  serialize() { return [...this.done]; }
  restore(o = []) { this.done = new Map(o.filter(([id]) => this.byId.has(id))); for (const [id] of this.done) applyEffects(this.byId.get(id).rewards, this.e, 'objective:' + id, { persistentOnly: true }); }
}
