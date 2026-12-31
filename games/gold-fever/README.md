# Gold Fever: The Mother Lode

A first-person prospecting game on the GX engine. You arrive at a small camp at the bottom of a
Sierra valley with a gold pan, a sack and a share in a claim from your grandmother's tin box,
in a company that a newspaper says was buried by a landslide in 1854. Upstream
there is gold in the river, older gold in the quartz, and something under the mountain that
made a whole mining camp walk away in a single night.

Open `index.html#gold-fever`. Everything runs from the repository with a static file server; no
build step, no packages.

The point of the game is that **knowing where to dig is worth more than digging**. Rich and
poor gravel look the same. The camp pays the same for every gram, but a bar on the inside of a
bend can hold twenty times the gold of the straight reach next to it, and only sampling tells
you which is which.

## Controls

| Desktop | Touch | |
|---|---|---|
| W A S D, mouse | left stick, drag | walk, look (click the view to capture the mouse) |
| Shift | | run |
| hold mouse button | DIG | dig what the crosshair is on |
| Q | TEST | sample the ground under the crosshair |
| R | PAN | pan your load in the creek (stand at the water's edge) |
| G | DUMP | tip your load out, a few metres behind you |
| H | | survey heatmap on the minimap |
| E | USE | shop, wash station, assay office, map table, noticeboard; in a panel, E closes it |
| J | LOG | journal |
| 1–4 | | in the shop, buy the next item of that ladder |
| Esc | | close a panel |
| M | | mute |

## How it plays

### The first minutes

1. Walk down from the camp to the grey gravel bar at the river. Hold the mouse button to scoop
   gravel into your sack (8 kg).
2. Stand at the water's edge and press **R**. The pan swirls, the gravel washes out and the
   colour stays behind: gold dust, sometimes a nugget, with a ring of the pan. Walking the load
   into the **wash station** works too and loses less.
3. Sell at the **assay office**. Buy a trowel, a bucket and, soon, a **test pan** at the
   **outfitter**.
4. With the test pan, **Q** tells you the grade of the ground in front of you, and the cell goes
   on your map in colour. Dig where the map is orange or red.

Nothing on the screen ever tells you what is under the ground until you have sampled it.

### Geology

The valley is about 650 m across (201 × 201 vertices, 3.25 m apart), generated from the seed by
one coherent function: a winding river pinned below the camp, two waterfalls in a canyon above
it, Alder Creek coming in from the north-east and Mill Creek from the west, terraces, pine
forest, canyon walls, quartz outcrops and the story sites on graded benches. Every seed puts
every story site within reach (tested for five seeds).

Each vertex holds a stack of up to eight layers, top to bottom. What the layers are depends on
where you are:

| Material | Gold (g/kg) | Needs | Where |
|---|---|---|---|
| Topsoil | none | | terraces, forest floor |
| River sand | 0.02 | | banks, shallows |
| Gravel, low / medium / high grade | 0.05 / 0.25 / 1.2 | | bars, channel, old terraces; grade follows the water |
| Black sand | 3 | | thin streaks on bedrock in rich ground |
| Clay | 0.04 | shovel (digPower 2) | lenses that seal gravel underneath; the settlement is buried in it |
| Rock | none | pickaxe (rockPower 1) | caps outcrops and the mountain |
| Quartz ore | 2 | pickaxe | veins and float upstream of them |
| High-grade ore | 25 | rock drill (rockPower 2) | the vein face and the mother lode |

The three gravel grades look the same in the world and on the HUD ("River gravel") until you
sample them. Gold concentrates where it would in a real placer: inside bends, on bars, just
below the Alder Creek confluence, against bedrock, and increasingly richly up Alder Creek
towards the vein that fed it. A lot of the valley floor holds almost nothing.

Digging takes from the top layer down. A tool that cannot break a layer stops at it: a shovel
cannot get through a rock cap, and nothing gets through to the mother lode without a rock drill.
What you remove is gone for good; what you dump is put back as spoil on top of the ground, so
moving overburden is real work.

### Prospecting

| Instrument | What it adds |
|---|---|
| Visual inspection | names the material and gives a vague "looks promising" |
| Test pan | a grade estimate (±50 %) for the top layer |
| Geological sample kit | composition by depth to 1 m, a 3 × 3 cell footprint |
| Assay equipment | ±22 % grades, minerals |
| Metal detector | a passive tone that rises over shallow rich ground |
| Core sampling drill | 4 m deep, layer by layer |
| Geological survey instruments | a wide footprint per sample |
| Ground-penetrating radar | 6 m deep, wide, and it sees the structure under the mountain from 90 m |
| Automated survey drone | a machine that samples the valley for you |

Each sample is a noisy measurement. The survey keeps a per-cell estimate (on a 2 × 2 vertex
grid) that combines every measurement with a weak prior, weighting each by its instrument's
accuracy, so twenty test pans in one place are worth one assay and a better instrument
sharpens what you already know. The heatmap (gray unknown, blue barren, green low, yellow
moderate, orange rich, red exceptional) is drawn only from those estimates, never from the
world. Cells you have worked out are marked as worked and their estimate is reset. Results,
the sample log and the regions you have surveyed are saved.

The survey panel shows the map, the log of recent samples and the grade legend; the map table at
camp opens it. The noticeboard opens the goals.

### Processing

Material is processed in grades: every recipe names exactly what goes in and what comes out,
and every gram of gold in the inputs either comes out as product, stays in the tailings, or is
written down as a declared loss (only creek panning has one). The validator checks this for
every recipe.

| Method | Recovery | Notes |
|---|---|---|
| Creek panning (R) | 60 % | anywhere at the water; what the pan misses washes back into the river (a declared loss) |
| Gold pan at the wash station | 60 % | free; what it misses stays in tailings |
| Rocker box | 70 % | |
| Sluice box | 80 % | catches heavy tailings |
| Long tom | 85 % | first method that can wash clay |
| Mechanical trommel | 90 % | high throughput, steam power |
| Stamp mill | | crushes quartz and high-grade ore into concentrate, with silver, copper, gemstones |
| Centrifugal concentrator | 96 % | rewashes tailings |
| Industrial refinery | | concentrate and dust to refined gold |

Tailings hold what a method missed, at a lower grade. A better method can rewash them once
into products and leaner tailings; the lean tailings cannot be rewashed again, so the same
gravel never pays twice. The ore bin at camp takes quartz and high-grade ore and feeds the
mill; the spoil heap takes topsoil, rock and waste.

Prices (fictional): dust $5/g, nuggets $9/g, refined gold $7.50/g, concentrate $350/kg, plus
silver, copper and four gemstones.

### Equipment

Five ladders and three research tracks, each with its own reason to exist:

- **Digging tools** (pan → trowel → prospector's shovel → pickaxe and shovel → powered auger →
  hydraulic excavator → industrial rock drill → heavy mining excavator → autonomous rig). Tools
  change amount, radius, reach and, at the important steps, *what* you can dig: clay at the
  shovel, rock and quartz at the pickaxe, high-grade ore at the rock drill. The excavators raise
  your eye to the cab.
- **Hauling** (sack 8 kg → bucket → pack frame → wheelbarrow → handcart → mule and cart →
  minecart → utility vehicle → dump truck → autonomous haul truck 80 t). Each one is drawn
  in front of you and fills visibly as you load it.
- **Prospecting instruments**, as above.
- **Processing**, **Power** (steam engine, water wheel and dynamo, electric grid),
  **Crews and machines**, **Camp and trade** and **Field science** are research trees with
  real choices: you can push surveying first, machines first or the mill first.

Purchases are cheap at the start and never consume anything you need to keep playing; you
cannot bankrupt yourself.

### Machines

Hired prospectors walk the valley sampling ground you have not surveyed and put their results
on your map. Hired miners, mule teams, dredges, excavators and ore drills dig, carry and
deliver through exactly the same extraction and processing as you; a survey drone does the
prospector's job from the air. The mechanical sluice, haul trucks, the mobile processing plant
and the integrated autonomous operation do not add units: they make the wash lines and every
machine faster, bigger or more productive. Machines:

- dig only what their tools can break, stop when full and carry the load home;
- dig through overburden they are allowed to move and pile it beside the hole;
- prefer the ground your survey says is rich (`richest`), the nearest workable ground
  (`nearest`), or only a work area you set on the survey map (`area`) — set per machine type
  in the Machines panel;
- avoid ground another machine is working and move on when a deposit is exhausted;
- survey drones fly on batteries and recharge at camp.

The camp grows as you buy: a rocker, sluices, a long tom, the trommel, stamp mill and engine
house, the refinery, bunkhouse and cookhouse, a mule corral, power lines, and eventually the
whole settlement rebuilt.

### The story: The Lost Mine of Alder Creek

Spoilers, in order:

1. **The Rumor.** The wrecked sluice on the old claim below the falls (a coin of 1854 in it),
   and a scrap of oilcloth in the sand beside it that has to be dug out: a map pointing up
   Alder Creek.
2. **The Abandoned Claim.** Hartley's cabin up the creek: his journal (rich gravels, strange
   square markings, ringing under the mountain), your claim papers, and a strongbox under a
   loose floorboard. The journal opens *Reading the river* (better prospecting) and the core
   drill.
