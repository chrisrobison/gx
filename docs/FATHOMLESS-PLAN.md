# Fathomless: audit and implementation plan

## What the two repositories gave us

**GX** already had what a data-driven game needs: a headless `Engine` on a fixed step, JSON
definitions with a validator, registries for worlds, systems, views and controllers, extension
systems that save themselves, discovery, narrative, objectives, economy, technology and
automation, and a browser shell. It drew with WebGL 1 and had no water, no vehicles and no
notion of being anywhere but on foot or in free flight.

**Adrift** had the sea: a JONSWAP/Donelan spectrum, four cascades through a Stockham FFT, a
ripple FFT, a single-scattering sky, celestial math, boat and foot movement and island
generation. It is written for WebGL 2 as one application, not as modules.

## Reused

Paths are where the code lives now; the ocean code has since moved into `engine/modules/ocean/`.

| From | What | Where it lives now |
|---|---|---|
| Adrift | Spectrum, directional spreading, swell, cascades | `engine/modules/ocean/sim/WaveSpectrum.js`, shared by the renderer and the simulation |
| Adrift | FFT ocean, radial mesh, foam, ripples, sky, sun and moon, tonemap | `engine/modules/ocean/render/`, `engine/rendering/webgl2/`, `engine/modules/ocean/sim/Celestial.js` |
| Adrift | Weather presets and blending, boat movement, island shore shape and hill profile | `modules/ocean/sim/Sea.js`, `Vessel.js`, `Bathymetry.js` |
| GX | World contract, systems, discovery, journal, objectives, buildings, saves, HUD, touch controls | unchanged interfaces |

## Engine changes

All are opt-in; the other games take the same paths as before.

- `Renderer` creates its context and programs in overridable methods.
- A `renderers` registry; `presentation.renderer` picks one. The ocean code is imported only then.
- A world adapter (`ocean`) and two systems (`sea`, `expedition`) registered by the `ocean` module.
- Controllers may supply `prompt()`, `interact()` and `homeTarget()`; `ui.hud.hideCargo`.

## Risks and how they are handled

| Risk | Answer |
|---|---|
| FFT needs WebGL 2 and float targets | Capability probe; a WebGL 1 fallback with the eight strongest waves of the same spectrum |
| Physics depending on GPU readbacks | The simulation sums the 96 most energetic spectral modes on the CPU; readbacks only pose drawn objects |
| CPU and GPU seas drifting apart | Both start from one spectrum function; a test compares them texel for texel |
| A seed burying or sinking a story site | `level` features fix the depth under narrative sites; a test tries several seeds |
| Heightfields cannot hold wrecks or caves | `structures` with their own collision boxes |
| Save size of an unbounded sea | Only changed sediment is stored, per 64 m chunk |
| GPU cost on phones | Touch devices get a 128 FFT, a coarser mesh, no MSAA and no light shafts |

## Milestones and what each depends on

1. **Ocean vertical slice** (done): everything above.
2. **Core gameplay** (done): resources, salvage, selling, upgrades, oxygen, excavation. Needs the
   discovery sites and `OceanWorld.extract` from milestone 1. Gear is technology that sets stats;
   excavation moves sediment rather than destroying it.
3. **Exploration**: `modules/ocean/sim/SurveyGrid.js`, fog-of-discovery chart, sonar. Needs milestone 2's
   economy to sell charts.
4. **Expanded world**: biomes, marine life, scooters and submersibles, streaming of structures
   and points of interest. Needs the survey grid so larger regions are worth searching.
5. **Automation and endgame** (done, as are 3 and 4): agents that run the same survey and salvage actions as the player.
   Needs 2 to 4.
