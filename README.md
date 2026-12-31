# GX: an incremental exploration engine

A small, data-driven 3D engine for games about collecting things, getting better at collecting
them, building machines that collect for you, and digging up secrets along the way. Vanilla
JavaScript, native ES modules and raw WebGL. No runtime dependencies, no build step.
Browser regression tests use Playwright as a development dependency.

Six full games ship with it, plus a seventh in early development and a tiny example:

- **One Trillion Grains**: the original desert game, rebuilt on the engine. Scoop sand one grain
  at a time, turn it into glass at the kiln, buy bigger pockets and better tools, and keep going
  until a trillion grains are gone. Digging now uncovers a lost civilisation: an obelisk, a
  colonnade, a stone giant, a ship, a pyramid and the roads and houses between them.
- **Orbital Janitor**: a first-person salvage game in Earth orbit. Fly with six degrees of freedom,
  grab debris, strip satellites and rocket stages layer by layer, process scrap into metal and
  parts, and build up to a reclamation network. Some of the junk is much older than spaceflight.
- **Gold Fever: The Mother Lode**: a Gold Rush prospecting game in a Sierra river valley. Sample
  the ground before you dig (rich and poor gravel look the same), pan your first flakes in the
  creek, work up from a pan to rock drills and autonomous haul trucks, run crews and machines on
  the ground your survey says is rich, and follow a vanished mining camp's trail up Alder Creek
  to what is under the mountain. See [games/gold-fever/README.md](games/gold-fever/README.md).
- **Snowbound: The Long Winter**: a snow-clearing game in a mountain town where it has snowed
  since 1958. The council pays by the kilo for snow moved off the roads you have under contract,
  and by the minute while a road stays open; storms grow worse every hour, thaws leave ice,
  salt buys time. Work up from a plastic shovel to rotary blowers and an autonomous fleet, and
  follow the town's missing weather observer to what sits under the cornice at the top of the
  pass. See [games/snowbound/README.md](games/snowbound/README.md).
- **Grass Roots: A Lawn Care Empire**: mow residential lawns, compost the clippings, sign larger
  properties and grow from a hand-pushed reel mower to crews and autonomous machines. Grass
  regrows and finished lawns pay maintenance bonuses, making the route a renewable incremental
  economy. See [games/grass-roots/README.md](games/grass-roots/README.md).
- **Fathomless: The Halcyon Expedition**: sail a research boat out to a wreck, dive, fan the sand
  off what lies there, restore and sell it, chart the sea floor, and go deeper by submersible with
  a hired crew, down to 3,400 m. See [games/fathomless/README.md](games/fathomless/README.md).
- **Lowmere** (early development): drain a drowned valley, first by bucket and then by digging
  channels, and find out why it was put under water. See [games/lowmere/README.md](games/lowmere/README.md).

A game names the engine modules it needs (terrain, free space, ocean, water, contracts, walking or
flight controls) and the browser downloads only those.

## Play online

**https://chrisrobison.github.io/gx/**: all games run in the browser from GitHub Pages. Direct links: [One Trillion Grains](https://chrisrobison.github.io/gx/#trillion-grains), [Orbital Janitor](https://chrisrobison.github.io/gx/#orbital-janitor), [Gold Fever](https://chrisrobison.github.io/gx/#gold-fever), [Snowbound](https://chrisrobison.github.io/gx/#snowbound), [Grass Roots](https://chrisrobison.github.io/gx/#grass-roots), [Fathomless](https://chrisrobison.github.io/gx/#fathomless), [Lowmere](https://chrisrobison.github.io/gx/#lowmere), [First Snow](https://chrisrobison.github.io/gx/#example-snowfield).

<table>
  <tr>
    <td><a href="https://chrisrobison.github.io/gx/#trillion-grains"><img src="docs/screenshots/trillion-grains.jpeg" alt="One Trillion Grains: a desert oasis with a glass shop and a kiln" width="100%"></a><br><sub><b>One Trillion Grains</b></sub></td>
    <td><a href="https://chrisrobison.github.io/gx/#orbital-janitor"><img src="docs/screenshots/orbital-janitor.jpeg" alt="Orbital Janitor: a space station in a debris field" width="100%"></a><br><sub><b>Orbital Janitor</b></sub></td>
  </tr>
  <tr>
    <td><a href="https://chrisrobison.github.io/gx/#gold-fever"><img src="docs/screenshots/gold-fever.jpeg" alt="Gold Fever: a Sierra Nevada river valley" width="100%"></a><br><sub><b>Gold Fever: The Mother Lode</b></sub></td>
    <td><a href="https://chrisrobison.github.io/gx/#snowbound"><img src="docs/screenshots/snowbound.jpeg" alt="Snowbound: a snowed-in mountain town" width="100%"></a><br><sub><b>Snowbound: The Long Winter</b></sub></td>
  </tr>
  <tr>
    <td><a href="https://chrisrobison.github.io/gx/#grass-roots"><img src="docs/screenshots/grass-roots.png" alt="Grass Roots: the yard, compost bays and garden center greenhouse" width="100%"></a><br><sub><b>Grass Roots: A Lawn Care Empire</b></sub></td>
    <td><a href="https://chrisrobison.github.io/gx/#fathomless"><img src="docs/screenshots/fathomless.jpeg" alt="Fathomless: the helm of a research boat facing a palm island" width="100%"></a><br><sub><b>Fathomless: The Halcyon Expedition</b></sub></td>
  </tr>
</table>

## Running

Any static file server works:

```sh
cd gx
python3 -m http.server 8765        # or: npm start
# open http://localhost:8765/
```

