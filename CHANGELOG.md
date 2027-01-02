# Changelog

## Unreleased

### Changes that may affect you

- **Old saves no longer load.** The save format is now 2, with no migration; an older save goes to
  the recovery screen. The converter for the original One Trillion Grains save is gone.
- **Seeded worlds differ**: forked random streams were corrected, which moves loot and placement.
- Buying a material costs at least what any market pays for it.
- Games must list the engine modules they use in `game.json` `"modules"`.
- The validator is stricter: unknown condition keys and broken run-time references are errors, and
  keys nothing reads are warnings.

### Engine and fixes

- Each game loads only the engine modules it names (terrain, free space, ocean, water, contracts,
  walking and flight controls).
- Starting over or importing a save frees the previous engine's GPU objects and listeners.
- Material and money are conserved through digging, hauling, fleets and processing; saving,
  loading and saving again gives the same save.
- Road and lawn contracts share one base; robots and drones count as machines everywhere.
- Fixed crashes, wind drift, boat grounding, energy drain, survey data loss, audio cut-offs and
  many smaller problems found in a project review (see `docs/REMEDIATION-PLAN.md`).
- Simulator: command line flags work in any order (`--seed=7` too), and several estimate bugs are fixed.

### Added

- Lowmere, first playable slice: bail water by the bucket, buy a shovel, cut ditches to drain two
  parcels, cap the springs that feed them and find what was under them.
- Engine: `presentation.terrain.dug` and `spoil` shade worked ground; water springs can be named
  and stopped.
- Engine: water can be taken and put back, with adjustable soak, flow speed and foam; a
  `world.dig: "level"` scoop for trenches; `engine.hooks.primary`; games can switch the tool in hand.
- Fathomless milestone 3: a chart that fills in as you survey, echo sounder to multibeam, sonar
  contacts with their own finds, survey contracts and chart sheets to sell, a metal detector,
  steering for a marked course, and the search that finds the Halcyon Star.
- Fathomless milestone 4: a submersible with three hulls and ballast, deep basins with vents, a rock
  arch, sixteen animals to photograph, and the trail from the Halcyon Star down to the keystone.
- Fathomless milestone 5: hired divers, recovery robots, survey drones and a support ship, and the
  ending at the Sounding, 3,400 m down.
- Added (Gold Fever): water that flows. Dig a channel and it fills; dump spoil across a stream to
  dam it. Dumping now lands where you look.
- Fixed (Gold Fever): camp buildings, creeks and bridges no longer hang in the air, unbuilt buildings
  no longer block the way, and what stands on the ground falls as it is dug away.
- Fixed: a mouse capture arriving on the pause screen could leave its buttons unclickable.
- Games: added Fathomless: The Halcyon Expedition (milestone 1): sail, dive, walk and find a wreck.
- Fathomless milestone 2: salvage and sand fanning, a limited bag and air supply, a workbench,
  selling, and gear that reaches a deeper cargo spill.
- Engine: ocean world adapter, FFT ocean renderer (WebGL 2) with a WebGL 1 fallback,
  underwater rendering, boat and swimming simulation, ported from Adrift.
- Games: added Grass Roots: A Lawn Care Empire, with lawn contracts, regrowth, crews,
  autonomous mowers, composting and municipal progression.
- Grass Roots: aligned the yard and garden center models with their interaction points;
  added a greenhouse, compost bays, depot paving, park pavilion, sports clubhouse, benches,
  planters and goals; corrected the initial view and invalid motor sound definitions.
- Reliability: retry temporary definition fetch failures, refresh cached startup modules,
  and support layered terrain generators without a depth function.
- Saves: recover from parsing or restoration failures without overwriting the original;
  offer a download and retain a recovery copy before starting fresh.
- Verification: portable Playwright checks for every game on desktop and touch, including
  save/reload and recovery; Pages deployment now waits for all checks to pass.
- Balance: teach the Grass Roots simulator to move on from cut patches and value contract
  income; add completion, municipal progression, optional fleet and multi-seed coverage.
- Docs: add the Snowbound guide, Grass Roots balance results and browser testing instructions.

## 1.1.0

- Games: added Snowbound: The Long Winter, a snow-clearing game with its own town, winter and
  UI extensions, balance simulation and tests (`games/snowbound/`, `#snowbound`).
- Engine: heightfield world, strata, particle and renderer updates, and economy simulator
  changes to support Snowbound. See `docs/ENGINE-CHANGES.md`.
- Docs: updated architecture, authoring, balance and schema docs; README and launcher list the
  new game.

## 1.0.0

First release.

- Engine: data-driven simulation core, heightfield and free-space worlds, raw WebGL
  rendering, input, audio and UI components. No dependencies, no build step.
- Games: One Trillion Grains, Orbital Janitor, Gold Fever: The Mother Lode, and the
  definition-only example First Snow.
- Tools: definition validator and economy simulator.
- Documentation in `docs/`.
