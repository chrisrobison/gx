// Effects are the verbs of the definition files: technology effects, discovery rewards,
// objective rewards and collection-set rewards all use this list.
// "persistent" effects are re-derived from history when a save is loaded (stat modifiers,
// unlocks, flags); one-shot effects (grants, new agents, journal entries) are not re-applied —
// their results are stored in the save directly. This is what makes unique rewards unique.

import { fmt } from './Quantity.js';

const statOp = op => ({
  persistent: true,
  apply: (x, e, src) => e.stats.addModifier({ stat: x.stat, op, value: x.value, source: src, priority: x.priority ?? 0 }),
  describe: (x, e) => op === 'multiply' ? `${e.stats.label(x.stat)} ×${x.value}` : op === 'add' ? `${e.stats.label(x.stat)} ${x.value >= 0 ? '+' : ''}${fmt(x.value)}` : `${e.stats.label(x.stat)} = ${fmt(x.value)}`,
});

export const BUILTIN_EFFECTS = {
  'add-stat': statOp('add'),
  'multiply-stat': statOp('multiply'),
  'set-stat': statOp('set'),
  'override-stat': statOp('override'),
  'equip': { persistent: true, apply: (x, e) => e.equipment.equip(x.item), describe: (x, e) => `Equip ${e.equipment.name(x.item)}` },
  'grant-currency': {
    apply: (x, e, src) => e.wallet.earn(scaled(x, e), src),
    describe: (x, e) => '+' + e.wallet.format(scaled(x, e)),
  },
  'grant-resource': {
    apply: (x, e) => { const got = e.inventories[x.to || 'storage'].add(x.resource, x.amount, { force: true }); e.count(`granted:${x.resource}`, got); },
    describe: (x, e) => `+${fmt(x.amount)} ${e.catalog.name(x.resource)}`,
  },
  'unlock-technology': { persistent: true, apply: (x, e) => e.tech.unlock(x.id), describe: (x, e) => `Unlocks research: ${e.tech.name(x.id)}` },
  'unlock-recipe': { persistent: true, apply: (x, e) => e.processing.unlockRecipe(x.id), describe: (x, e) => `Unlocks process: ${e.processing.recipeName(x.id)}` },
  'unlock-facility': { persistent: true, apply: (x, e) => e.processing.unlockFacility(x.id), describe: (x, e) => `Builds ${e.processing.facilityName(x.id)}` },
  'set-facility': { persistent: true, apply: (x, e) => e.processing.setFacility(x.facility, x.prop, x.value), describe: x => x.label || `${x.facility}: ${x.prop}` },
  'set-flag': { persistent: true, apply: (x, e) => { e.flags[x.flag] = x.value ?? true; }, describe: x => x.label || '' },
  'ability': { persistent: true, apply: (x, e) => { e.flags['ability:' + x.id] = true; }, describe: x => x.label || `New ability: ${x.id}` },
  'unlock-region': { persistent: true, apply: (x, e) => { e.flags['region:' + x.id] = true; e.events.emit('region:unlocked', x.id); }, describe: x => x.label || `Opens ${x.id}` },
  'add-agent': { apply: (x, e) => e.automation.add(x.agent, x.count ?? 1), describe: (x, e) => `+${x.count ?? 1} ${e.automation.name(x.agent)}` },
  'journal-entry': { apply: (x, e) => e.narrative.addEntry(x.id), describe: () => 'New journal entry' },
  'reveal-location': { apply: (x, e) => e.discoveries.reveal(x.id), describe: () => 'Reveals a location' },
  'advance-discovery': { apply: (x, e) => e.discoveries.advance(x.id, x.state, 'effect'), describe: () => '' },
  'complete-objective': { apply: (x, e) => e.objectives.complete(x.id), describe: () => '' },
  'message': { apply: (x, e) => e.events.emit('notify', { title: x.title, text: x.text, kind: x.kind || 'info' }), describe: () => '' },
  'recall': { apply: (x, e) => e.recall(x), describe: x => x.label || 'Emergency recall' },
};

export function scaled(x, e) {
  if (!x.scale) return x.value ?? 0;
  const s = x.scale, v = (s.factor ?? 1) * e.stats.get(s.stat) + (s.base ?? 0);
  return Math.min(s.max ?? Infinity, Math.max(s.min ?? 0, Math.round(v)));
}

function lookup(type, e) {
  if (Object.hasOwn(BUILTIN_EFFECTS, type)) return BUILTIN_EFFECTS[type];
  if (e.registries.effects.has(type)) return e.registries.effects.get(type);
  throw new Error(`Unknown effect type "${type}"`);
}

// e.effects records, in order, the sources whose persistent effects have been applied; a restored
// game replays exactly that list. `nested` effects (an equipped item's) belong to their parent.
export function applyEffects(list = [], e, source, { persistentOnly = false, nested = false } = {}) {
  if (!persistentOnly && !nested && list.some(x => lookup(x.type, e).persistent)) e.effects.push(source);
  for (const x of list) {
    const h = lookup(x.type, e);
    if (persistentOnly && !h.persistent) continue;
    h.apply(x, e, source);
  }
}
export function describeEffects(list = [], e) {
  return list.map(x => { try { return lookup(x.type, e).describe?.(x, e) || ''; } catch { return ''; } }).filter(Boolean);
}
export const isKnownEffect = (type, registries) => Object.hasOwn(BUILTIN_EFFECTS, type) || !!registries?.effects.has(type);
