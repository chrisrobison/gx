# Architecture

## The shape of it

```text
            game definitions (JSON)            extension module (JS)
                     │                                │ assets, generators, systems,
                     ▼                                ▼ behaviours, UI plugins, save converters
   GameLoader ──► bundle ──► GameValidator      Registries
                     │                                │
                     ▼                                ▼
   ┌──────────────────────────── Engine ────────────────────────────┐
   │ EventBus · Random · Stats · Wallet · Inventories · Processing  │
   │ TechTree + Equipment · Discoveries + Collectibles · Narrative  │
   │ Objectives · Automation · World adapter (heightfield | space)  │
   │ Extension systems (game.json "systems")                        │
   └────────────────────────────────────────────────────────────────┘
          ▲ public methods                       │ events
          │                                      ▼
   Game.js (browser shell)  ─── Renderer, views, viewmodel, particles
                            ─── Input + ground / flight controller
                            ─── AudioEngine
                            ─── <gx-hud>, <gx-minimap>, panels
                            ─── UI plugins (tabs, actions, HUD lines, map layers)
```

`Engine` (engine/core/Engine.js) is the whole simulation. It has no DOM, WebGL or audio code and
runs in Node exactly as it runs in the browser; the tests, the validator and the economy
simulator all construct it directly. `Game.js` is the browser shell: it owns the fixed-step loop,
turns input into engine calls (`playerExtract`, `visitFacility`, `interact`, `tech.buy`) and turns
engine events into sound, particles, toasts and panel refreshes. The UI reads public engine
state and calls public methods; it never edits internal state.

### Update order

`Engine.update(dt)` runs at a fixed 1/30 s step (rendering runs per animation frame):

1. world (orbits, influx, dirty regions)
2. extension systems, in the order `game.json` names them
3. processing (queues, energy, periodic market sales)
4. automation (agents)
5. gauges (oxygen and similar)
6. collectibles (spawning, emerging, anchored finds)
7. discoveries (stage checks, throttled to 4 Hz)
8. narrative (conditional entries, sets, mysteries, 2 Hz)
9. objectives

### Systems

| Module | Responsibility |
|---|---|
| `core/EventBus` | `on/once/off/emit`, plus `'*'` for every event |
| `core/Random` | seeded `mulberry32`, value noise and fbm (bit-identical to the original game), `Random.fork(name)` for independent deterministic streams; the generator state is readable and settable (`random.state`) so saves can continue a stream exactly |
| `core/Quantity` | number policy (below), compensated sums, formatting |
| `core/Conditions` | one condition language used by technology, recipes, discoveries, narrative, objectives, tutorials and presentation |
| `core/Effects` | one effect language for rewards and technology; persistent vs one-shot effects |
| `core/Registry` | named registries: worlds, generators, conditions, effects, assets, behaviors, controllers, views, systems (simulation systems a game adds), ui (interface plugins) |
| `simulation/Stats` | stat block with ordered modifiers |
| `simulation/Inventory` | resource catalog, inventories with quantity/mass/volume rules |
| `simulation/Economy` | wallet with a ledger by reason; atomic cost payment |
| `simulation/Recipes` | facilities (processors and markets), queues, energy, selling and buying |
| `simulation/Technology` | technology graph, ladders, equipment slots |
| `simulation/Discovery` | discovery state machines, sites, interactions, collectibles |
| `simulation/Narrative` | journal entries, connections, mysteries, collection sets, objectives |
| `simulation/Automation` | agents that use the same extraction, inventories and processing as the player |
| `world/*` | world adapters, the spatial hash, and `Strata` (optional geological layers for the heightfield) |
| `tools/GameValidator` | schema, reference and graph checks |
| `tools/EconomySimulator` | headless bot that plays a game and reports on its economy |

## Modules

A game's `game.json` names the parts of the engine it uses:

```json
"modules": ["heightfield", "ground", "water"]
```

| Module | Provides | Needs |
|---|---|---|
| `heightfield` | heightfield worlds, `noise-field` generator, terrain view | |
| `free-space` | free-space worlds and their view | |
| `ground`, `flight` | the matching controller | |
| `water` | the `water` system and its surface | `heightfield` |
| `ocean` | ocean world, sea and vehicle systems, ocean renderers, view and controller | |

`engine/modules/index.js` is the only thing the core knows about them. Each has a `module.js`
(headless, so Node can run it) and usually a `browser.js` (views, controllers, renderers). Nothing
in the core imports a module statically (`tests/modules.test.mjs` checks), so a game downloads only
what it lists. To add one, make the folder and add its entry to the table in `index.js`.

