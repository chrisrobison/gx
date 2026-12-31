// Versioned, per-game saves with validation, export/import and migrations.
//
// Save file:
//   { format: 'gx-save', formatVersion: 1, gameId, contentVersion, seed, savedAt, state }
// `state` is Engine.serialize(): systems serialise themselves; the world stores only a sparse
// diff against the deterministic initial world (typed arrays in base64).
// Each game uses its own localStorage namespace: gx:<gameId>:<slot>.

import { SAVE_FORMAT, SAVE_FORMAT_VERSION } from './Engine.js';

export class SaveError extends Error {}

// formatVersion -> function upgrading a save object to formatVersion + 1
export const MIGRATIONS = {};

export class SaveManager {
  constructor({ gameId, contentVersion, seed, storage = globalThis.localStorage }) {
    this.gameId = gameId; this.contentVersion = contentVersion; this.seed = seed;
    this.storage = storage;
  }
  key(slot = 'auto') { return `gx:${this.gameId}:${slot}`; }
  write(engine, slot = 'auto') {
    const text = JSON.stringify(engine.makeSave());
    try { this.storage?.setItem(this.key(slot), text); return true; } catch { return false; }
  }
  // Restore into a new engine before exposing it to the UI. Parsing alone cannot validate
  // adapter or extension state. Leave the original text untouched until recovery is chosen.
  loadEngine(makeEngine, slot = 'auto') {
    let text;
    try { text = this.storage?.getItem(this.key(slot)); } catch { /* storage unavailable */ }
    if (!text) return { engine: makeEngine(), hasSave: false, recovery: null };
    try {
      const save = this.parse(text);
      return { engine: makeEngine(save.state), hasSave: true, recovery: null };
    } catch (err) {
      return { engine: makeEngine(), hasSave: false, recovery: { text, message: err.message } };
    }
  }
  preserveRecovery(text) {
    try { this.storage.setItem(this.key('recovery'), text); return true; } catch { return false; }
  }
  read(slot = 'auto') {
    let text = null; try { text = this.storage?.getItem(this.key(slot)); } catch { return null; }
    if (!text) return null;
    try { return this.parse(text); } catch (err) { console.warn('Ignoring unreadable save:', err.message); return null; }
  }
  has(slot = 'auto') { try { return !!this.storage?.getItem(this.key(slot)); } catch { return false; } }
  clear(slot = 'auto') { try { this.storage?.removeItem(this.key(slot)); } catch { /* storage unavailable */ } }
  slots() {
    const out = []; const pre = `gx:${this.gameId}:`;
    try { for (let i = 0; i < this.storage.length; i++) { const k = this.storage.key(i); if (k.startsWith(pre)) out.push(k.slice(pre.length)); } } catch { /* none */ }
    return out;
  }
  exportText(engine) { return JSON.stringify(engine.makeSave()); }
  // Parse + migrate + validate. Throws SaveError with a readable reason.
  parse(text) {
    let o;
    try { o = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new SaveError('This is not a save file (invalid JSON).'); }
    if (!o || o.format !== SAVE_FORMAT) throw new SaveError('This is not a save file for this engine.');
    if (o.gameId !== this.gameId) throw new SaveError(`This save belongs to "${o.gameId}", not "${this.gameId}".`);
    if (!Number.isInteger(o.formatVersion) || o.formatVersion < 0) throw new SaveError('Save file is damaged: invalid format version.');
    if (o.formatVersion > SAVE_FORMAT_VERSION) throw new SaveError(`Save format v${o.formatVersion} is newer than this engine (v${SAVE_FORMAT_VERSION}).`);
    while (o.formatVersion < SAVE_FORMAT_VERSION) {
      const m = MIGRATIONS[o.formatVersion]; if (!m) throw new SaveError(`No migration from save format v${o.formatVersion}.`);
      o = m(o);
    }
    if (o.seed !== this.seed) throw new SaveError(`Save was made with world seed ${o.seed}, this game uses ${this.seed}.`);
    const s = o.state, bad = [];
    if (!s || typeof s !== 'object') bad.push('state missing');
    else {
      if (!Number.isFinite(s.time) || s.time < 0) bad.push('time');
      const object = v => !!v && typeof v === 'object' && !Array.isArray(v), amounts = v => object(v) && Object.values(v).every(q => Number.isFinite(q) && q >= 0);
      if (!s.wallet || !Number.isFinite(s.wallet.balance) || s.wallet.balance < 0) bad.push('wallet');
      if (!s.inventories || !amounts(s.inventories.carried) || !amounts(s.inventories.storage)) bad.push('inventories');
      if (!s.tech || !object(s.tech.levels) || !Object.values(s.tech.levels).every(n => Number.isInteger(n) && n >= 0)) bad.push('tech');
      // every level owned must appear in the purchase history
      else if (!Array.isArray(s.tech.history) || Object.entries(s.tech.levels).some(([id, n]) => s.tech.history.filter(h => h?.id === id).length !== n)) bad.push('tech history');
      if (!Array.isArray(s.effects) || !s.effects.every(x => typeof x === 'string')) bad.push('effects');
      if (!s.world || typeof s.world.kind !== 'string') bad.push('world');
      const p = s.player, vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
      if (!p || !vector(p.position) || !vector(p.velocity) || !Number.isFinite(p.yaw) || !Number.isFinite(p.pitch)) bad.push('player');
    }
    if (bad.length) throw new SaveError('Save file is damaged: ' + bad.join(', '));
    return o;
  }
}
