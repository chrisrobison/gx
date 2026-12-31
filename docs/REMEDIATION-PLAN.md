# Remediation plan

Addresses the project review of the engine and six games. The central structural change is a
composable engine: each game's definition names the modules it needs, and nothing else loads.

## Baseline

- `npm test`: 122 of 122 pass.
- `npm run validate -- games/*/`: 0 errors and 0 warnings on all 7 bundles. (Plain
  `npm run validate` checks only two.)
- Confirmed by reading the code: the recall crash, upwind drift, grounding bypass, per-tick
  energy drain, shallow survey overwrite, audio burst cutoff, negative `Wallet.spend`,
  `buyPrice` ignoring `sellPrice`, dead `"map": true` flag, Fleet sediment deletion, and the
  `?v=` suffixes.
- Other review findings have not been checked. Each gets a failing test before its fix; if it
  will not reproduce, it is dropped and noted.

## Composable engine

### Game definition

```json
"modules": ["heightfield", "ground", "water"]
```

| Game | Modules |
|---|---|
| trillion-grains, example-snowfield | `heightfield`, `ground` |
| gold-fever | `heightfield`, `ground`, `water` |
| snowbound, grass-roots | `heightfield`, `ground`, `contracts` |
| orbital-janitor | `free-space`, `flight` |
| fathomless | `ocean` |

The list is explicit, not inferred. The validator reports an adapter, controller or system that
no listed module provides, and names the module to add.

### Module shape

```
engine/modules/index.js          id -> () => import('./<id>/module.js')
engine/modules/<id>/module.js    { id, requires, register(registries) }   headless, runs in Node
engine/modules/<id>/browser.js   install(registries)                      views, controllers, renderers
```

The headless/browser split keeps the simulator, validator and tests free of DOM and WebGL.
`GameLoader` imports the listed modules, then the game's own extensions, then validates.

### What stays in the core

Events, stats, inventories, wallet, processing, technology, discovery, narrative, objectives,
automation and collectibles. The last two are inert when a game defines none, and making them
optional would touch saves, conditions and the simulator for little gain.

### What moves

| Module | Contents |
|---|---|
| `heightfield` | `HeightfieldWorld`, `Strata`, `generators`, `HeightfieldView` |
| `free-space` | `FreeSpaceWorld`, `FreeSpaceView` |
| `ground`, `flight` | their controllers |
| `water` | `Water`, `WaterSurface` |
| `ocean` | `OceanWorld`, `Bathymetry`, `CurrentField`, `SurveyGrid`, `WaveSpectrum`, the nine ocean systems, `Chart.js`, ocean rendering, `OceanController` |
| `contracts` | the territory-contract code now duplicated in `winter.js` and `lawns.js` (extracted in phase 5) |

Two couplings must be cut first: `Game.js` imports `unb64` from `HeightfieldWorld` (move
`b64`/`unb64` to `core/`), and it holds its own `VIEWS`/`CONTROLLERS` tables (move them into the
registries, which also fixes the recall crash). The `window.OTG` shim moves to `desert.js`.

Old saves do not need to keep working, so no phase writes save migrations. An incompatible save must
still fail cleanly into the recovery screen.

## Phases

One branch per phase. `npm test`, validation of all 7 games and `npm run test:browser` pass
before the next starts.

### 1. Crashes and player-visible bugs

- Recall crash (`Game.js:149`).
- Ocean renderer: check float MSAA support, build render targets in the constructor so the
  fallback can catch failure, fix transparent-pass alpha.
- Grounding. Waves and swell travel away from their bearing (wind "from", as in weather reports);
  boat drift already does.
- Energy drain scales with `dt` in the survey and plow behaviours and in `moveTo`. This changes
  balance, so re-run the simulator and retune drain values.
- Shallow survey reads no longer overwrite deeper ones.
- Audio burst cutoff, settings panel on the ocean controller, hotkeys firing while typing,
  discovery `"map": true`.
- Validator tool defaults to every game in `games/index.json`.

### 2. Composable engine