Events, inventories, money, processing, technology, discovery, narrative, objectives, automation
and collectibles stay in the core; automation and collectibles do nothing when a game defines none.

## Starting over and importing

The renderer, input and audio last as long as the page; the engine, views, models and extension
interface are replaced. `Game.setEngine()` calls `renderer.release()`, which frees every mesh and
buffer handed out since the last one, so a view needs no teardown of its own as long as it gets
them from `renderer.mesh()` and `renderer.buffer()`. A UI plugin's `install()` runs again for each
engine and must reset anything it keeps on `game`.

A world records changes by version (`changedSince(version)`) and never has its record emptied by a
reader, so the terrain, the minimap and scattered plants can each follow it.

## World adapters

Everything the economy needs from a world goes through one contract
(`world/WorldContract.js`); `assertWorldAdapter` checks an implementation.

```js
world.initialize(definition, seed)          // build the deterministic initial world
world.update(dt)
world.raycast(origin, dir, maxDist)         // -> { point, normal, distance, entityId?, resources? } | null
world.queryResources({ center, radius })    // -> { resourceId: amount }
world.extract(request)                      // -> ExtractionResponse (below)
world.deposit(position, { resourceId: amount })
world.findEntities({ center, radius }, filter)
world.getRemainingResources()               // -> { resourceId: amount }
world.getDiscoverableEntities({ center, radius })
world.serialize() / world.restore(state)    // changes relative to the initial world
world.dispose()
```

Optional hooks the rest of the engine uses when present: `placeDiscovery`, `sitePosition`,
`siteExposure` (0..1 of covering material gone), `findExtractionTarget` (for agents and the
simulator), `randomSpawnPoint` (collectibles), `metric(name)` (for objectives and the HUD),
`surfaceHeight`, `collide`.

**Extraction request** (`engine.extractInto` builds it for the player and for agents):

```js
{ point: [x, y, z], entityId: 'c-04' | null, amount: 2, radius: 0.5,
  limit: { quantity, mass, volume },     // room left in the receiving inventory
  capabilities: name => level,           // e.g. cuttingPower
  resources: ['steel-scrap'] | undefined,
  actor: 'player' | agentId }
```

**Extraction response:**

```js
{ removed: { resourceId: amount },       // exactly what left the world
  affected: [entityId | vertexIndex],    // what changed shape
  depleted: [entityId],                  // objects that are now gone
  revealed: [entityId],                  // hidden things that became visible
  reason: 'full' | 'empty' | 'blocked' | undefined,
  blocked: { requires: { cuttingPower: 1 } } }
```

The engine adds what was removed to the receiving inventory, counts it, tells discoveries
(material removed, dig hits) and collectibles, and emits `world:extracted` and
`world:revealed`. Nothing is created or destroyed on the way: the tests check that
`removed from the world = received + still in agents' cargo`.

### HeightfieldWorld (One Trillion Grains)

A 161 × 161 vertex grid, 3 m per cell. Sand depth lives in `Float64Array`s (`sand` and the
untouched `sand0`), bedrock in `Float32Array`. Extraction removes sand with the original weighted
kernel (several proportional passes, with float residue settled on the richest vertex so integer
scoops stay integers). Buried structures are mounds of extra sand; a discovery site's exposure is
how much of the sand that covered it is gone. 8 × 8 chunk sums let agents find sand without
scanning the grid. Only the rows that changed are re-uploaded to the GPU. Saves hold just the
vertices that differ from the initial world (indices as `Uint32`, amounts as `Float64`, base64).

The original terrain is reproduced exactly: same noise, same normalisation constant, same total
of 1.08 × 10¹² grains (`tests/world.test.mjs` compares against a fixture taken from the
original file). The new Great Furnace mound adds sand on top of that.

### Layered geology (Gold Fever)

With `materials` in its definition, a `HeightfieldWorld` keeps a `Strata` beside the depth array:
per vertex, `layers` slots of (material index in a `Uint8Array`, amount in a `Float64Array`), top
first. The `sand` array stays the sum of the stack, so deformation, normals, rendering, GPU
uploads and the height half of the save work unchanged. Per-material totals are kept up to date
and recounted on load.

- **Extraction** uses the same kernel as the plain world, but takes from the top slot of each
  vertex down, by resource. A slot whose resource `requires` more than the digger's
  capabilities stops the dig at that vertex (the response says what is missing); a request with
  `resources` digs only those (and, for machines, through their `overburden`). Amounts below a
  millionth of the request are treated as empty, so nothing is ever chased through floating-point
  dust.
- **Deposit** (dumping, machines piling overburden) puts material back on top, spread by the
  same kernel; vertices that would get less than 2 % of the share get none.
