# Game definition schemas

A game is a folder under `games/` with a manifest (`game.json`), up to seven definition files and
optional extension modules. Every identifier is a stable lowercase string (`a-z`, `0-9`, `-`);
nothing refers to anything by array position. `engine/tools/GameValidator.js` holds the
machine-readable version of this document and runs when a game loads, in the tests and from
`node tools/validate.mjs <dir>`. Errors name the file, the item and the field, for example:

```text
technology.json › nodes[12] "cargo-drone": requires unknown technology "no-such-tech"
technology.json: dependency cycle: cargo-drone -> autonomous-salvage-tug -> cargo-drone
discoveries.json › "odd-alloy" › stages.detect: unknown stage type "telepathy"
```

Fields marked `?` are optional.

## Shared languages

### Conditions

Used wherever something becomes true: technology `conditions`, recipe `requires`, discovery
stages, journal entries, mysteries, objectives, buildings, tutorial hints.

| Form | True when |
|---|---|
| `"epigraphy"` | that technology is owned (shorthand) |
| `{ "tech": id, "level"?: n }` | owned (at level n or above) |
| `{ "discovery": id, "state": "investigated" }` | the discovery has reached that state or beyond |
| `{ "entry": id }`, `{ "mystery": id }`, `{ "set": id }`, `{ "objective": id }` | known / resolved / complete |
| `{ "flag": name, "value"?: v }` | a flag set by an effect |
| `{ "counter": "delivered:sand", "gte": 1e12 }` | a statistic (also `gt`, `lte`, `lt`, `eq`) |
| `{ "resource": id, "in"?: "storage", "gte": n }` | holding at least n |
| `{ "currency": true, "gte": n }` | balance |
| `{ "stat": "cuttingPower", "gte": 1 }` | current stat value |
| `{ "world": "removedFraction", "gte": 0.95 }` | a world metric |
| `{ "agents": id \| "*", "gte": n }` | machine count |
| `{ "all": [...] }`, `{ "any": [...] }`, `{ "not": c }` | logic |

A comparison may give more than one bound (`{ "gte": 2, "lt": 5 }`), and all must hold.

Any condition can carry `"label"`, which the interface shows instead of a generated description
("Needs a cutting laser").

### Effects

Used by technology `effects` and by every `rewards` list.

| Type | Fields | Persistent |
|---|---|---|
| `add-stat`, `multiply-stat`, `set-stat`, `override-stat` | `stat`, `value`, `priority?` | yes |
| `equip` | `item` (equipment id) | yes |
| `unlock-technology`, `unlock-recipe`, `unlock-facility` | `id` | yes |
| `set-facility` | `facility`, `prop` (`auto`, `autoSellPeriodic`, …), `value`, `label?` | yes |
| `set-flag` | `flag`, `value?`, `label?` | yes |
| `ability` | `id`, `label?` (sets flag `ability:<id>`) | yes |
| `unlock-region` | `id`, `label?` (sets flag `region:<id>`) | yes |
| `grant-currency` | `amount` or `scale: { stat, factor, base?, min?, max? }` | no |
| `grant-resource` | `resource`, `amount`, `to?` (`storage`, `carried`) | no |
| `add-agent` | `agent`, `count?` | no |
| `journal-entry` | `id` | no |
| `reveal-location` | `id` (a discovery: moves it to detected) | no |
| `advance-discovery` | `id`, `state` | no |
| `complete-objective` | `id` | no |
| `message` | `title`, `text`, `kind?` | no |
| `recall` | `dropFraction?`, `message?` (return to base, lose part of the cargo) | no |

Persistent effects are re-applied from history when a save loads; one-shot effects are stored
as their results. That is why a unique reward can never pay out twice.

**Stat modifier order.** For each stat: start from the base value; if any `set` modifiers
exist, the one with the highest `priority` (latest wins a tie) replaces the base; then all `add`
values are added; then all `multiply` values multiply; then an `override` (highest priority)
replaces everything; finally the stat's `min`/`max` clamp. Equipment items use `set` at their
tier as priority, so a better item in the same slot always wins and upgrades that add or multiply
keep working on top of it.

## game.json

