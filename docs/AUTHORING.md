# Authoring games

This guide walks from an empty folder to a playable game, then covers the parts you will want
next: assets, technology trees, discoveries and narratives, machines, custom code and new
world types. Field-by-field reference lives in [SCHEMAS.md](SCHEMAS.md).

The fastest way to start is to copy `games/example-snowfield/`. It is a complete small game
(snow, a press, a trading post, two upgrade ladders, a buried mammoth with a three-clue
mystery, two victory goals) made only from definition files. There is no JavaScript in it.

## 1. A new game in five files

```text
games/my-game/
  game.json          identity, world, player, presentation, interface wording
  resources.json     what can be collected and made
  recipes.json       where it is processed and sold
  technology.json    upgrades and equipment
  assets.json        models built from primitives
```

`game.json` names the engine modules the game uses, for a walking game on terrain
`"modules": ["heightfield", "ground"]` (the table is in ARCHITECTURE.md).

Add an entry to `games/index.json` and open `index.html#my-game`. While you work:

```sh
node tools/validate.mjs games/my-game        # schema, references, cycles, unreachable research
node tools/simulate.mjs games/my-game --hours 1   # does it play?
```

The engine validates on load too; a broken reference stops the game with a message that names
the file and the field.

### The loop

Every game in this engine has the same skeleton, and each piece is data:

1. **Collect.** The world adapter holds the raw material (`world.resource` for a heightfield,
   `composition`/`layers` for free-space objects). The player's tool sets `extractionAmount`,
   `extractionInterval`, `extractionRadius` and `reach`.
2. **Carry.** `player.inventory.rules` limit what the player holds, by quantity, mass or
   volume, usually through a stat (`capacity`, `cargoMass`) that equipment raises.
3. **Process.** A `processor` facility near home takes deliveries (`autoDeposit`) and runs
   recipes. One-trillion-grains' kiln is `{ "inputs": { "sand": 5 }, "outputs": { "glass-pane": 1 } }`.
4. **Sell.** A `market` facility buys products. Money (`economy.currency`) and resources both
   pay for research.
5. **Improve.** Technology nodes equip better items and change stats; ladders give the classic
   "next tier" shop.
6. **Discover.** Discoveries sit in the world and move through their states as the player digs,
   scans, researches and interacts. The journal records what was learned.
7. **Automate.** `add-agent` effects create machines that run the same loop on their own.

### Wording and look

Nothing the player reads is built into the engine. `ui.terms` names the cargo, the tool's
output, the home facility, the panels and the messages; `ui.theme` sets colours and fonts;
`ui.hud` chooses which resources and goal appear; `ui.tabs` chooses the panels;
`ui.tutorial` holds hints with conditions. `presentation` sets the sky, light, fog, terrain
colours, minimap colours and particle colours.

## 2. Assets

Assets are looked up by id. Two kinds:

**Composite models** in `assets.json`, built from primitives with nested transforms:

```json
{
  "materials": { "iron": { "color": [0.3, 0.31, 0.34], "jitter": 0.05 } },
  "models": {
    "derelict-satellite": { "parts": [
      { "shape": "cylinder", "size": [1, 1, 2], "material": "iron" },
      { "shape": "box", "size": [3, 0.1, 1.5], "position": [2, 0, 0], "material": "solar" },
      { "shape": "asset", "asset": "antenna", "position": [0, 2, 0], "rotation": [0, 0.5, 0] },
      { "position": [-2, 0, 0], "scale": 0.8, "parts": [ ... nested group ... ] }
    ] },
    "vm-shovel": { "viewmodel": { "kind": "tool", "pos": [0.22, -0.24, -0.5], "rot": [0.5, 0.15, 0] },
                   "parts": [ ... ] }
  }
}
```

