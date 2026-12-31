# Engine changes made for Gold Fever and Snowbound

A historical record. Since it was written, world types, controllers, water, contracts and the ocean
became opt-in modules (see [ARCHITECTURE.md](ARCHITECTURE.md#modules)), and the save format became
2 without a migration.

Gold Fever needed a world with layered geology, a game rule that is neither a resource nor a
recipe (the survey), machines that choose ground by what the player knows, and an interface with
its own panels and keys. Everything below is generic: it is switched on by data or by an
extension registering something, it contains no Gold Fever names, and a game that does not use
it behaves as before. The other games were checked against it (`npm test`: terrain fixtures,
saves, progress, simulator runs for every strategy, validator; browser screenshots).

| Change | Where | Turned on by | Effect on the other games |
|---|---|---|---|
| **Geological layers** for the heightfield: per-vertex stacks of materials, top-down extraction by resource, tool requirements per material, deposits, sampling, per-material totals, compact saves | `modules/heightfield/Strata.js`, `modules/heightfield/HeightfieldWorld.js` | `world.materials` | none: One Trillion Grains has no `materials`; its terrain is still bit-identical to the original (fixture test) |
| Generator hooks `prepare`, `sites`, `ground`, `decor`; `bed` and friends get the world as a fifth argument | `HeightfieldWorld.js` | a generator providing them | none (extra argument ignored) |
| Placement and anchoring at named generator **sites** (`placement.strategy: "site"`, `offset`; buildings, facilities and emitters with `site`; buildings `onGround`/`onSurface`); mounds with a `material` | `HeightfieldWorld.js`, `HeightfieldView.js`, `SceneCommon.js` | those fields | none |
| **Extension systems**: `registries.systems`, `game.json` `systems`, lifecycle (`newGame`, `update`, `serialize`, `restore`), `engine.hooks.targetWeight` | `core/Registry.js`, `core/Engine.js` | `systems` in `game.json` | none; the update order gained a step that is empty for them |
| **UI plugins**: `registries.ui` with `install(game)`; `addTab`, `addAction` (key + touch button), `addHudLine`, `addMapLayer`, `addLoopGain`, `addFrame` | `Game.js`, `ui/Panels.js`, `ui/Hud.js`, `ui/Minimap.js` | an extension registering one | none |
| Machines: `targeting` (`nearest`, `richest`, `area`) with a saved per-type mode and work area; `overburden`; custom `behavior`s; avoiding ground another machine is working | `simulation/Automation.js` | those fields | none: default `nearest` is the old behaviour; the extra save fields are optional |
| Resource `contains` (element content), `looksLike`, `keep`; recipe `losses`; validator checks content balance per recipe and that `keep` resources can never be sold or consumed | `tools/GameValidator.js`, `ui/Hud.js` | those fields | none (no content declared, no checks fire) |
| Market `autoSellKeepInputs`: automatic sales keep what automatic processors are about to use | `simulation/Recipes.js` | the field | none |
| Proximity stages with a stat range: a range of 0 detects nothing (so an instrument can be required) | `simulation/Discovery.js` | `range: "<stat>"` | none: the other games use numeric ranges |
| `Random` keeps its state on the object (`random.state`); saves store the engine, automation and collectible streams (`rng`) and extension systems (`systems`) | `core/Random.js`, `core/Engine.js` | always | sequences unchanged (fixture test). Saves gain two optional sections; old saves load (streams restart from the seed, as before), and a restored game now continues exactly as the original would have |
| Renderer: per-material terrain palette, a flowing-water shader mode (5) with depth, flow, highlights and foam; a fix that kept mode 5 out of the glass branch | `rendering/Renderer.js` | `presentation.terrain.materials`, parts with `mode: 5` | none: modes 0 to 4 are unchanged |
| Particle emitters `mist` and `splash`; emitters at a `site` | `rendering/SceneCommon.js` | those kinds | none |
| Decor batching: when a world has more than 60 decor entities they are merged into one mesh per 48 m chunk, and only chunks touched by digging are rebuilt; `presentation.decorDistance` | `modules/heightfield/HeightfieldView.js` | automatic | One Trillion Grains' 116 rocks and bones now draw as 74 batched meshes instead of 116 draws; they look the same. Gold Fever's 1,446 trees, rocks and shrubs draw as 193 |
| Viewmodel kinds `swing` (pickaxe) and `shake` (powered tools); rides with `load` parts that fill with the cargo; `ui.hud.rideSlot` | `rendering/Viewmodel.js`, `Game.js`, `modules/ground/GroundController.js` | those kinds and fields | none: the ride slot defaults to `feet` |
| Unit-aware quantities (`fmtUnit`: g → kg → t) and a HUD readout of the material under the crosshair for layered worlds | `core/Quantity.js`, `ui/Hud.js` | layered worlds, units in resources | none |
| Economy simulator: system hooks (`beforeTrip`, `onFull`, `rateFactor`, `report`), preference weights for targets, story-aware play (research that a found discovery waits for and instruments that detect a hidden one, once they cost under half an hour of income; digging out found sites every fourth trip), visiting only facilities that accept the cargo | `tools/EconomySimulator.js` | always (hooks only when a game has systems) | the bot plays One Trillion Grains and Orbital Janitor differently (it now follows their stories too): the trillionth grain comes 5 to 25 minutes later in its runs, Orbital Janitor moves by minutes. Their reports were re-run (BALANCE.md); the games themselves are unchanged |

## Changes made for Snowbound

Snowbound adds material to the world all the time (snowfall), changes what it is in place
(packing, icing), throws what the player clears to one side instead of carrying it, and pays by
mass balance. These are the generic pieces it needed; none of them names a Snowbound thing.

| Change | Where | Turned on by | Effect on the other games |
|---|---|---|---|
| `world.accrete(resource, amountAt(idx, x, z), placed?)`: add material on every vertex in one pass, one touched region, a callback per vertex placed | `modules/heightfield/HeightfieldWorld.js` | a call from a system | none |
| `world.depositAt(idx, resources)`: put material on one vertex (a thrown shovelful, a bank) | `modules/heightfield/HeightfieldWorld.js` | a call | none |
| `strata.convert(idx, from, to, amount, above?)`: change material in place, mass-neutral; the converted part goes under what is left (packing) or on top (a glaze) | `modules/heightfield/Strata.js` | a call | none |
| `strata.compact(idx)`: squeeze rounding slivers out of a stack; with `world.compactLayers: true`, `cover` compacts a full stack before refusing new material | `modules/heightfield/Strata.js` | that field (Snowbound sets it) | none: off by default. On for every game it shifted Gold Fever's runs by up to twelve minutes either way (stacks that used to refuse a deposit accept it), so it stays opt-in |
| Dense layered saves: when most slots have changed, the stack is saved whole (`dense: true`) instead of as changed slots | `modules/heightfield/Strata.js`, `modules/heightfield/HeightfieldWorld.js` | automatic | none: Gold Fever saves stay sparse; old saves load |
| Decor with `onBed: true` stands on the ground under the material, and chunks of it are never rebuilt when the material changes | `modules/heightfield/HeightfieldView.js` | that field | none |
| Terrain surface texture is tunable: `presentation.terrain.ripple`, `cracks`, `coverDepth` | `rendering/Renderer.js` | those fields | none: the defaults are the old constants |
| Particle kind 6, snowflakes (steady fall, wind drift, flutter, fade in and out) | `rendering/Particles.js` | emitting kind 6 | none |
| Economy simulator: system hooks `trip` (play a whole outing the game's way) and `income` (passive or capacity-limited income the estimate cannot see); `whatIf` tells hooks which purchase it is considering | `tools/EconomySimulator.js` | systems providing them | none |
| Economy simulator: optional two-step lookahead, `game.json` `"simulator": { "gateways": true }`: a purchase is also valued by the best purchase it opens (a tool that only lets you sign a better contract) | `tools/EconomySimulator.js` | that field | none: off by default. It was tried on for every game and left off, because One Trillion Grains' estimate overrates its camel caravan and the bot then chased it through its prerequisites |
| Economy simulator, `automation-first`: optional `"simulator": { "automationFloor": 0.2 }`, a machine jumps the queue only if it returns at least that fraction of the best purchase's return | `tools/EconomySimulator.js` | that field | none: off by default (tried on for every game: it made Orbital Janitor and One Trillion Grains finish sooner but Gold Fever half an hour later, so it stays a per-game choice) |

## Changes made for Fathomless

All opt-in; see [OCEAN.md](OCEAN.md) for the new modules.

| Change | Where | Turned on by | Effect on other games |
|---|---|---|---|
| Context and shader programs are created in overridable methods | `rendering/Renderer.js` | subclasses | none |
| `renderers` registry; the ocean renderer is imported on demand | `core/Registry.js`, `Game.js` | `presentation.renderer` | none |
| `ocean` world adapter; `sea` and `expedition` systems | `core/GameLoader.js` | `world.adapter`, `systems` | none |
| Controllers may supply `prompt`, `interact`, `homeTarget`; touch labels may hide the main button | `Game.js`, `ui/Hud.js` | a controller providing them | none |
| `ui.hud.hideCargo`, `ui.hud.hideTool` | `ui/Hud.js` | those fields | none |
| `salvage` and `air` systems | `core/GameLoader.js` | `systems` | none |
| `water` system and its surface mesh | `modules/water/Water.js`, `modules/water/WaterSurface.js` | `systems.water` | none |
| `onSurface`, `followGround` buildings; `when` on colliders | `HeightfieldView.js`, `SceneCommon.js`, `HeightfieldWorld.js` | those fields | none |
| A controller with `handlesPrimary` keeps the main button from extracting | `Game.js` | that property | none |

## Things that did not change

- The world adapter contract, the extraction request and response, inventories, the wallet,
  technology, discoveries, narrative and objectives keep their interfaces and save sections.
- The save format version is still 1. No migration was needed: every new section is optional.
- No dependencies, frameworks, bundlers or build steps were added. Simulation code still has no
  DOM, WebGL or audio calls; it runs in Node for the tests and the simulator.

## Implications for future games

- A mining, farming or archaeology game on a heightfield can describe its ground as layers of
  resources with requirements and content, and get conservation checks, sampling and compact
  saves for free.
- Rules that are knowledge rather than stuff (surveys, reputations, weather, fog of war) fit as
  extension systems that save themselves, steer machines through `engine.hooks` and teach the
  economy simulator through its hooks.
- Interfaces can grow new panels, keys, touch buttons, HUD lines, map layers and ambience
  without touching `Panels.js` or `Hud.js`.
- Worlds that change on their own (snow, sediment, growth, erosion) can add and transform
  material every tick with `accrete`, `depositAt` and `convert`, and a system can turn the
  resulting mass balance into money, as Snowbound's contracts do.