```jsonc
{
  "id": "orbital-janitor", "version": "1.0.0", "title": "Orbital Janitor",
  "tagline"?: "...", "description"?: "...",
  "modules": ["free-space", "flight"],   // engine modules the game uses (see ARCHITECTURE.md)
  "seed"?: 2077,                                  // world seed
  "extensions"?: ["./extensions/orbital.js"],     // ES modules with register(api)
  "systems"?: { "survey": { ...config } },        // extension simulation systems (below)
  "simulator"?: { "gateways"?: true, "automationFloor"?: 0.2 },  // economy-simulator options (BALANCE.md)
  "definitions": { "resources": "./resources.json", ... },     // any file left out is empty
  "economy": { "currency": "credits", "symbol": " cr", "symbolAfter"?: true, "startingBalance"?: 0 },
  "world": { "adapter": "free-space" | "heightfield", ... },  // see below
  "player": {
    "controller": "flight" | "ground", "spawn": [x, y, z], "yaw"?, "pitch"?,
    "stats": { "cargoMass": 10, "extractionAmount": 0.5, ... }, // base values
    "inventory": { "rules": [ { "type": "quantity" | "mass" | "volume", "stat"?: "cargoMass", "limit"?: n,
                                "resources"?: [...], "category"?: "fluid" } ] },
    "gauges"?: [ { "id": "oxygen", "label", "max": "oxygenCapacity", "drain": 1, "warnAt"?: 0.25,
                   "refill": { "facility", "radius", "rate" }, "onEmpty": [effects], "unlimitedAt"?: 1e9 } ],
    "startingTech": ["collection-manual-grabber", ...],
    "startingResources"?: { "storage": { id: n } }, "startingAgents"?: { id: n }
  },
  "stats"?: { "cargoMass": { "label": "Cargo", "unit": "kg", "min"?, "max"? } },
  "presentation": { "environment", "sun", "sunColor", "ambientSky", "ambientGround", "fog", "fogDensity",
                    "clear", "near", "far", "fov", "sky": { "type": "gradient" | "space", "planet"? },
                    "titleCamera", "glints", "particles", "markers", "emitters": [...] },
  "buildings"?: [ { "asset", "position", "rotation"?, "scale"?, "when"?: condition,
                    "pulse"?, "emissive"?, "alpha"?, "glow"?, "stock"?, "map"?,
                    "site"?: "falls-lower", "discovery"?: id, "offset"?: [x, y, z],   // heightfield anchors
                    "onBedrock"?: true, "onGround"?: true, "onSurface"?: true } ],
  "ui": { "theme": { colours, "font", "display", "fontsUrl", ... }, "title", "terms", "hud",
          "itemStats", "tabs", "glyphs", "tutorial", "pauseText" },
  "audio"?: { "sounds": { id: [layers] }, "loops": { id: {...} }, "ambient"? },
  "controls"?: [["W A S D", "fly"], ...]
}
```

**Heightfield anchors.** A building can sit at a named site of the world generator (`site`) or
at a discovery's site (`discovery`), moved by `offset`. Its height is the current surface by
default for `site` (bedrock for `discovery`), the original ground before any digging
(`onGround`), bedrock (`onBedrock`) or the current surface (`onSurface`), plus `offset[1]`.

