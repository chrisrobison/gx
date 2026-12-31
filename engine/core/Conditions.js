// One condition language shared by technology prerequisites, discovery stages, narrative
// unlocks, objectives and building visibility. Conditions are plain JSON:
//   "epigraphy"                                  shorthand: technology owned
//   { "tech": "id", "level": 2 }
//   { "discovery": "id", "state": "investigated" }   state reached or passed
//   { "entry": "journal-id" }  { "mystery": "id" }  { "set": "collection-set-id" }
//   { "objective": "id" }  { "flag": "name", "value": true }
//   { "counter": "delivered:sand", "gte": 1e12 }   { "resource": "id", "in": "storage", "gte": 5 }
//   { "currency": true, "gte": 100 }  { "stat": "cuttingPower", "gte": 1 }
//   { "world": "removedFraction", "gte": 0.95 }  { "agents": "*", "gte": 20 }
//   { "all": [...] }  { "any": [...] }  { "not": {...} }
// Games may register further keys through registries.conditions.

import { STATE_INDEX } from '../simulation/Discovery.js';
import { fmt } from './Quantity.js';

const CMP = ['gte', 'gt', 'lte', 'lt', 'eq'];
const TEST = { gte: (v, t) => v >= t, gt: (v, t) => v > t, lte: (v, t) => v <= t, lt: (v, t) => v < t, eq: (v, t) => v === t };
// every bound given has to hold; with none, anything non-zero counts
function compare(v, c) {
  const bounds = CMP.filter(k => k in c);
  return bounds.length ? bounds.every(k => TEST[k](v, c[k])) : !!v;
}
const target = c => { for (const k of CMP) if (k in c) return c[k]; return 1; };

function valueOf(c, e) {
  if ('counter' in c) return e.counters[c.counter] || 0;
  if ('resource' in c) return e.inventories[c.in || 'storage']?.amount(c.resource) || 0;
  if ('currency' in c) return e.wallet.balance;
  if ('stat' in c) return e.stats.get(c.stat);
  if ('world' in c) return e.world.metric(c.world);
  if ('agents' in c) return e.automation.count(c.agents === '*' ? null : c.agents);
  return 0;
}

export function evaluate(cond, e) {
  if (cond == null || cond === true) return true;
  if (cond === false) return false;
  if (Array.isArray(cond)) return cond.every(c => evaluate(c, e));
  if (typeof cond === 'string') return e.tech.level(cond) > 0;
  if ('all' in cond) return cond.all.every(c => evaluate(c, e));
  if ('any' in cond) return cond.any.some(c => evaluate(c, e));
  if ('not' in cond) return !evaluate(cond.not, e);
  if ('tech' in cond) return e.tech.level(cond.tech) >= (cond.level || 1);
  if ('discovery' in cond) return e.discoveries.stateIndex(cond.discovery) >= STATE_INDEX[cond.state || 'detected'];
  if ('entry' in cond) return e.narrative.hasEntry(cond.entry);
  if ('mystery' in cond) return e.narrative.isResolved(cond.mystery);
  if ('set' in cond) return e.narrative.setComplete(cond.set);
  if ('objective' in cond) return e.objectives.isComplete(cond.objective);
  if ('flag' in cond) return !!e.flags[cond.flag] === (cond.value ?? true);
  for (const k of ['counter', 'resource', 'currency', 'stat', 'world', 'agents']) if (k in cond) return compare(valueOf(cond, e), cond);
  for (const k of Object.keys(cond)) if (e.registries.conditions.has(k)) return !!e.registries.conditions.get(k)(cond, e);
  throw new Error(`Unknown condition ${JSON.stringify(cond)}`);
}

// 0..1 progress, for progress bars on objectives and requirements.
export function progress(cond, e) {
  if (cond == null) return 1;
  if (Array.isArray(cond)) cond = { all: cond };
  if (typeof cond === 'object') {
    if ('all' in cond) return cond.all.length ? cond.all.reduce((s, c) => s + progress(c, e), 0) / cond.all.length : 1;
    if ('any' in cond) return Math.max(0, ...cond.any.map(c => progress(c, e)));
    for (const k of ['counter', 'resource', 'currency', 'stat', 'world', 'agents']) if (k in cond) {
      const v = valueOf(cond, e);
      if (compare(v, cond)) return 1;
      // only a lower bound can be part way there; past an upper bound or off an exact value is not progress
      const t = cond.gte ?? cond.gt;
      return t > 0 ? Math.max(0, Math.min(1, v / t)) * (v < t ? 1 : 0) : 0;
    }
  }
  return evaluate(cond, e) ? 1 : 0;
}

// Human-readable requirement text that never leaks the names of unidentified discoveries.
export function describe(cond, e) {
  if (cond == null) return '';
  if (Array.isArray(cond)) return cond.map(c => describe(c, e)).join(', ');
  if (typeof cond === 'string') return e.tech.name(cond);
  if ('all' in cond) return cond.all.map(c => describe(c, e)).join(', ');
  if ('any' in cond) return cond.any.map(c => describe(c, e)).join(' or ');
  if ('not' in cond) return 'not ' + describe(cond.not, e);
  if ('tech' in cond) return e.tech.name(cond.tech) + (cond.level > 1 ? ` (level ${cond.level})` : '');
  if ('discovery' in cond) return `${cond.state || 'detect'}: ${e.discoveries.displayName(cond.discovery)}`;
  if ('entry' in cond) return e.narrative.hasEntry(cond.entry) ? e.narrative.entryTitle(cond.entry) : 'an undiscovered record';
  if ('mystery' in cond) return 'resolve ' + e.narrative.mysteryTitle(cond.mystery);
  if ('set' in cond) return 'complete ' + e.narrative.setName(cond.set);
  if ('objective' in cond) return e.objectives.title(cond.objective);
  if ('flag' in cond) return cond.label || cond.flag;
  if ('counter' in cond) return `${cond.label || cond.counter} ${fmt(target(cond))}`;
  if ('resource' in cond) return `${fmt(target(cond))} ${e.catalog.name(cond.resource)}`;
  if ('currency' in cond) return e.wallet.format(target(cond));
  if ('stat' in cond) return `${e.stats.label(cond.stat)} ${fmt(target(cond))}`;
  if ('world' in cond) return cond.label || `${cond.world} ${target(cond)}`;
  if ('agents' in cond) return `${fmt(target(cond))} ${cond.agents === '*' ? 'machines' : e.automation.name(cond.agents)}`;
  return cond.label || JSON.stringify(cond);
}

// Every id a condition mentions, for the validator.
export function references(cond, out = []) {
  if (cond == null || typeof cond === 'boolean') return out;
  if (typeof cond === 'string') { out.push({ kind: 'tech', id: cond }); return out; }
  if (Array.isArray(cond)) { cond.forEach(c => references(c, out)); return out; }
  for (const k of ['all', 'any']) if (k in cond) cond[k].forEach(c => references(c, out));
  if ('not' in cond) references(cond.not, out);
  for (const k of ['tech', 'discovery', 'entry', 'mystery', 'set', 'objective', 'resource']) if (k in cond) out.push({ kind: k, id: cond[k] });
  if ('agents' in cond && cond.agents !== '*') out.push({ kind: 'agent', id: cond.agents });
  if ('discovery' in cond && cond.state && !(cond.state in STATE_INDEX)) out.push({ kind: 'state', id: cond.state });
  return out;
}
