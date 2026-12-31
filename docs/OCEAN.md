# The ocean modules

Reusable parts of the engine for any game with water. `games/fathomless` uses all of them.

## Using them in another game

```jsonc
// game.json
"world":        { "adapter": "ocean", "islands": [...], "features": [...], "structures": [...] },
"systems":      { "sea": { "startHour": 9, "weather": "fair" }, "expedition": { "boat": {...} } },
"player":       { "controller": "ocean", "stats": { "depthRating": 30 } },
"presentation": { "renderer": "ocean" }
```

`presentation.renderer: "ocean"` also registers the `ocean` view and controller.

## Simulation (no DOM, no WebGL)

| Module | What it does |
|---|---|
| `modules/ocean/sim/WaveSpectrum.js` | The sea's spectrum, and `WaveModel`: surface height and orbital velocity at depth, `A(d) = A0 exp(-kd)`. Usable alone |
| `modules/ocean/sim/Celestial.js` | Sun, moon and stars for an hour of the day |
| `modules/ocean/sim/Bathymetry.js` | Seeded, unbounded seabed: islands continuing into shelf and deep, plus declared features |
| `modules/ocean/sim/CurrentField.js` | Persistent currents (separate from wave motion) |
| `modules/ocean/sim/OceanWorld.js` | The `ocean` world adapter |
| `modules/ocean/sim/Sea.js` | System `sea`: clock, weather and its transitions, `height()`, `flow()` |
| `modules/ocean/sim/Salvage.js` | System `salvage`: finds placed by hand or scattered by seed, fanning sediment off them, a limited bag, stowing aboard, dropped loads |
| `modules/ocean/sim/Air.js` | System `air`: gas supply in the `air` gauge; needs `expedition` |
| `modules/ocean/sim/Vessel.js`, `Diver.js` | Pure step functions for a surface boat and a swimmer |
| `modules/ocean/sim/Expedition.js` | System `expedition`: helm, deck, swim, walk and the moves between them |

### Bearings

`windBearing` and `swellBearing` in `systems.sea` are compass bearings (0 north, 90 east) of where
the wind or swell comes **from**, as a weather report gives them. A boat drifts the opposite way: a
bearing of 180 pushes it north.

### World definition

- `islands`: `{ id, name, x, z, R, H, seed }` (metres; `R` shore radius, `H` summit height).
- `features`: `{ "type": "level", x, z, radius, depth }`, `{ "type": "canyon", from, to, width, depth }`,
  `{ "type": "seamount", x, z, radius, height }`. Put a `level` under anything the story needs.
- `structures`: `{ id, asset, position: [x, z], lift?, yaw?, roll?, pitch?, colliders: [{ center, half }] }`,
  in the structure's own coordinates.
- A discovery site is `{ "structure": id, "offset": [x, y, z], "radius" }` or
  `{ "position": [x, y, z], "height"?, "radius" }`.

### Salvage, air and gear

`systems.salvage` takes `finds` (`{ id, resource, structure + offset | position, buried?, qty?,
needs? }`), `fields` (`{ id, center, radius, count, table, buried?, respawn? }`) and `locker`,
the processing facility that takes raw finds on boarding. A resource's `asset` is what is drawn.
List `expedition`, `salvage` and `air` in that order.

Gear is ordinary technology setting these stats: `depthRating`, `airSupply`, `swimSpeed`,
`boatPower`, `fanRate` (kg/s), `fanRadius`, `reach`, `capacity`, `lampPower`; `needs: "liftbag"`
is satisfied by the `ability` effect of that name.

## Survey

`modules/ocean/sim/SurveyGrid.js` is a sparse fog-of-discovery grid (level and depth per cell). The `chart`
system (`modules/ocean/sim/Survey.js`) reveals it from the boat and the diver, places seeded anomalies
and fixed sites as contacts, stocks them with salvage, pays contracts and draws chart sheets.
Its stats are `sounder`, `surveyLevel` and `detector`. `modules/ocean/Chart.js` draws it.

## Life, submersible and fleet

`modules/ocean/sim/Marine.js` (`life`) places animal groups from the seed and moves them by the clock;
only the field guide is saved. The `expedition` system's submersible appears when the `subDepth`
stat is above zero. `modules/ocean/sim/Fleet.js` (`fleet`) runs hired divers and robots through the same
`salvage.take` and `chart.map` calls the player uses. Bathymetry has a `basin` feature for deep
water near a shore.

## Presentation

| Module | What it does |
|---|---|
| `rendering/webgl2/` | WebGL 2 context, kit and FFT |
| `modules/ocean/render/OceanRenderer.js` | Full tier: FFT sea, ripples, sky, both sides of the surface, absorption, caustics, shafts |
| `modules/ocean/render/LiteOceanRenderer.js` | Fallback with the same interface on WebGL 1 |
| `modules/ocean/render/OceanView.js`, `OceanTerrain.js` | Terrain quadtree, scattered life, boat, wrecks, suspended matter |
| `modules/ocean/OceanController.js` | Keyboard, mouse and touch for all four ways of moving |

The renderer interface is described at the top of `OceanRenderer.js`. The view expects the asset
ids it draws (`boat`, `tender-wreck`, plants and fish) from the game's asset extension; see
`games/fathomless/extensions/models.js`.

## Quality tiers

`full` needs WebGL 2, float render targets and 12 or more texture units. Touch devices get its
low setting (128 FFT, coarser mesh, no MSAA or shafts). Anything else gets `lite`. Force a tier
with `?ocean=lite|low|high` or `localStorage['gx:ocean']`.

## Cost

- Simulation: well under 0.1 ms a tick. A weather change builds the new CPU spectrum over four
  ticks (10 to 40 ms each on the machine it was measured on).
- A terrain tile builds in 2 to 3 ms; at most three are built a frame.
- The full tier runs four 256 x 256 cascades and a 512 x 512 ripple FFT every frame. It has only
  been exercised on a software GPU, so frame rates on real hardware are **not yet measured**.
