// Validates a loaded game bundle: field types, unique ids, cross-file references, technology
// graph cycles and unreachable nodes. Messages name the file, the path and the offending value.
// Usable from the engine (on construction), from tests and from tools/validate.mjs.

import { references } from '../core/Conditions.js';
import { BUILTIN_EFFECTS } from '../core/Effects.js';
import { MODULES, providerOf } from '../modules/index.js';
import { STATE_INDEX } from '../simulation/Discovery.js';

const T = { s: 'string', n: 'number', o: 'object', a: 'array', b: 'boolean', any: 'any' };
const typeOf = v => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
const SCHEMA = {
  game: { '?modules': T.a, id: T.s, title: T.s, version: T.s, world: T.o, player: T.o, economy: T.o, '?description': T.s, '?seed': T.n, '?definitions': T.o, '?extensions': T.a, '?theme': T.o, '?terms': T.o, '?stats': T.o, '?presentation': T.o, '?ui': T.o, '?audio': T.o, '?buildings': T.a, '?controls': T.a, '?tagline': T.s, '?systems': T.o, '?simulator': T.o },
  resource: { id: T.s, name: T.s, '?description': T.s, '?unit': T.s, '?contains': T.o, '?looksLike': T.s, '?keep': T.b, '?mass': T.n, '?volume': T.n, '?value': T.n, '?rarity': T.s, '?category': T.s, '?sellable': T.b, '?color': T.a, '?icon': T.s, '?requires': T.o, '?asset': T.s },
  node: { id: T.s, name: T.s, '?description': T.s, '?track': T.s, '?tier': T.n, '?branch': T.s, '?requires': T.a, '?conditions': T.any, '?cost': T.o, '?costScale': T.n, '?repeatable': T.b, '?maxLevel': T.n, '?exclusiveGroup': T.s, '?locked': T.b, '?hidden': T.b, '?effects': T.a, '?icon': T.s },
  item: { id: T.s, name: T.s, slot: T.s, '?tier': T.n, '?description': T.s, '?stats': T.o, '?effects': T.a, '?visual': T.o },
  facility: { id: T.s, name: T.s, kind: T.s, '?position': T.a, '?dock': T.a, '?radius': T.n, '?locked': T.b, '?auto': T.b, '?accepts': T.a, '?autoDeposit': T.b, '?queue': T.n, '?parallel': T.n, '?speedStat': T.s, '?outputTo': T.s, '?sells': T.any, '?autoSell': T.any, '?priceMultiplier': T.n, '?opensPanel': T.s, '?description': T.s, '?autoSellPeriodic': T.b, '?label': T.s, '?capacity': T.n, '?parallelStat': T.s, '?buys': T.any, '?buyMarkup': T.n, '?drawFromStorage': T.b, '?autoFromStorage': T.b, '?sellFromHold': T.b, '?autoSellKeep': T.b, '?autoSellKeepInputs': T.b, '?site': T.s, '?offset': T.a },
  recipe: { id: T.s, name: T.s, facility: T.s, inputs: T.o, outputs: T.o, '?losses': T.o, '?duration': T.n, '?energy': T.n, '?cost': T.n, '?priority': T.n, '?locked': T.b, '?requires': T.any, '?description': T.s },
  discovery: { id: T.s, name: T.s, type: T.s, '?unknownName': T.s, '?unique': T.b, '?identifyAt': T.s, '?initialState': T.s, '?finalState': T.s, '?placement': T.o, '?stages': T.o, '?rewards': T.o, '?description': T.s, '?hints': T.o, '?map': T.b, '?interactRange': T.n, '?asset': T.s, '?glyph': T.s, '?labelHeight': T.n },
  entry: { id: T.s, title: T.s, category: T.s, text: T.s, '?glyph': T.s, '?when': T.any, '?rewards': T.a, '?image': T.s },
  mystery: { id: T.s, title: T.s, question: T.s, clues: T.a, resolvedWhen: T.any, '?resolution': T.s, '?rewards': T.a },
  set: { id: T.s, name: T.s, items: T.a, '?rewards': T.a, '?description': T.s },
  objective: { id: T.s, title: T.s, when: T.any, '?kind': T.s, '?description': T.s, '?visibleWhen': T.any, '?rewards': T.a, '?hud': T.o, '?winTitle': T.s, '?winText': T.s },
  agent: { id: T.s, name: T.s, home: T.s, '?movement': T.s, '?speed': T.n, '?capacity': T.n, '?capacityMass': T.n, '?extraction': T.o, '?energy': T.o, '?deliverTo': T.s, '?resources': T.a, '?range': T.n, '?cruise': T.n, '?capabilities': T.o, '?maxCount': T.n, '?asset': T.s, '?description': T.s, '?overburden': T.a, '?targeting': T.s, '?behavior': T.s, '?emissive': T.a,
    // read by the games' own behaviours
    '?plow': T.o, '?sander': T.o, '?survey': T.o, '?harvest': T.s, '?banks': T.b, '?waterOnly': T.b },
  collectible: { id: T.s, name: T.s, '?weight': T.n, '?value': T.o, '?need': T.n, '?asset': T.s, '?height': T.n, '?description': T.s, '?rewards': T.a, '?rarity': T.n },
};
const STAGE_TYPES = new Set(['visible', 'proximity', 'scan', 'material-removed', 'dig', 'when', 'interact', 'collect', 'reveal']);
const STAGE_KEYS = new Set(['detect', 'expose', 'access', 'investigate', 'understand']);