3. **The Missing Settlement.** A long hump of clay with straight edges. Dig the clay off and
   the foundations of the camp appear, with plates still on tables and boots by the doors.
   Strand's survey ledger marks a white quartz face as "wrong".
4. **The Impossible Vein.** The quartz face holds a lattice of metal in repeating cells. Ore
   microscopy shows the gold was laid down, not grown.
5. **The Mother Lode.** Radar shows a dome under the rock at the head of the creek. A rock drill
   breaks the seal; inside is a chamber, a five-point relief and, with crystallography, an
   answer to what happened in 1854 — and one question that stays open.

Every story step is placed in the world and has to be seen before it is explained. Names stay
vague (`unknownName`) until identified. Nothing depends on a random drop. Evidence (coins,
documents, specimens, artifacts, engraved quartz, survey records) is marked `keep`: it cannot be
sold, consumed or spent, and the validator enforces that. Small finds (nails, a bitters
bottle, a pocket watch...) turn up in the dirt by chance and form an optional collection.

### Goals and victories

Small goals lead through the first hour (first colour, first sale, a better tool, five samples,
pay dirt, a sluice, the wrecked claim, a crew, the cabin, hard rock, a kilo...). Four victories:

- **Economic**: recover 700 kg of gold in total.
- **Geological**: reach and investigate the mother lode.
- **Industrial**: the integrated autonomous operation, twelve machines, and 400 t delivered by
  machines.