As above. Behaviour does not change, so this is mostly file moves and wiring, and is reviewed as
such. Also: fetch definition files with `Promise.all`.

Done when: a test walks the static import graph from `Game.js`, `Engine.js` and `GameLoader.js`
and reaches nothing under `engine/modules/<id>/`; each game loads only its listed modules.

### 3. Lifecycle

- `renderer.release()` frees every mesh and buffer of the old engine, called by `setEngine()`.
  This replaces a `dispose()` on each view and model class: controllers and extensions turned out
  to hold no listeners, and input and audio live as long as the page.
- Delete shaders after linking; reset per-engine HUD state and `game.gf.pendingSample`.
- Views stop clearing world dirty queues; worlds keep a version each consumer compares.

Done when: resetting and importing repeatedly leaves listener, buffer and texture counts flat.

### 4. Conservation and saves

- Extraction rounding in `HeightfieldWorld` and `Strata`, compaction drift, scoped inventory
  limits, `Wallet.spend`, processing energy, buy/sell arbitrage, locked facilities, fleet
  sediment.
- Save validation, ordered effect replay on restore, idempotent world restore.
- Remove the One Trillion Grains legacy save converter instead of fixing it.

Done when: property tests show mass is conserved, and save → load → save is identical.

Done. Save format is now 2 with no migration, and the save lists applied effect sources in order.
`tests/conservation.test.mjs` holds the checks. A limit on only some resources no longer marks a
whole inventory full. Buying now costs at least what any market pays.

### 5. Consolidation

- **`contracts` module** from Snowbound and Grass Roots.
- Fleet units count in `automation.count()`, the win screen and `{ agents }` conditions.
- **Fleet onto Automation (undecided).** Revisit after phase 2. `Automation` has no underwater
  movement, deployment stations, survey strips or purchase-count syncing, so "less code" is not
  guaranteed.
- Uniform state on both ocean renderers, shared shader constants, one `esc()`.

Done, apart from the undecided merge. The shared contract code is `ContractBook` in the
`contracts` module; Grass Roots gained snow's debt rule. Fleet units count as machines through
`agentCount()`, which any system can provide. Both ocean renderers expose `celestial`, `camDepth`
and `detail`. `tests/consolidation.test.mjs` holds the checks.

### 6. Remaining review items

Controller toggles, touch input, pointer lock, HUD layout thrashing, core utility edge cases,
simulator fixes, validator strictness (unknown keys, missing references), world contract
return shapes.

Done; `tests/remaining.test.mjs` holds the checks. Not as the review described:

- The Fathomless touch buttons do not overlap the joystick. They grazed the LOG button by 4 px.
- Forked random streams now differ, so seeded placement and loot changed. Simulator completion
  times move by up to about 25% on a given seed; snowbound over six seeds averages the same before
  and after (10652 s, 10557 s). Nothing was retuned, and the `docs/sim-*.json` reports are older.

Left alone, as design rather than defects: the single `hooks.targetWeight` slot, properties hung on
`world` and `game`, the `detector` stat meaning different things in different games, registries not
frozen after boot, and `Renderer` calling overridable methods from its constructor. Merging Fleet
into Automation is still undecided.

## Cautions about some proposed fixes

- **`?v=` suffixes:** removed in phase 2. The site is on GitHub Pages, which cannot set headers and
  caches for 10 minutes, so for that long after a deploy a returning browser may mix old and new
  files; a hard reload clears it. Moving to a host with `Cache-Control: no-cache` would close this.
- **`Random.fork`:** fixing it regenerates worlds, Orbital Janitor's in particular. Acceptable
  now that old saves can break, but re-run the simulator reports afterwards (phase 6).
- **Terrain fixtures:** the extraction rounding fix may break the bit-identical One Trillion
  Grains fixture. If it does, the fixture change is deliberate and reviewed.

## Decisions

| Question | Answer |
|---|---|
| Cache headers on the host | Can be set |
| Wind bearing | Direction the wind comes from (proposed) |
| Old saves | Need not keep working |
| Merge Fleet into Automation | Undecided; nothing before phase 5 depends on it |