- **Queries**: `materialAt(point)` (top layer, thickness, requirement), `sample({ point, radius,
  depth })` (what is in the column to a depth: the only thing a survey may read), `accessible(idx,
  caps, filter, skip)`.
- **Targeting** for machines and the simulator scores 8 × 8 chunks with the best of a 4 × 4 grid of
  preference weights inside each, then vertices by `min(accessible, capacity) × weight`, so a
  machine prefers a full load of good ground to a scrape of excellent ground, and never picks
  ground its tools cannot reach.
- **Saves** hold only vertices whose stack differs from the generated one (indices as `Uint32`,
  amounts as `Float64`, materials as `Uint8`, base64).

A 201 × 201 grid with 8 layers is 323,208 slots: 2.6 MB of amounts and 0.3 MB of materials.
Terrain indices stay `Uint16` (201² = 40,401 vertices).

### FreeSpaceWorld (Orbital Janitor)

Entities float in three dimensions: `piece` (small junk), `cluster` (clouds of fragments),
`salvage` (objects with ordered layers, each layer a resource with optional requirements such as
`cuttingPower`), `structure` (large fixed things), `artifact` and `station`. Populations are
generated from seeded rules (distance band, height band, groups that drift together); named
objects are placed explicitly.

Motion is a playable approximation of orbit: each object circles the station at an angular rate
that falls with distance, so the field shears slowly and nearby things keep their neighbours.
A 3D spatial hash (rebuilt every two seconds) serves every proximity query; queries larger than
the occupied space fall back to walking the occupied cells. Salvage shrinks layer by layer and
its model drops the parts belonging to emptied layers; clusters lose fragments as they lose mass.
Hidden entities inside others appear once enough of their host is gone. An optional `influx`
keeps adding new junk after the original survey is cleared, so the economy never runs dry.
Saves store only changed masses plus entities created during play.

### Adding another adapter

Register a class under a name and reference it from `game.json`:

```js
export function register(api) { api.registries.worlds.register('voxel', VoxelWorld); }
```

Implement the contract; the economy, technology, discovery and automation systems do not change.
A view (`rendering/*View.js`) renders it, chosen by adapter name in `Game.js`.

## Numbers

Quantities are IEEE doubles. Integers are exact up to 2⁵³ (about 9 × 10¹⁵); above that the
engine keeps relative precision (about 1 part in 10¹⁵) rather than pretending to be exact:

- running totals use compensated (Neumaier) summation (`Accumulator`, `sumExact`), so adding
  small amounts to huge totals does not silently drop them;
- comparisons use a relative tolerance of 10⁻¹² (`approxEqual`);
- everything is clamped to ±10³⁰⁰ (`clampQ`), so nothing ever becomes `Infinity` or `NaN`;
- one trillion grains is 10¹², far inside the exact range; late-game money in One Trillion Grains
  passes 10¹³ and stays exact.

No resource is ever represented by one object per unit: inventories, the heightfield and
entity masses all store amounts. Tests cover totals past 2⁵³ and at the clamp.

### A world that changes on its own (Snowbound)

Snowbound uses the same layered world, but material arrives as well as leaves. `accrete` adds
an amount on every vertex in one pass and touches one region of the GPU mesh; `depositAt` adds
to one vertex; `convert` changes material in place (packing from below, a glaze on top) without
changing the mass, so `sand` needs no update. Repeated digging and converting can leave slots
holding a few billionths of a kilogram; with `compactLayers`, a full stack first squeezes those out
(`compact`). Decor flagged `onBed` stands on the ground under the snow, so the chunks of trees
are never rebuilt by snowfall. Snowfall changes the top slot of nearly every vertex, so a
layered save can be written densely (every slot) instead of as a list of changed slots; the
engine chooses whichever is smaller. A Snowbound save is 4 KB at the start and about 285 KB after
half an hour of weather; a snowfall tick over 16,641 vertices takes about 2.6 ms, once a
second.

## Saves

```json
{ "format": "gx-save", "formatVersion": 1, "gameId": "orbital-janitor", "contentVersion": "1.0.0",
  "seed": 2077, "savedAt": "2026-12-15T18:00:00.000Z",
  "state": { "time", "seed", "counters", "flags", "gauges", "player", "wallet", "inventories",
             "tech", "processing", "discoveries", "narrative", "objectives", "collectibles",
             "automation", "world" } }
```

Two optional sections were added without changing the format version: `systems` (each extension
system's own `serialize()`) and `rng` (the state of the engine, automation and collectible random
streams, so a restored game continues exactly as the original would). Saves without them still
load: systems restore from `null`, and the random streams start from the seed as before.