The launcher lists the games. `#trillion-grains`, `#orbital-janitor`, `#gold-fever`,
`#snowbound`, `#grass-roots`, `#fathomless` and `#lowmere` open one directly.
`#example-snowfield` opens **First Snow**, a tiny example game made only from definition files
(no JavaScript): it is the starting point for [docs/AUTHORING.md](docs/AUTHORING.md).

Controls are shown on each title screen. On desktop: WASD to move, the mouse to look, hold the
mouse button to dig or grab, E to use the kiln or station, J for the journal. Orbital Janitor adds
Space and C for up and down, X to brake, F to toggle flight assist and V for free rotation. Gold
Fever adds Q to sample the ground, R to pan at the water, G to dump a load and H for the survey
heatmap. Snowbound adds F to switch between throwing snow aside and loading it to sell, T to
salt the road you are on and G to tip out a load. Fathomless's keys are listed in
[its README](games/fathomless/README.md#controls). Touch devices get a stick and buttons.

## Tests, validation and balancing

Node 20 or later. Headless simulation tests need no packages; browser checks use the pinned development tools:

```sh
npm test                                     # node --test tests/*.test.mjs
npm run validate                             # every game; or: node tools/validate.mjs games/<id>
node tools/simulate.mjs games/gold-fever --strategy all --hours 6 --seed 7
npm ci                                       # install browser development tools
npx playwright install chromium              # once; add --with-deps on Linux CI
npm run test:browser                         # all games, desktop + touch, saves + recovery
python3 tests/browser/run.py steps.json       # optional custom action/screenshot sequence
```

Browser checks start a local server automatically, fail on browser errors or failed requests,
and write screenshots to `tests/browser/shots/`. Use `-- --game grass-roots` to focus a run,
`-- --out <directory>` to change the output, or `GX_CHROME_PATH` to select an installed Chrome.
Pull requests run the same checks that gate Pages deployment; manual deployments also run them
and are restricted to `main`.

If an autosave cannot be restored, the title screen offers its original file for download and
lets you start fresh. Starting fresh preserves the original in the `recovery` save slot. If the
backup cannot be stored, automatic saving stays paused to protect the original.

## Layout

```text
index.html                launcher; boots games/<id>/ from the URL hash
engine/
  core/                   Engine (simulation root), EventBus, Random, Quantity, Registry,
                          Conditions, Effects, GameLoader, SaveManager
  simulation/             Stats, Inventory, Economy (wallet), Recipes (processing + markets),
                          Technology (+ equipment), Discovery (+ collectibles), Narrative
                          (+ objectives), Automation
  world/                  WorldContract, SpatialHash
  modules/                what a game opts into; index.js is the table
    heightfield/          terrain world (+ Strata: geological layers), generators, view
    free-space/           orbit world and view
    ground/, flight/      walking and flight controllers
    water/                flowing surface water
    contracts/            ContractBook: contracts paid by the kilogram
    ocean/                ocean world, sea and vehicle simulation, renderers, view, controller
  rendering/              Renderer, Geometry, Assets, Particles, Viewmodel, SceneCommon, webgl2/
  input/                  Input
  audio/                  AudioEngine
  ui/                     <gx-hud>, <gx-minimap>, panels (upgrades, research, processing,
                          market, journal, goals, stats, settings), ui.css
  tools/                  GameValidator, EconomySimulator
  Game.js                 browser shell: wires the engine to rendering, input, audio and UI
games/
  index.json              the launcher's list
  <id>/                   game.json, definition files (resources, technology, recipes,
                          discoveries, narrative, objectives, automation, assets),
                          extensions/*.js where the game needs code, and usually a README
reference/                the original One Trillion Grains, unmodified
tests/                    node:test suites, terrain fixture, browser runner
tools/                    simulate.mjs, validate.mjs; dev/ holds the scripts that write
                          some games' definition files
docs/                     architecture, schemas, authoring guide, balancing notes
```

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the engine fits together, the world adapter
  contract, numbers, saves, performance, the debugging interface.
- [docs/SCHEMAS.md](docs/SCHEMAS.md): every definition file and field.
- [docs/AUTHORING.md](docs/AUTHORING.md): making a new game, world adapters, custom assets and
  behaviours, technology trees, discoveries and narratives.
- [docs/BALANCE.md](docs/BALANCE.md): the economy simulator, its assumptions, the hooks games use
  to teach it their rules, and the results it produced for every game.
- [docs/ENGINE-CHANGES.md](docs/ENGINE-CHANGES.md): what Gold Fever and Snowbound added to the
  engine and what that means for the other games.
- [docs/OCEAN.md](docs/OCEAN.md): the reusable ocean, underwater and boat modules.
- [docs/FATHOMLESS-PLAN.md](docs/FATHOMLESS-PLAN.md): Fathomless's audit, risks and milestones.
- [docs/BASELINE.md](docs/BASELINE.md): the original game's structure and where each part went.
- [docs/REMEDIATION-PLAN.md](docs/REMEDIATION-PLAN.md): the project review, what was fixed and
  what was deliberately left.
- [CHANGELOG.md](CHANGELOG.md): what changed, release by release.

## Debugging and development mode

The browser exposes `window.ENGINE` (and, in One Trillion Grains, the original `window.OTG`
names). Development tools stay out of the normal interface: run
`localStorage.setItem('gx-dev', '1')`, reload, and press the backtick key for a console panel, or
call `ENGINE.dev()` from the browser console. See ARCHITECTURE.md for the full list.

## Contributing

Run `npm test` and `npm run validate` before opening a pull request. New games
should follow [docs/AUTHORING.md](docs/AUTHORING.md).

## License

[MIT](LICENSE) © Christopher Robison. `reference/` holds the original One Trillion Grains
page, kept unmodified for comparison.
