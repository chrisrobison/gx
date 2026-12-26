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
| `math/WaveSpectrum.js` | The sea's spectrum, and `WaveModel`: surface height and orbital velocity at depth, `A(d) = A0 exp(-kd)`. Usable alone |
| `math/Celestial.js` | Sun, moon and stars for an hour of the day |
| `world/Bathymetry.js` | Seeded, unbounded seabed: islands continuing into shelf and deep, plus declared features |
| `world/CurrentField.js` | Persistent currents (separate from wave motion) |
| `world/OceanWorld.js` | The `ocean` world adapter |
| `simulation/Sea.js` | System `sea`: clock, weather and its transitions, `height()`, `flow()` |
| `simulation/Salvage.js` | System `salvage`: finds placed by hand or scattered by seed, fanning sediment off them, a limited bag, stowing aboard, dropped loads |
| `simulation/Air.js` | System `air`: gas supply in the `air` gauge; needs `expedition` |
| `simulation/Vessel.js`, `Diver.js` | Pure step functions for a surface boat and a swimmer |
| `simulation/Expedition.js` | System `expedition`: helm, deck, swim, walk and the moves between them |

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

## Presentation

| Module | What it does |
|---|---|
| `rendering/webgl2/` | WebGL 2 context, kit and FFT |
| `rendering/ocean/OceanRenderer.js` | Full tier: FFT sea, ripples, sky, both sides of the surface, absorption, caustics, shafts |
| `rendering/ocean/LiteOceanRenderer.js` | Fallback with the same interface on WebGL 1 |
| `rendering/ocean/OceanView.js`, `OceanTerrain.js` | Terrain quadtree, scattered life, boat, wrecks, suspended matter |
| `input/OceanController.js` | Keyboard, mouse and touch for all four ways of moving |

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