- **Narrative**: resolve *The vanished camp* and *The ringing under the mountain*.

Optional: every relic, a 250 g nugget, every survey region, every gemstone, 95 % recovery,
rebuilding the settlement, every technology branch. Play continues after the ending.

The **Ledger** panel keeps the statistics: material moved, gold recovered (and per minute),
largest nugget, average grade dug, cells and regions surveyed, distance walked, revenue,
recovery efficiency, machines, discoveries and mysteries.

## Progression

Measured with the economy simulator, which plays the real engine (see `docs/BALANCE.md` for
the method, every strategy and the full reports), and with a scripted player for the first
minutes (`tests/gold-fever.test.mjs`):

| Milestone | Target | Measured (balanced, automation-first and exploration-first bots, four seeds) | Median of the bot runs |
|---|---|---|---|
| First gold recovery | 10–20 s | 11 s (first-minutes test); bots 59s – 1m 08s | 1m 01s |
| First sale | 20–45 s | 26 s (first-minutes test); bots 1m 06s – 1m 58s | 1m 51s |
| First equipment upgrade | 45–90 s | 59 s (first-minutes test); bots 1m 47s – 2m 18s | 1m 56s |
| First profitable surveyed deposit | 2–4 min | 2m 37s – 8m 55s | 4m 06s |
| First sluice box | 5–8 min | 6m 24s – 41m 55s | 23m 27s |
| First historical discovery (the wrecked claim) | 5–10 min | 24s – 26s | 24s |
| First dug-up clue (the map fragment) |  | 5m 48s – 15m 33s | 12m 05s |
| First automated miner | 10–15 min | 5m 52s – 35m 14s | 14m 45s |
| First hard-rock equipment (pickaxe) | 25–40 min | 22m 22s – 1h 05m | 38m 28s |
| Abandoned settlement | 30–60 min | 35m 50s – 1h 07m | 57m 10s |
| Mother lode | 60–120 min | 1h 24m – 2h 31m | 1h 42m |
| Main story and economic victory | 2–4 h | 2h 13m – 3h 24m | 2h 40m |
| All four victories |  | 2h 25m – 3h 40m | 2h 46m |

A typical run: first colour in the pan within a quarter of a minute, a test pan within the
first minute, pay dirt on the map a few minutes later, a sluice and the first crew within a
quarter of an hour, Hartley's cabin soon after, the pickaxe and quartz at half an hour to forty
minutes, the settlement around the hour, the radar, the rock drill and the chamber under the mountain in
the second hour, and the four victories between two and a half and three and a half hours. Every
strategy the simulator knows finishes on every seed it was run on.

## Authoring decisions

- **Geology lives in the engine, the valley lives in the game.** A layered heightfield was the
  one thing the engine could not express. It is now an optional part of `HeightfieldWorld`
  (`engine/modules/heightfield/Strata.js`, enabled by `world.materials`), so any heightfield game can use
  it; One Trillion Grains does not, and is unchanged bit for bit. The river, the bends, the
  geology rules and the story-site benches are a generator in `extensions/geology.js`.