Each game saves under its own `localStorage` key (`gx:<gameId>:<slot>`). The Settings panel
exports a save as text and imports one back. `SaveManager.parse` checks the format, game, version
(with a migration table for future versions), seed and the shape of every section before
anything is applied, and reports what is wrong. Derived state (stats, unlocked recipes and
facilities, flags, equipment) is not saved; it is rebuilt by replaying the technology and
discovery history, so a save cannot disagree with the rules.

### Startup recovery

`SaveManager.loadEngine` parses and restores into a new engine before the browser shell uses
it. If either phase fails, the title screen starts with a fresh engine and a recovery message;
the original autosave remains untouched and can be downloaded verbatim. Choosing Start fresh
first copies it to `gx:<gameId>:recovery`. If that copy fails (for example, storage is full),
automatic writes are blocked so the original remains available on reload. Imports also build
a replacement engine before changing the current game.

### Saves from the original One Trillion Grains

The original game saved under `one-trillion-grains-v1`. On the title screen the new version finds
it and converts it: money, lifetime earnings, carried sand, panes, kiln hopper, every upgrade
tier, statistics, treasure counts, treasures waiting in the sand, the player's position, and the
exact terrain (the removed sand is computed against the original world and applied to the new
one). Limitations: ruins the old game had uncovered become "exposed" (their one-time cash bonus
is not paid twice, and their new journal entries are earned by visiting them); the new Great
Furnace mound starts untouched; the original save is left in place.

## Performance

- Fixed simulation step, independent rendering.
- Meshes are built once per asset and cached; salvage reuses its parts and skips emptied layers;
  clusters draw a fragment mesh instance per visible fragment near the camera and points beyond
  1.5 km; everything beyond 6 km is culled.
- Terrain uploads only changed rows.
- Particles come from one pooled typed-array buffer.
- Agents far from the player (over 160 m) simulate at 2 Hz in larger steps.
- Spatial hash for all entity queries; chunk sums for terrain targeting.
- Large decor sets (more than 60 objects) are merged into one mesh per 48 m chunk; only chunks
  over dug ground are rebuilt.

### Measured: Gold Fever

Measured in headless Chrome with SwiftShader (software WebGL, no GPU) at 1280 × 760, so the
numbers are the CPU cost of simulating, building and submitting a frame, not GPU time
(`tests/browser/run.py` with a timing script; `GX_TEST` mode, 30 frames per figure):

| Scene | CPU per frame | Draw calls | Triangles |
|---|---|---|---|
| Camp at the start | 1.3 ms | 167 | 238,000 |
| Overlooking the valley and the falls | 0.9 ms | 200 | 276,000 |
| Fully grown camp, 30 machines working | 3.3 ms | 218 | 252,000 |

- A simulation step (1/30 s) takes 0.15 ms with two machines and 0.58 ms with thirty.
- One extraction from the layered terrain takes about 0.02 ms; the first frame after 400 large
  digs, which re-uploads the changed terrain rows and decor chunks, took 3.7 ms.
- A save is 16 KB at the start and 59 KB after a session with thirty machines and dug-out pits.
- 1,446 trees, rocks and shrubs are drawn as 193 batched meshes; the terrain is 201 × 201
  vertices with 16-bit indices.

That leaves most of a 16.7 ms frame free on the CPU. The triangle count is modest for desktop
GPUs; it has not been measured on phones.

## Debugging and development mode

`window.ENGINE` (always present):

| Member | Use |
|---|---|
| `engine` | the live `Engine` (public systems: `wallet`, `inventories`, `tech`, `processing`, `discoveries`, `narrative`, `objectives`, `automation`, `world`, `stats`, `events`) |
| `step(dt)`, `render()` | drive the game by hand (set `window.GX_TEST = true` before load to stop the loop) |
| `play()`, `setState(s)` | leave the title screen; switch state (`title`, `play`, `panel`, `pause`) |
| `target()` | what the crosshair is on |
| `dev()` | `grant(n)`, `give(resource, q)`, `buy(id)`, `unlockAll()`, `reveal(id, state)`, `revealAll()`, `advance(seconds)`, `teleport(x, y, z)`, `inspect()` |
| `enableDevTools()` | turns on the in-game developer panel (backquote key) |
| `save()`, `load(text)` | save now; import a save |

`window.OTG` keeps the original hooks for One Trillion Grains: `G()`, `P()`, `update(dt)`,
`render()`, `setState()`, `startPlay()`, `deposit()`, `sell()`, `buy(category)`, `attemptDig()`,
`target`, `digHeld`, `save()`.