Shapes: `box` (`size` w, h, d), `cylinder` (r0, r1, h), `cone` (r, h), `sphere` (r), `beam`
(`from`, `to`, `size` w, h), `ring` (r, thickness), `asset` (another model). Every part takes
`position`, `rotation` (x, y, z radians), `scale` and `segments`. A `viewmodel` block makes a
model usable in the player's hands (`kind`: `hand`, `tool`, `held`, `fixed`, `orb`, `ring`,
`swing`, `shake`). `swing` raises the part over the shoulder and brings it down on every action
(a pickaxe: give `pivot` and an orientation `M0`); `shake` holds it still and makes it vibrate
while the player is working (augers, drills, a machine's controls).

**Generated assets** come from an extension module when JSON is not enough: shapes that depend
on parameters, salvage with parts tied to its layers, held tools with several animated parts,
cockpits.

```js
// games/my-game/extensions/things.js
import { MB, M4 } from '../../../engine/rendering/Geometry.js';

export function register(api) {
  api.registries.assets.register('rock-arch', (mb, params) => {
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * i / 8;
      mb.box(M4.chain(M4.T(Math.cos(a) * 6, Math.sin(a) * 6, 0), M4.RZ(a)), 1.4, 1.2, 2, [0.6, 0.45, 0.35], 0.1);
    }
  });
  // a salvage object: each part names the salvage layer it belongs to and disappears with it
  api.registries.assets.register('old-probe', () => {
    const skin = new MB(), core = new MB();
    skin.sphere(M4.I(), 2, 12, 8, [0.85, 0.66, 0.26]);
    core.box(M4.I(), 1.6, 1.6, 1.6, [0.2, 0.2, 0.22]);
    return [{ mb: skin, layer: 0 }, { mb: core, layer: 1 }];
  });
}
```

List the module in `game.json` → `"extensions": ["./extensions/things.js"]`. A generator
receives `(mb, params, ctx)`, draws into `mb` and may return parts with extra fields (`layer`,
`emis`, `alpha`, `mode`, viewmodel `kind`). `ctx.world` is the live world, so a generator can
build geometry that follows the terrain (Gold Fever's river surface and bridges).

Two part conventions are worth knowing. A **ride** (an equipment item's `visual.ride`, drawn at
the player's feet) may return parts with `kind: 'load'` and a `pos`: they are scaled by how full
the player's inventory is, so a wheelbarrow visibly fills. A part with `mode: 5` uses the
**flowing water** shader: its vertex colour is (flow x, flow z, depth 0–1) and the surface moves
along the flow, darkens with depth, catches the sun and foams where it is shallow or falls. The same registry takes terrain generators
(`registries.generators`), world adapters (`registries.worlds`), extra condition keys
(`registries.conditions`) and extra effect types (`registries.effects`).

Keep game rules in JSON and use JavaScript for things that are genuinely code: geometry,
terrain functions, a new condition such as "is it night", a new effect such as "spawn a storm".

## 3. Technology trees

```json
{ "id": "magnetic-collector", "name": "Magnetic collector", "track": "collection",
  "requires": ["extended-grabber"],
  "conditions": { "discovery": "odd-alloy", "state": "investigated", "label": "A sample to study" },
  "cost": { "credits": 250, "aluminum": 20 },
  "effects": [ { "type": "equip", "item": "magnetic-collector" },
               { "type": "add-stat", "stat": "reach", "value": 3 } ] }
```

- **Ladders.** Give a track `"ladder": true` and number its nodes with `tier`. Each tier
  usually `equip`s an item in one slot; the shop shows the next tier and what it changes
  (`ui.itemStats` picks the stats shown). Items use `set` modifiers at their tier, so stats
  added by other research stack on top of whatever is equipped.
- **Branches.** Everything else appears in the research panel by track, with prerequisites
  and costs. `requires` lists research; `conditions` can ask for anything (a discovery state,
  an objective, a statistic) and its `label` is what the player sees.
- **Gates.** `"locked": true` hides a node until an effect unlocks it, which is how
  discoveries open new research. `"exclusiveGroup"` makes a choice. `"repeatable"` with
  `costScale` and `maxLevel` makes something you buy many times (machines, power).
- **Effects** cover stats, equipment, recipes, facilities, machines, flags, abilities and
  regions (see SCHEMAS.md). Abilities and regions are flags that conditions, buildings and
  your extension code can test.

The validator reports cycles, references to missing nodes, items, recipes or agents, and
nodes nobody can ever unlock. It also reports unknown condition keys and references the engine
follows at run time (the HUD's facility, goal and resources, sounds, tracks, generators), and warns
about keys nothing reads. A heightfield may have at most 256 vertices a side and 16 materials.

## 4. Discoveries and narratives

A discovery is a thing in the world with a story attached. Write it as a short state machine:

```json
{ "id": "glyph-rs3", "name": "The mark on RS-3", "unknownName": "Paint flaking off a rocket stage",
  "type": "artifact",
  "placement": { "strategy": "entity", "target": "rs-3" },
  "stages": {
    "detect":      { "type": "scan" },
    "expose":      { "type": "material-removed", "fraction": 0.05 },
    "investigate": { "type": "interact", "verb": "Photograph the mark" },
    "understand":  { "type": "when", "when": { "entry": "signal-pattern" } }
  },
  "rewards": { "investigated": [ { "type": "journal-entry", "id": "glyph-one" } ] } }
```

Guidelines that worked for both games:

- **Put the clue in the world first.** The RS-3 mark is painted on the hull model, under a
  layer of paint that disappears as the stage is stripped; the desert obelisk is a real mound of
  sand that the player digs away. The journal entry confirms what the player already saw.
- **Use `unknownName`.** Until a discovery is identified it is "Paint flaking off a rocket
  stage", not "Alien glyph". Mysteries are not listed until one of their clues is known.
- **Make early clues unreadable.** Give an artifact an `understand` stage that waits for research
  or for another entry, so the same object means more later.
- **Chain through entries and locations.** Entries with `when` unlock themselves when their
  clues are known (`signal-pattern` needs both glyphs and the transponder). A reward of
  `reveal-location` moves a hidden site to `detected`, which is how decoded coordinates point
  the player somewhere new.
- **Tie it back to the economy.** Rewards can unlock research (`unlock-technology`), recipes and
  machines, so understanding the mystery changes what the player can build.
- **Mysteries** list their clue entries and resolve on a condition; their resolution entry is
  the payoff. **Sets** reward collecting related finds.
- **Never strand the player.** `dig` stages pass on their own if the spot is already dug out;
  interaction costs can be paid from anything the station holds; markets can sell a missing
  material. Test the chain headlessly: `ENGINE.dev().revealAll()` in the browser or a short
  script against `Engine` (see `tests/progress.test.mjs`).

Placement strategies: on a heightfield, `fixed` (with an optional `mound` to bury it) or
`random`; in free space, `inside-entity` (hidden until `revealAt` of the host is removed),
`entity`, `region` (covered by every designated object within `radius`) and `fixed`.

## 5. Machines

```json
{ "id": "collector-drone", "name": "Collection drone", "home": "salvage-station",
  "movement": "space", "speed": 18, "capacityMass": 60,
  "extraction": { "amount": 6, "interval": 0.6, "radius": 6 },
  "energy": { "capacity": 200, "drain": 1, "recharge": 25 },
  "capabilities": { "cuttingPower": 0 }, "range": 2500, "asset": "agent-collector" }
```

Machines go idle → find a target (`world.findExtractionTarget`) → travel → collect through the
same extraction call as the player → return → unload into the home processor → recharge. Far
from the player they simulate in coarse steps. Technology adds them (`add-agent`) and the
`agentSpeed`, `agentCapacity`, `agentYield` and `agentRate` stats improve all of them.

Three optional fields make them smarter without code: `overburden` lets a machine dig through
worthless cover to what it wants and pile the cover beside the hole; `targeting: "richest"`
sends it where a game system says the ground is best (`engine.hooks.targetWeight`), and
`"area"` keeps it inside a work area the player draws. For a machine that does something else
entirely, register a behaviour and name it in `behavior` (see §7).

## 6. A new kind of world

When neither the heightfield nor free space fits (caves, an asteroid surface, underwater
voxels), write an adapter. It must implement the contract in `engine/world/WorldContract.js`;
the extraction request and response formats are documented in ARCHITECTURE.md.

```js
export class AsteroidWorld {
  initialize(def, seed, ctx) { /* build from seed; ctx.rng, ctx.registries, ctx.discoveries */ }
  update(dt) {}
  raycast(origin, dir, maxDist) { /* -> { point, normal, distance, entityId? } */ }
  queryResources({ center, radius }) { return { ore: 0 }; }
  extract(req) { return { removed: {}, affected: [], depleted: [], revealed: [] }; }
  deposit(position, resources) { return {}; }   // what was put down
  findEntities({ center, radius }, filter) { return []; }
  getRemainingResources() { return { ore: 0 }; }
  getDiscoverableEntities(region) { return []; }   // discovery sites reaching into the region
  serialize() { return {}; }      // only what changed since initialize()
  restore(state) {}
  dispose() {}
  // optional: placeDiscovery, sitePosition, siteExposure, findExtractionTarget, metric,
  // changedSince(version) for views that follow changes
}
export function register(api) { api.registries.worlds.register('asteroid', AsteroidWorld); }
```

Before writing an adapter, check whether the heightfield's **geological layers** are enough.
Listing `materials` in the world definition gives every vertex a stack of materials, each a
resource with its own value, content and tool requirement, while the terrain still deforms,
renders and saves as before. The generator describes the column at each point:

```js
export const valley = {
  bed: (x, z, p, seed, world) => surface(x, z) - columnDepth(x, z),
  column: (x, z) => nearRiver(x, z)
    ? [['river-sand', 0.4], ['gravel-medium', 1.2], ['black-sand', 0.05]]
    : [['topsoil', 0.5], ['rock', 2]],
  sites: world => ({ camp: [16, 224], cabin: [120, -80] }),   // named places
  decor: (world, rng) => pines(world, rng),                    // batched scenery
};
api.registries.generators.register('valley', valley);
```

Rules the engine relies on: `extract` never removes more than `req.limit` allows and reports
exactly what it removed; `serialize`/`restore` round-trip; the same seed builds the same world.
Run `assertWorldAdapter(world)` and the adapter checks in `tests/world.test.mjs` against it.
For rendering, register a view under the adapter's name with `api.registries.views` (see
`engine/modules/heightfield/browser.js`);
nothing in the economy, research, discovery or automation code changes.

## 7. Game systems and interface plugins

Some games need rules that are not resources, recipes or technology: Gold Fever's survey keeps
what the player knows about the ground, and its ledger keeps records. Write them as a **system**
(simulation, saved, no DOM) and, separately, a **UI plugin** (interface only):

```js
class Weather {
  constructor(engine, config) { this.e = engine; this.cfg = config; this.rain = 0; }
  newGame() { this.rain = 0; }
  update(dt) { this.rain = Math.max(0, Math.sin(this.e.time / this.cfg.period)); }
  serialize() { return { rain: this.rain }; }
  restore(s) { this.rain = s?.rain ?? 0; }
  // optional: let machines prefer some ground
  // (in the constructor) engine.hooks.targetWeight = (x, z, agentType) => ...
}
const weatherUi = {
  install(game) {
    game.addHudLine((g, frame) => g.engine.systems.weather.rain > 0.5 ? '<b>Raining</b>' : '');  // HTML
    game.addAction({ id: 'shelter', key: 'KeyT', label: 'Take shelter', touchLabel: 'HIDE', run: g => { /* ... */ } });
    game.addTab('weather', 'Weather', (g, body) => { body.innerHTML = '...'; });
    game.addMapLayer((ctx, size, toMap, { full, scale }) => { /* draw on the minimap canvas */ });
    game.addLoopGain(g => ({ rain: g.engine.systems.weather.rain }));   // audio loop volumes
    game.addFrame(dt => { /* every frame: overlays, timers */ });
  },
};
export function register(api) {
  api.registries.systems.register('weather', Weather);
  api.registries.ui.register('weather', weatherUi);
}
```

Name the system in `game.json` → `"systems": { "weather": { "period": 120 } }` and add the tab
id to `ui.tabs`. Machines with a `behavior` get `step(agent, type, dt, automation)` from
`registries.behaviors`. A system can also help the economy simulator play the game (a
`simulator` object; see BALANCE.md). Plugins are installed again whenever a new engine is
created (a new game or a load), so keep their state on `game`, not in module variables.

**A world that changes by itself.** Snowbound's weather is a system like the one above, grown up:
every second it adds snow to every vertex with `world.accrete('fresh-snow', (idx, x, z) => kg)`,
its contracts system turns packed powder into packed snow with `world.strata.convert(...)`, and
what the player clears is put beside the road with `world.depositAt(idx, ...)`. Pay is a mass
balance: what was on the road, plus what fell on it, minus what is on it now. Nothing in the
engine knows about snow; `games/snowbound/extensions/winter.js` is the worked example, and its
`simulator` getter shows how to teach the bot a loop the default trip cannot play (`trip`) and
income the estimate cannot see (`income`).

## 8. Balancing

See [BALANCE.md](BALANCE.md). The short version: run every strategy, look at the time to the
first upgrade, the longest gap between new capabilities, the bottleneck list and whether every
victory goal is reached, change costs and yields, and run again.