- **Grades are resources.** Low, medium and high gravel are separate resources with their own
  recipes, so a grade can never be lost in an inventory, a cart, a machine or a save. They share
  a `looksLike` name so the player cannot tell them apart without sampling. Gold content is
  declared per resource (`contains`) and every recipe is checked against it.
- **Knowledge is a system.** The survey is a simulation system (`systems.survey`), not UI: it
  is saved, the machines use it (`engine.hooks.targetWeight`) and the economy simulator plays
  with it. It only ever reads the world through a sampling call that returns noisy values.
- **Panning is a recipe.** Creek panning uses a portable processor; the swirl is a short
  overlay animation, not a minigame.
- **Everything else is data.** 31 resources, 50 recipes, 9 facilities, 60 technologies, 28
  items, 7 machine types, 9 discoveries, 22 journal entries, 3 mysteries, 2 sets and 29 objectives are
  JSON. They are generated by readable scripts in `tools/dev/gen-gold-fever*.py` (so the
  numbers live in one place and the gold balance is checked as they are written), but the JSON
  is what the game loads and can be edited by hand.
- **Code that stayed in the game.** `geology.js` (terrain, geology, decor), `prospecting.js`
  (survey and ledger systems, the survey behaviour for prospectors and drones, the UI plugin:
  actions, HUD lines, map layers, panels, pan overlay, river sound) and `assets.js` (water,
  bridges, falls, camp buildings, machines, tools, vehicles, ruins and the structure).

## Files

```text
game.json            world, player, presentation, buildings, UI, audio
resources.json       31 resources (materials, products, byproducts, evidence)
recipes.json         facilities and recipes
technology.json      tracks, nodes, equipment
automation.json      machines
discoveries.json     story sites and small finds
narrative.json       journal, connections, mysteries, sets
objectives.json      goals and victories
assets.json          composite models (noticeboard, map table, tents, sign, markers, bunkhouse...)
extensions/geology.js, prospecting.js, assets.js
```

## Known limitations

- **Water does not fill pits.** The river and creeks are fixed animated surfaces that follow the
  generated channels. Digging the bed under them works (dredges do it), but a hole dug on the
  bank stays dry.
- **No pathfinding.** You, the bot and the machines move in straight lines over the terrain.
  Camp buildings and story structures stop you; trees and rocks do not, and machines pass
  through everything.
- **Vehicles are equipment, not physics.** Barrows, carts and trucks are drawn in front of you,
  change your speed and capacity and fill as you load them, but they are not separate bodies.
- **Panning is an overlay.** The swirl, the gravel washing out and the gold staying behind are a
  short 2D animation over the 3D view, not particles in a 3D pan.
- **Power is a pool.** Engines, the water wheel and the grid add generation and storage that
  machines draw on; the poles and lines in the camp are scenery.
- **By-products are only sold.** Silver, copper, iron concentrate and gemstones have prices and
  goals but no recipes or research of their own.
- **The survey grid is 6.5 m.** Each survey cell covers 2 × 2 vertices; detail inside a cell is
  averaged.
- **The valley's plan is fixed.** The seed changes the meanders, the richness, the geology and the
  scenery, but the camp is always downstream, the falls in the canyon above it, Alder Creek to the
  north-east and the mountain at its head, because the story is written around those places.
- **One mystery stays open** on purpose: the five-point ring is a thread for other GX games.
- **Performance was measured with software rendering** in a headless browser (see
  ARCHITECTURE.md); it has not been measured on real phones.
- **The simulator's bot is slow in the first minutes** (it pays fixed overheads at every stop and
  visits the wrecked claim first). The first-minutes test plays those minutes at walking pace
  instead.

## Textures

`textures/sand.jpg`, `textures/gravel.jpg` and `textures/grass.jpg` are 512 px copies of
[Ground054](https://ambientcg.com/view?id=Ground054),
[Gravel022](https://ambientcg.com/view?id=Gravel022) and
[Grass004](https://ambientcg.com/view?id=Grass004) from ambientCG, released under CC0.

## Water

The river and creeks are simulated (`systems.water`, `engine/modules/water/Water.js`). Water runs
into anything you dig below its level, and spoil dumped with **G** (**DUMP** on touch) lands where
you are looking, so you can raise a bank or close a dam. You can pan at any water, including your
own channel. A sack holds 8 kg and raising one grid point by a metre takes 100 kg, so earthworks
are slow work until you have carts and excavators.