**Presentation additions** (all optional): `terrain.materials` colours each layered-world
material (`{ "clay": [r, g, b] }`, falling back to the resource's `color`), `terrain.outerMaterial`
colours the ring beyond the edge, `terrain.ripple` (default 0.055), `terrain.cracks` (0.22) and
`terrain.coverDepth` (metres of material that fully hide the rock colour, 0.3) tune the surface
texture, `water.shallow`/`water.deep` colour water, `decorDistance`
(metres, default 420) is how far batched decor is drawn. Emitters may give `site` (+ `offset`)
instead of `position`, and two more kinds exist for falling water: `mist` (`spread`, `height`,
`rate`, `size`, `alpha`, `color`) and `splash` (`spread`, `count`, `height`, `size`, `color`).

**`ui.hud.rideSlot`** names the equipment slot whose item is drawn at the player's feet
(default `feet`; Gold Fever uses its `carry` slot for buckets, barrows and trucks).

`ui.terms` renames everything the player reads: `cargo`, `perAction`, `full`, `aim`, `empty`,
`blocked`, `journal`, `shop`, `touchPrimary`, the panel tab names and so on. The engine never
says "kiln", "bag" or "dig" on its own.

### world (heightfield)

```jsonc
{ "adapter": "heightfield", "generator": "sand-dunes", "size": 161, "cell": 3,
  "resource": "sand", "total": 1.08e12, "edgeMargin"?: 2, "params": { ... generator settings ... },
  "colliders": [ { "x", "z", "r" } | { "box": [...] } ] }
```

### world (heightfield with geological layers)

Add `materials` and the world holds a stack of layers per vertex instead of one material:

```jsonc
{ "adapter": "heightfield", "generator": "alder-valley", "size": 201, "cell": 3.25,
  "materials": ["topsoil", "river-sand", "gravel-low", "clay", "quartz-ore", "rock"],  // resource ids
  "layers"?: 6,              // slots per vertex, 1..12
  "dig"?: "level",           // a scoop brings the highest ground in reach down to a common level
  "amountPerMeter"?: 1000,   // resource units in one metre of depth (100 kg per vertex-metre in Gold Fever)
  "edgeMargin"?: 2, "colliders"?: [...] }
```

The generator (registered in `registries.generators`) provides, besides `bed`:

| Hook | Returns |
|---|---|
| `column(x, z, params, seed, world)` | `[[resourceId, thicknessInMetres], ...]` top first, at most `layers` |
| `prepare(world)`? | called once before anything else (lay out rivers, roads, sites) |
| `sites(world)`? | `{ name: [x, z] }`: named places for `placement.strategy: "site"`, buildings and emitters |
| `ground(x, z, params, seed, world)`? | the original surface (default bed + depth) |
| `far(x, z)`? | height of the terrain ring beyond the edge |
| `decor(world, rng)`? | `[{ asset, position, rotation?, scale?, onBed?, sink? }]`, merged into one mesh per 48 m chunk; `onBed` items stand on the ground under the material (trees in snow) and their chunks are never rebuilt when the material changes |

`bed` and other hooks now also receive the world as their fifth argument. Systems can change a
layered world while it runs: `world.accrete(resource, (idx, x, z) => amount, placed?)` adds
material everywhere in one pass (snowfall), `world.depositAt(idx, { resource: amount })` puts it
on one vertex, and `world.strata.convert(idx, from, to, amount, above?)` turns one material into
another in place without changing the mass (packing, icing). `world.compactLayers: true` lets a
full stack squeeze out near-empty slivers before it refuses new material (worlds that gain and
lose material all the time need it). A resource's `requires`
(`{ "rockPower": 1 }`) stops a dig at that layer unless the digger's capabilities meet it. Mounds
over discoveries take a `material`. Worlds without `materials` behave exactly as before.

### world (free-space)

```jsonc
{ "adapter": "free-space", "bounds": 9000, "cellSize": 150,
  "orbit": { "drift": 0.0007, "refRadius": 1800 },     // angular drift falls with distance
  "populations": [ {
      "id": "scrap", "kind": "piece" | "cluster" | "salvage",
      "count": 70, "distance": [70, 650], "height": [-90, 90],   // or "center" + "spread" + "flatten"
      "group"?: { "size": [5, 10], "spread": 9 },              // count = number of groups
      "mass"?: [min, max], "radius"?: [min, max], "fragments"?: [min, max],
      "assets"?: [...], "composition"?: { resource: share },   // pieces and clusters
      "layers"?: [ { "resource", "mass": [min, max], "requires"?: { "cuttingPower": 1 } } ],  // salvage, outermost first
      "designated"?: true, "spin"?: 2, "tags"?: [...] } ],
  "fixed": [ { "id", "kind", "asset", "position", "radius", "label"?, "layers" | "composition",
               "designated"?, "solid"?, "showWhen"?: condition, "showWithin"?: metres } ],
  "influx"?: { "interval": 10, "maxActive": 40, "distance", "height", "mass", "radius", "fragments", "composition" },
  "colliders": [ { "position", "radius" } ] }
```

### world (ocean)

An unbounded sea with islands, a seeded seabed and wrecks. Fields, and the `sea` and
`expedition` systems that go with it, are described in [OCEAN.md](OCEAN.md). Set
`presentation.renderer` to `"ocean"` to draw it, and `systems.water` (`{ settle?, soak?, flow? }`, heightfield worlds whose generator has `water(world)`;
`presentation.water.foam` scales the foam;
`presentation.terrain.dug` and `spoil` colour worked ground; see
`engine/modules/water/Water.js`) makes surface water flow over the terrain. A building with
`onSurface` stands on the ground and falls as it is dug away; `followGround` rebuilds an asset
shaped from the ground; a collider may have a `when` condition. `ui.hud.hideCargo` to hide the carry bar, or `ui.hud.hideTool` to hide only the tool line.

## resources.json

An array.

```jsonc
{ "id": "aluminum-scrap", "name": "Aluminum scrap", "description"?: "...",
  "unit"?: "kg", "mass"?: 1, "volume"?: 1, "value"?: 0.6,
  "category"?: "raw" | "processed" | "product" | "anomalous", "rarity"?: "common",
  "sellable"?: true, "color"?: [r, g, b], "icon"?: "glyph-id",
  "requires"?: { "cuttingPower": 1 },                  // extraction requirement
  "contains"?: { "gold": 0.25 },                       // element content per unit (conservation check)
  "looksLike"?: "river-gravel",                        // the HUD names it as this resource until known
  "keep"?: true }                                      // evidence: never sold, consumed or spent
```

`contains` declares what a unit of the resource holds (grams of gold per kilogram of gravel).
When any resource declares content, the validator checks every recipe element by element: the
outputs plus the recipe's `losses` must equal the inputs. A `keep` resource must set
`"sellable": false`, and nothing may consume it or charge it as a cost.

## technology.json

```jsonc
{
  "tracks"?: [ { "id": "collection", "name": "Collection equipment", "ladder"?: true, "branch"?: true, "icon"? } ],
  "nodes": [ {
    "id": "collection-magnetic-collector", "name": "Magnetic collector", "description"?: "...",
    "track"?: "collection", "tier"?: 2, "branch"?: "...", "icon"?,
    "requires"?: ["collection-extended-grabber"],      // research prerequisites
    "conditions"?: condition,                          // discovery / objective / anything else
    "cost"?: { "credits": 250, "aluminum": 20 },       // currency and resources together
    "repeatable"?: true, "maxLevel"?: 10, "costScale"?: 1.4,
    "exclusiveGroup"?: "great-lens",                   // buying one excludes the others
    "locked"?: true,                                    // needs unlock-technology first
    "hidden"?: true,                                    // not listed until available
    "effects": [ effects ]
  } ],
  "equipment": [ {
    "id": "magnetic-collector", "name": "...", "slot": "tool", "tier": 2,
    "stats": { "extractionAmount": 8, "extractionInterval": 0.4, "reach": 7 },
    "effects"?: [ stat effects ],
    "visual"?: { "viewmodel": "vm-grabber", "params": {...}, "cockpit"?: "cockpit-pmv",
                 "ride"?: "carry-wheelbarrow",     // drawn at the player's feet (ui.hud.rideSlot)
                 "sound"?, "loop"?, "particles"?, "particleScale"?, "particleCount"? }
  } ]
}
```

A track with `ladder: true` is shown as the original one-after-another upgrade ladder; anything
else appears in the research tree grouped by track. Statuses: `owned`, `available`, `locked`
(prerequisites or conditions missing; the interface says which), `hidden`, `excluded`.

## recipes.json

```jsonc
{
  "facilities": [ {
    "id": "salvage-station", "name": "...", "kind": "processor" | "market",
    "position": [x, y, z], "dock"?: [x, y, z], "radius"?: 45, "label"?,
    "locked"?: false,                    // unlock-facility makes it appear
    // processors
    "accepts"?: [...], "autoDeposit"?: true, "auto"?: false, "queue"?: 10,
    "parallel"?: 2, "parallelStat"?: "bays", "speedStat"?: "processingSpeed",
    "drawFromStorage"?: true, "autoFromStorage"?: false, "sellFromHold"?: true,
    "opensPanel"?: "shop",
    "site"?: "camp", "offset"?: [x, y, z],   // place at a generator site instead of "position"
    // markets
    "sells"?: "all" | [...], "autoSell"?: "all" | [...], "autoSellPeriodic"?: false,
    "autoSellKeep"?: true,               // periodic sales keep what research needs
    "autoSellKeepInputs"?: true,         // and keep what an automatic processor is waiting to use
    "priceMultiplier"?: 1, "buys"?: "all" | [...], "buyMarkup"?: 3
  } ],
  "recipes": [ {
    "id": "recycle-electronics", "name": "...", "facility": "salvage-station",
    "inputs": { "electronic-scrap": 10 },
    "outputs": { "copper": 3, "aluminum": 2, "rare-metals": 1.2, "waste": 2.5 },   // byproducts included
    "losses"?: { "gold": 0.2 },          // declared per batch: content that leaves the game
    "duration"?: 3,                      // 0 = instant
    "energy"?: 2, "cost"?: 0,            // energy per batch; currency per batch
    "priority"?: 10, "locked"?: true, "requires"?: condition
  } ]
}
```

A market that `buys` charges `value × priceMultiplier × buyMarkup`, and never less than what any
market would pay for the resource. A locked market neither buys nor sells.

An inventory rule with `resources` or `category` limits only those: it does not make the whole
inventory count as full.

Energy comes from the stats `energyCapacity` and `energyGeneration`; short of power, work slows
rather than failing. Jobs of the same recipe merge; up to `parallel` (+ the `parallelStat`) jobs
run at once and jobs take turns. Inputs come from the facility's hold first, then from storage.
Research and discovery costs are paid from storage plus processor holds.

## discoveries.json

```jsonc
{
  "discoveries": [ {
    "id": "unknown-transponder", "name": "Unknown transponder",
    "unknownName"?: "A dead box in the wreck",  // shown until identified
    "identifyAt"?: "investigated",               // default: exposed for structures, else investigated
    "type": "structure" | "artifact" | "anomaly" | "transmission" | "record" | "location" | ...,
    "unique"?: true, "map"?: true, "asset"?, "glyph"?, "description"?,
    "initialState"?: "hidden", "finalState"?: "understood",
    "placement": {
      // heightfield: "fixed" with position, "random" with minDistance/minDepth, or "site"
      //   (a generator site, + "offset"); "radius", "exposureRadius",
      //   "mound": { height, radius, material? } buries it, "colliders"
      // free-space: "inside-entity" (target, revealAt), "entity" (target),
      //   "region" (position, radius: covering designated objects), "fixed" (position)
    },
    "stages": {                                  // any subset of these five keys
      "detect":      { "type": "scan" },
      "expose":      { "type": "material-removed", "fraction": 0.65 },
      "access":      { "type": "when", "when": condition },
      "investigate": { "type": "interact", "verb": "Read the record", "when"?: condition,
                       "cost"?: { "power-cell": 20 }, "range"?: 20 },
      "understand":  { "type": "when", "when": { "tech": "unknown-technology-analysis" } }
    },
    "hints"?: { "exposed": "..." },              // toast text per state
    "rewards": { "investigated": [ effects ], "understood": [ effects ] }
  } ],
  "collectibles": {
    "spawn": { "interval", "near", "nearChance", "exclusionRadius", "minPlayerDistance", "despawnAfter", ... },
    "hit": { "base", "radiusFactor" },
    "lucky": { "chance", "types": [...] },
    "types": [ { "id", "name", "weight", "value": { "stat", "factor", "base"?, "min"?, "max"? },
                 "need"?: 1, "asset", "height"?, "rarity"?, "description"? } ]
  }
}
```

Stage types: `visible`, `proximity` (`range`: metres, or a stat name such as `gprRange`; a range of
0 detects nothing, so an instrument can be required), `scan` (within `scanRange`), `material-removed`
(`fraction` of covering material gone), `dig` (`hits` on the spot; passes on its own if the
material there is already gone), `when`, `interact`, `collect`, `reveal` (only an effect can
advance it). Stages you leave out are passed automatically. States never go backwards; rewards
for a state are granted once and remembered in the save.

## narrative.json

```jsonc
{
  "entries": [ { "id": "coordinates", "title": "...", "category": "record" | "clue" | "landmark" | "research" | ...,
                 "text": "...", "glyph"?, "image"?, "when"?: condition, "rewards"?: [ effects ] } ],
  "connections": [ { "a": entryId, "b": entryId, "text": "...", "when"?: condition } ],
  "mysteries": [ { "id", "title", "question", "clues": [entryIds], "resolvedWhen": condition,
                   "resolution"?: entryId, "rewards"?: [ effects ] } ],
  "sets": [ { "id", "name", "description"?, "items": [ { "discovery": id } | { "collectible": id } ],
              "rewards"?: [ effects ] } ]
}
```

Entries with `when` unlock on their own; others are added by effects. A mystery appears in the
journal only once one of its clues is known, and is never named before that.

## objectives.json

An array.

```jsonc
{ "id": "clean-orbit", "title": "...", "description"?: "...",
  "kind"?: "victory" | "goal" | "optional",
  "when": condition, "visibleWhen"?: condition, "rewards"?: [ effects ],
  "hud"?: { "counter" | "world": "removedFraction", "target", "log"?: true, "percent"?: true, "label" } }
```

Completing every `victory` objective shows the ending; play continues afterwards.

## automation.json

```jsonc
{ "agents": [ {
    "id": "collector-drone", "name": "...", "description"?,
    "home": "salvage-station", "deliverTo"?: "salvage-station",
    "movement": "ground" | "space", "speed": 18, "cruise"?: 1,
    "capacity"?: 40 | "capacityMass"?: 60,
    "extraction": { "amount": 2, "interval": 0.5, "radius"?: 2 },
    "energy"?: { "capacity", "drain", "recharge" },
    "capabilities"?: { "cuttingPower": 1 }, "resources"?: [...], "range"?: 2500,
    "maxCount"?, "asset": "agent-collector", "emissive"?: [r, g, b],
    "overburden"?: ["topsoil", "rock"],     // may dig through these, then piles them beside the hole
    "targeting"?: "nearest" | "richest" | "area",
    "behavior"?: "survey"                   // a registered behaviour replaces the dig-and-haul loop
} ] }
```

Agent stats `agentSpeed`, `agentCapacity`, `agentYield` and `agentRate` multiply every agent.

**Targeting.** `nearest` (the default) digs the closest workable ground. `richest` asks
`engine.hooks.targetWeight(x, z, agentType)`, which a game system can provide (Gold Fever's
survey answers from what the player has sampled, never from the world), and weighs ground by
both preference and how much of a full load it holds. `area` works only inside
`automation.workArea` (`{ center, radius }`). The player can change the mode per machine type
(`automation.setMode(type, mode)`); modes and the work area are saved. Machines avoid ground
another machine of theirs is working on.

**Overburden.** Without `overburden`, a machine whose `resources` are covered by something else
cannot reach them. With it, the machine digs through the listed resources as well, does not
count them as its load and deposits them a few metres away before carrying the rest home, so
nothing is created or lost.

**Behaviours.** `registries.behaviors.register(id, { step(agent, type, dt, automation) })` lets a
game write a machine that does something other than dig and haul (Gold Fever's hired prospectors
and survey drones walk to unsurveyed ground and sample it).

## Extension systems

`game.json` → `"systems": { "survey": { ... } }` creates one instance of each named class that
an extension registered with `api.registries.systems.register(id, Class)`, passing
`(engine, config)`. All methods are optional:

| Method | Called |
|---|---|
| `newGame()` | when a new game starts (not on restore) |
| `update(dt)` | every fixed step, after the world and before processing |
| `serialize()` / `restore(state \| null)` | with the save; `null` for a save made before the system existed |
| `simulator` | an object of hooks for the economy simulator (see BALANCE.md) |

Systems reach everything through the engine (events, world, stats, counters, flags,
`engine.hooks`). They must not touch the DOM; their interface belongs in a UI plugin
(AUTHORING.md §7). The validator reports a system named in `game.json` that no extension
registers.

## What the validator checks beyond fields

Unknown condition keys and references followed at run time (controller, generator, HUD facility,
goal and resources, ambient loop, technology track, `looksLike`, `outputTo`) are errors, as is a
node that needs two members of one `exclusiveGroup`. A key nothing reads is a warning; prefix it
with `_` to keep it as a note. A heightfield has at most 256 vertices a side and 16 materials.

## Saves

Described in [ARCHITECTURE.md](ARCHITECTURE.md#saves).


### Landmark labels and audio loops

`ui.hud.labels` accepts `{ "facility": "yard", "text": "Yard", "height": 7 }` for a
facility or `{ "position": [x, y, z], "text": "Park Pavilion", "height": 7 }` for a static
landmark. Height is added to the anchor's Y coordinate; it defaults to 4. A facility label is
shown only when that facility is unlocked. Place the model beside its interaction point so
players can approach without walking into its collider.

Audio loops use either `{ "osc": "sawtooth", "f": 78, "lowpass": 350, "gain": 0.08 }`
or `{ "noise": "lowpass", "f": 250, "q": 1, "gain": 0.05 }`. Frequency is `f` in Hz;
`type` and `freq` are not loop fields. Sounds are arrays of tone or burst layers, as described
in `engine/audio/AudioEngine.js`.