export function validateBundle(b, registries = null) {
  const errors = [], warnings = [];
  const err = (where, msg) => errors.push(`${where}: ${msg}`);
  const shape = (obj, kind, where) => {
    if (typeOf(obj) !== 'object') { err(where, `expected an object, got ${typeOf(obj)}`); return false; }
    const sch = SCHEMA[kind];
    for (const k of Object.keys(obj)) if (!(k in sch) && !(`?${k}` in sch) && !k.startsWith('_')) warnings.push(`${where}: unknown key "${k}"`);
    for (const [k, t] of Object.entries(sch)) {
      const opt = k.startsWith('?'), key = opt ? k.slice(1) : k;
      if (!(key in obj)) { if (!opt) err(where, `missing required field "${key}" (${t})`); continue; }
      if (t !== 'any' && typeOf(obj[key]) !== t) err(where, `field "${key}" should be ${t}, got ${typeOf(obj[key])}`);
    }
    return true;
  };
  const list = (arr, kind, file) => {
    const ids = new Map();
    if (arr == null) return ids;
    if (!Array.isArray(arr)) { err(file, `expected an array of ${kind}s`); return ids; }
    arr.forEach((x, i) => {
      const where = `${file} › [${i}]${x?.id ? ` "${x.id}"` : ''}`;
      if (!shape(x, kind, where)) return;
      if (ids.has(x.id)) err(where, `duplicate id "${x.id}" (also at [${ids.get(x.id).i}])`);
      else ids.set(x.id, { x, i, where });
    });
    return ids;
  };

  const g = b.game || {};
  shape(g, 'game', 'game.json');
  if (g.world && typeof g.world.adapter !== 'string') err('game.json › world', 'missing "adapter"');
  // the terrain mesh uses 16-bit indices and the shader has 16 material colours
  if (g.world?.adapter === 'heightfield') {
    if (g.world.size > 256) err('game.json › world.size', `${g.world.size} vertices a side: at most 256`);
    if (g.world.materials?.length > 16) err('game.json › world.materials', `${g.world.materials.length} materials: at most 16`);
  }
  // name the module to add when something a game asks for is not loaded
  const hint = (kind, id) => { const m = providerOf(kind, id); return m && !(g.modules || []).includes(m) ? `: add "${m}" to "modules"` : ''; };
  if (g.world && registries && !registries.worlds.has(g.world.adapter)) err('game.json › world.adapter', `no world adapter "${g.world.adapter}" is registered${hint('worlds', g.world.adapter) || ` (${registries.worlds.ids().join(', ')})`}`);
  // controllers from modules are browser code, so headless the module list is what vouches for them
  const controller = g.player?.controller;
  if (controller && registries && !registries.controllers.has(controller) && !(g.modules || []).some(m => MODULES[m]?.provides.controllers?.includes(controller))) err('game.json › player.controller', `no controller "${controller}" is registered${hint('controllers', controller)}`);
  if (g.id && !/^[a-z0-9-]+$/.test(g.id)) err('game.json › id', 'use lowercase letters, digits and hyphens');

  const R = list(b.resources, 'resource', 'resources.json');
  const tech = b.technology || {};
  const N = list(tech.nodes, 'node', 'technology.json › nodes');
  const I = list(tech.equipment, 'item', 'technology.json › equipment');
  const F = list(b.recipes?.facilities, 'facility', 'recipes.json › facilities');
  const RC = list(b.recipes?.recipes, 'recipe', 'recipes.json › recipes');
  const D = list(b.discoveries?.discoveries, 'discovery', 'discoveries.json › discoveries');
  const CT = list(b.discoveries?.collectibles?.types, 'collectible', 'discoveries.json › collectibles.types');
  const E = list(b.narrative?.entries, 'entry', 'narrative.json › entries');
  const M = list(b.narrative?.mysteries, 'mystery', 'narrative.json › mysteries');
  const S = list(b.narrative?.sets, 'set', 'narrative.json › sets');
  const O = list(b.objectives, 'objective', 'objectives.json');
  const A = list(b.automation?.agents, 'agent', 'automation.json › agents');
  const kinds = { resource: R, tech: N, discovery: D, entry: E, mystery: M, set: S, objective: O, agent: A, item: I, facility: F, recipe: RC, collectible: CT, fleet: new Map(Object.keys(g.systems?.fleet?.types || {}).map(id => [id, true])) };
  const currency = g.economy?.currency;
  for (const id of Object.keys(g.systems || {})) if (registries && !registries.systems.has(id)) err('game.json › systems', `no system "${id}" is registered${hint('systems', id) || " by the game's modules or extensions"}`);
  // content accounting: resources may declare what they contain (e.g. { "gold": 0.3 } grams per
  // unit). No recipe may put out more of an element than its inputs hold; anything it does not
  // put out must be declared in "losses", so nothing valuable appears or vanishes silently.
  const contentOf = (list, el) => Object.entries(list || {}).reduce((t, [r, q]) => t + q * (R.get(r)?.x.contains?.[el] ?? 0), 0);
  const elements = new Set(); for (const { x } of R.values()) for (const el of Object.keys(x.contains || {})) elements.add(el);
  for (const { x, where } of RC.values()) for (const el of elements) {
    const cin = contentOf(x.inputs, el), cout = contentOf(x.outputs, el), loss = x.losses?.[el] ?? 0, tol = 1e-9 + 1e-6 * cin;
    if (cout + loss > cin + tol) err(where, `creates ${el}: inputs hold ${+cin.toFixed(6)}, outputs and losses ${+(cout + loss).toFixed(6)}`);
    else if (cin - cout - loss > tol) err(where, `loses ${+(cin - cout - loss).toFixed(6)} ${el} without declaring it in "losses"`);
  }
  // evidence ("keep": true) can never be sold or used up: no price, no recipe input, no cost
  for (const { x, where } of R.values()) if (x.keep) {
    if (x.sellable !== false) err(where, 'a "keep" resource must set "sellable": false');
    for (const { x: rc, where: w2 } of RC.values()) if (x.id in (rc.inputs || {})) err(w2, `consumes "${x.id}", which is marked keep`);
    for (const { x: n, where: w2 } of N.values()) if (x.id in (n.cost || {})) err(w2, `costs "${x.id}", which is marked keep`);
    for (const { x: d, where: w2 } of D.values()) for (const st of Object.values(d.stages || {})) if (x.id in (st.cost || {})) err(w2, `a stage costs "${x.id}", which is marked keep`);
  }
  const need = (kind, id, where) => { if (!kinds[kind].has(id)) err(where, `unknown ${kind} "${id}"`); };
  const resOrCurrency = (obj, where) => { for (const k of Object.keys(obj || {})) if (k !== currency) need('resource', k, where); };
  // every object in a condition needs a key something will read
  const KNOWN = ['all', 'any', 'not', 'tech', 'discovery', 'entry', 'mystery', 'set', 'objective', 'flag', 'counter', 'resource', 'currency', 'stat', 'world', 'agents'];
  const keys = (c, where) => {
    if (Array.isArray(c)) return c.forEach(x => keys(x, where));
    if (!c || typeof c !== 'object') return;
    for (const k of ['all', 'any', 'not']) if (k in c) keys(c[k], where);
    if (!Object.keys(c).some(k => KNOWN.includes(k) || registries?.conditions.has(k)) && registries) err(where, `unknown condition ${JSON.stringify(c)}`);
  };
  const cond = (c, where) => {
    keys(c, where);
    let refs; try { refs = references(c); } catch (x) { err(where, x.message); return; }
    for (const r of refs) r.kind === 'state' ? err(where, `unknown discovery state "${r.id}" (use ${Object.keys(STATE_INDEX).join(', ')})`) : need(r.kind === 'agent' && r.id in (g.systems?.fleet?.types || {}) ? 'fleet' : r.kind, r.id, where);
  };
  const effects = (list, where) => {
    (list || []).forEach((x, i) => {
      const w = `${where}[${i}]`;
      if (!x || typeof x.type !== 'string') return err(w, 'effect needs a "type"');
      if (!Object.hasOwn(BUILTIN_EFFECTS, x.type) && !registries?.effects.has(x.type)) return err(w, `unknown effect type "${x.type}"`);
      const refMap = { 'equip': ['item', x.item], 'unlock-technology': ['tech', x.id], 'unlock-recipe': ['recipe', x.id], 'unlock-facility': ['facility', x.id], 'set-facility': ['facility', x.facility], 'add-agent': ['agent', x.agent], 'journal-entry': ['entry', x.id], 'reveal-location': ['discovery', x.id], 'advance-discovery': ['discovery', x.id], 'complete-objective': ['objective', x.id], 'grant-resource': ['resource', x.resource] };
      if (refMap[x.type]) need(refMap[x.type][0], refMap[x.type][1], w);
      if (x.type.endsWith('-stat') && (typeof x.stat !== 'string' || typeof x.value !== 'number')) err(w, `${x.type} needs "stat" (string) and "value" (number)`);
      if (x.type === 'advance-discovery' && !(x.state in STATE_INDEX)) err(w, `unknown state "${x.state}"`);
    });
  };

  for (const { x, where } of RC.values()) {
    need('facility', x.facility, where + ' › facility'); resOrCurrency(x.inputs, where + ' › inputs'); resOrCurrency(x.outputs, where + ' › outputs'); cond(x.requires, where + ' › requires');
    if (!Object.keys(x.inputs || {}).length) warnings.push(`${where}: recipe has no inputs`);
  }
  for (const { x, where } of F.values()) {
    if (!['processor', 'market'].includes(x.kind)) err(where, `kind must be "processor" or "market"`);
    (x.accepts || []).forEach(r => need('resource', r, where + ' › accepts'));
    if (Array.isArray(x.autoSell)) x.autoSell.forEach(r => need('resource', r, where + ' › autoSell'));
  }
  for (const { x, where } of I.values()) effects(x.effects, where + ' › effects');
  for (const { x, where } of N.values()) {
    (x.requires || []).forEach(r => { need('tech', r, where + ' › requires'); if (r === x.id) err(where, 'requires itself'); });
    cond(x.conditions, where + ' › conditions'); resOrCurrency(x.cost, where + ' › cost'); effects(x.effects, where + ' › effects');
  }
  for (const { x, where } of D.values()) {
    for (const [k, st] of Object.entries(x.stages || {})) {
      const w = `${where} › stages.${k}`;
      if (!STAGE_KEYS.has(k)) err(w, `unknown stage (use ${[...STAGE_KEYS].join(', ')})`);
      if (!STAGE_TYPES.has(st?.type)) err(w, `unknown stage type "${st?.type}"`);
      cond(st?.when, w + '.when'); resOrCurrency(st?.cost, w + '.cost');
    }
    for (const [state, list] of Object.entries(x.rewards || {})) { if (!(state in STATE_INDEX)) err(`${where} › rewards`, `unknown state "${state}"`); effects(list, `${where} › rewards.${state}`); }
    for (const k of ['identifyAt', 'initialState', 'finalState']) if (x[k] && !(x[k] in STATE_INDEX)) err(where, `${k} "${x[k]}" is not a state`);
    if (x.placement?.target && g.world?.adapter === 'free-space') { /* checked by the world adapter at placement */ }
  }
  for (const { x, where } of CT.values()) effects(x.rewards, where + ' › rewards');
  for (const { x, where } of E.values()) { cond(x.when, where + ' › when'); effects(x.rewards, where + ' › rewards'); }
  (b.narrative?.connections || []).forEach((c, i) => { const w = `narrative.json › connections[${i}]`; need('entry', c.a, w); need('entry', c.b, w); cond(c.when, w); });
  for (const { x, where } of M.values()) { x.clues.forEach(c => need('entry', c, where + ' › clues')); if (x.resolution) need('entry', x.resolution, where + ' › resolution'); cond(x.resolvedWhen, where + ' › resolvedWhen'); effects(x.rewards, where + ' › rewards'); }
  for (const { x, where } of S.values()) { x.items.forEach((it, i) => it.discovery ? need('discovery', it.discovery, `${where} › items[${i}]`) : it.collectible ? need('collectible', it.collectible, `${where} › items[${i}]`) : err(`${where} › items[${i}]`, 'needs "discovery" or "collectible"')); effects(x.rewards, where + ' › rewards'); }
  for (const { x, where } of O.values()) { cond(x.when, where + ' › when'); cond(x.visibleWhen, where + ' › visibleWhen'); effects(x.rewards, where + ' › rewards'); }
  for (const { x, where } of A.values()) { need('facility', x.home, where + ' › home'); if (x.deliverTo) need('facility', x.deliverTo, where + ' › deliverTo'); (x.resources || []).forEach(r => need('resource', r, where + ' › resources')); (x.overburden || []).forEach(r => need('resource', r, where + ' › overburden'));
    if (x.targeting && !['nearest', 'richest', 'area'].includes(x.targeting)) err(where + ' › targeting', `unknown targeting "${x.targeting}" (nearest, richest, area)`);
    if (x.behavior && registries && !registries.behaviors.has(x.behavior)) err(where + ' › behavior', `no behaviour "${x.behavior}" is registered`); }
  (g.player?.startingTech || []).forEach(t => need('tech', t, 'game.json › player.startingTech'));
  Object.keys(g.player?.startingAgents || {}).forEach(t => need('agent', t, 'game.json › player.startingAgents'));
  (g.player?.gauges || []).forEach((gd, i) => { effects(gd.onEmpty, `game.json › player.gauges[${i}].onEmpty`); if (gd.refill) need('facility', gd.refill.facility, `game.json › player.gauges[${i}].refill`); });
  (g.buildings || []).forEach((bd, i) => cond(bd.when, `game.json › buildings[${i}].when`));

  // references the engine follows at run time
  const hud = g.ui?.hud || {};
  if (hud.home) need('facility', hud.home, 'game.json › ui.hud.home');
  if (hud.goal) need('objective', hud.goal, 'game.json › ui.hud.goal');
  (hud.storage || []).forEach((x, i) => need('resource', typeof x === 'string' ? x : x.resource, `game.json › ui.hud.storage[${i}]`));
  if (g.audio?.ambient && !g.audio.loops?.[g.audio.ambient]) err('game.json › audio.ambient', `no loop "${g.audio.ambient}"`);
  const tracks = new Set((tech.tracks || []).map(t => t.id));
  for (const { x, where } of N.values()) if (x.track && tracks.size && !tracks.has(x.track)) err(where + ' › track', `unknown track "${x.track}"`);
  for (const { x, where } of R.values()) if (x.looksLike) need('resource', x.looksLike, where + ' › looksLike');
  for (const { x, where } of F.values()) if (x.outputTo && !['storage', 'carried'].includes(x.outputTo)) err(where + ' › outputTo', `unknown inventory "${x.outputTo}" (storage, carried)`);
  const generator = g.world?.generator;
  if (typeof generator === 'string' && registries?.generators && !registries.generators.has(generator)) err('game.json › world.generator', `no generator "${generator}" is registered`);
  // a node that needs two rivals of an exclusive group, however indirectly, is out of reach
  const needs = (id, seen = new Set()) => { if (!seen.has(id) && N.has(id)) { seen.add(id); for (const r of N.get(id).x.requires || []) needs(r, seen); } return seen; };
  for (const [id, { where }] of N) {
    const taken = new Map();
    for (const r of needs(id)) { const group = N.get(r).x.exclusiveGroup; if (!group) continue; if (taken.has(group)) { err(where, `can never be bought: it needs both "${taken.get(group)}" and "${r}" of exclusive group "${group}"`); break; } taken.set(group, r); }
  }

  // technology graph: cycles
  const color = new Map(), stack = [];
  const visit = id => {
    color.set(id, 1); stack.push(id);
    for (const r of N.get(id)?.x.requires || []) {
      if (!N.has(r)) continue;
      if (color.get(r) === 1) err('technology.json', `dependency cycle: ${[...stack.slice(stack.indexOf(r)), r].join(' → ')}`);
      else if (!color.get(r)) visit(r);
    }
    stack.pop(); color.set(id, 2);
  };
  for (const id of N.keys()) if (!color.get(id)) visit(id);

  // unreachable nodes: locked with no unlocker, or depending on one, or needing two exclusive siblings
  const unlockers = new Set();
  const scanUnlocks = list => (list || []).forEach(x => { if (x?.type === 'unlock-technology') unlockers.add(x.id); });
  for (const { x } of N.values()) scanUnlocks(x.effects);
  for (const { x } of D.values()) Object.values(x.rewards || {}).forEach(scanUnlocks);
  for (const { x } of E.values()) scanUnlocks(x.rewards);
  for (const { x } of M.values()) scanUnlocks(x.rewards);
  for (const { x } of S.values()) scanUnlocks(x.rewards);
  for (const { x } of O.values()) scanUnlocks(x.rewards);
  const reach = new Map();
  const reachable = (id, seen = new Set()) => {
    if (reach.has(id)) return reach.get(id);
    if (seen.has(id) || !N.has(id)) return false;
    seen.add(id);
    const x = N.get(id).x;
    let ok = !x.locked || unlockers.has(id);
    const groups = new Map();
    for (const r of x.requires || []) {
      if (!reachable(r, seen)) ok = false;
      const gr = N.get(r)?.x.exclusiveGroup; if (gr) { if (groups.has(gr)) ok = false; groups.set(gr, r); }
    }
    reach.set(id, ok); return ok;
  };
  for (const [id, { where }] of N) if (!reachable(id)) err(where, 'technology can never be obtained (locked without an unlock-technology effect, or depends on one / on two mutually exclusive choices)');
  return { errors, warnings };
}
