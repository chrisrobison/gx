# Engine changes made for Gold Fever

Gold Fever needed a world with layered geology, a game rule that is neither a resource nor a
recipe (the survey), machines that choose ground by what the player knows, and an interface with
its own panels and keys. Everything below is generic: it is switched on by data or by an
extension registering something, it contains no Gold Fever names, and a game that does not use
it behaves as before. The other games were checked against it (`npm test`: terrain fixtures,
saves, progress, simulator runs for every strategy, validator; browser screenshots).

| Change | Where | Turned on by | Effect on the other games |
|---|---|---|---|
| **Geological layers** for the heightfield: per-vertex stacks of materials, top-down extraction by resource, tool requirements per material, deposits, sampling, per-material totals, compact saves | `world/Strata.js`, `world/HeightfieldWorld.js` | `world.materials` | none: One Trillion Grains has no `materials`; its terrain is still bit-identical to the original (fixture test) |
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
| Decor batching: when a world has more than 60 decor entities they are merged into one mesh per 48 m chunk, and only chunks touched by digging are rebuilt; `presentation.decorDistance` | `rendering/HeightfieldView.js` | automatic | One Trillion Grains' 116 rocks and bones now draw as 74 batched meshes instead of 116 draws; they look the same. Gold Fever's 1,446 trees, rocks and shrubs draw as 193 |
| Viewmodel kinds `swing` (pickaxe) and `shake` (powered tools); rides with `load` parts that fill with the cargo; `ui.hud.rideSlot` | `rendering/Viewmodel.js`, `Game.js`, `input/GroundController.js` | those kinds and fields | none: the ride slot defaults to `feet` |
| Unit-aware quantities (`fmtUnit`: g → kg → t) and a HUD readout of the material under the crosshair for layered worlds | `core/Quantity.js`, `ui/Hud.js` | layered worlds, units in resources | none |
| Economy simulator: system hooks (`beforeTrip`, `onFull`, `rateFactor`, `report`), preference weights for targets, story-aware play (research that a found discovery waits for and instruments that detect a hidden one, once they cost under half an hour of income; digging out found sites every fourth trip), visiting only facilities that accept the cargo | `tools/EconomySimulator.js` | always (hooks only when a game has systems) | the bot plays One Trillion Grains and Orbital Janitor differently (it now follows their stories too): the trillionth grain comes 5 to 25 minutes later in its runs, Orbital Janitor moves by minutes. Their reports were re-run (BALANCE.md); the games themselves are unchanged |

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
