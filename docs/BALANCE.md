# Economy simulation and balancing

`engine/tools/EconomySimulator.js` plays a game headlessly with a scripted player and reports
how its economy unfolds. It does not model the economy separately: it constructs the real
`Engine` and drives it through the same calls the browser makes (`playerExtract`,
`visitFacility`, `processing.enqueue`, `processing.sell`, `tech.buy`, `discoveries.interact`).
Travel, collection, processing, machines, discoveries and narrative all take simulated time.

The figures below and in `docs/sim-*.json` were measured before the fixes in
`docs/REMEDIATION-PLAN.md`. Compare several seeds (`--seed`) before reading much into a change:
completion time on one seed varies by around 15%.

```sh
node tools/simulate.mjs games/orbital-janitor                      # balanced strategy, 6 hours
node tools/simulate.mjs games/orbital-janitor --strategy all --hours 10 --json report.json
node tools/simulate.mjs games/trillion-grains --strategy roi,cheapest --seed 7
```

## Strategies

| Strategy | Purchases |
|---|---|
| `cheapest` | the cheapest available upgrade |
| `productivity` | the largest increase in estimated income |
| `roi` | the largest increase in estimated income per credit |
| `balanced` | best return, plus cheap research and discovery tools (under about two minutes of income) |
| `automation-first` | machines and machine upgrades first, then best return (a game can set `simulator.automationFloor`: a machine then jumps the queue only if it returns at least that fraction of the best purchase's return) |
| `exploration-first` | scanners, research and mystery prerequisites first (if under ten minutes of income); digs out discovery sites every other trip |

"Estimated income" comes from a small model evaluated with each candidate's effects applied in a
sandbox (its stat modifiers and equipment are added, measured and removed): trip time = cargo /
collection rate + travel to the recent average distance and back + overheads; machines are
modelled the same way; value per unit is the best available processing chain for the world's
remaining material at current prices.

## What the bot assumes about a player

- Travels in straight lines at 85% of top speed; spends 0.6 s lining up each target and 5 s at
  home per visit. At home it walks only to processors that accept something it carries, and to
  markets.
- Holds the button: tool cooldowns are used at 92% efficiency.
- Finishes the patch it is working on before flying elsewhere; avoids objects machines have
  already claimed; heads home when a gauge (oxygen) has less than 1.3 times the return time left.
- Sells everything except resources the next few upgrades need and a working stock for
  multi-input recipes. Buys a missing material at the market (3× price) when money is not what
  it is waiting for.
- Uses discovery interactions when they are ready and in range, and flies to ready sites after
  each new purchase. Collectibles are only found by chance.
- Sets a goal aside for half an hour if it has waited 15 minutes for a resource that is not
  coming in.
- Values research that the story is waiting for: technologies named in the remaining stages of a
  discovery it already knows about (and their prerequisites), and the instrument that would let
  it detect a hidden discovery whose detection needs a stat (for example radar range), once the
  whole chain costs less than half an hour of income. Every strategy except `cheapest` buys
  these first.
- Digs out a found discovery site every fourth trip (exploration-first: every other trip).
- Prefers ground the game says is good, when the game says so (`engine.hooks.targetWeight`),
  weighed against how much of a full load it holds; finishes a good patch before moving on.

A human is slower at some things (reading, getting lost, not knowing where the next clue is) and
faster at others (aiming for treasure, choosing good patches). Treat the times as a lower bound
for a focused player.

## Simulator hooks for game systems

A game whose loop includes something the bot cannot guess (Gold Fever's prospecting) teaches it
through its extension systems rather than a separate economic model. Each system may expose a
`simulator` object; the bot calls:

| Hook | When | Gold Fever uses it to |
|---|---|---|
| `beforeTrip(sim)` | before choosing where to dig | take samples where it is worth knowing more (bars, bends, leads from the story) with the instrument the player owns, spending the time the player would |
| `onFull(sim)` → `true` | the load is full on site | dump worthless overburden beside the hole, or pan in the creek, and keep digging |
| `rateFactor(sim)` → number | estimating an upgrade's income | value instruments and crews by how much better the known ground is |
| `report(sim)` | building the report | add survey coverage and the gold ledger to the JSON |
| `trip(sim)` → `true` | instead of the default outing (return `undefined` to let the default run) | (Snowbound) clear the snowiest paying road for a minute and throw the snow aside, salt before a storm, dig out a found site every fourth trip, drive the length of a road when there is nothing to clear |
| `income(sim, { node, agents })` → per second | estimating income, with the purchase being considered | (Snowbound) contract pay at the clearing capacity the player and machines would have, limited by how much snow falls on the roads under contract |

A game can also ask for a two-step lookahead with `"simulator": { "gateways": true }` in
`game.json`: each candidate is then also valued by the best purchase it would make available,
sharing the price (a plow that is worth little until you can sign the road it opens). It is off
by default because it trusts the income estimate twice; One Trillion Grains' estimate overrates
its camel caravan, and with the lookahead every strategy chased the caravan through its
prerequisites and finished up to an hour later.

`sim` is the simulator: `sim.e` is the engine, `sim.travel(point)`, `sim.advance(seconds)` and
`sim.A` (the assumptions) are what a hook needs to spend the player's time honestly. Nothing in
a hook may change the economy in a way the player could not.

## The report

For each run: technology purchases with times (first purchase and repeat levels), milestones
(discoveries investigated and understood, mysteries, objectives, victories), income and
collection per minute over time with machine counts and the world metric, revenue by source
(sales, finds, discoveries, sets, development grants) and spending by category, processing
utilisation (busy, idle, short of power), bottlenecks (long waits and what was missing,
power shortages, time with nothing to collect, targets too tough for the equipment), research
never bought and why, the assumptions above and the completion time.

## Results

Run with the shipped definitions, default seeds, 10 simulated hours for Orbital Janitor, 3 for
One Trillion Grains and 6 for Gold Fever and Snowbound. The full reports are in
`docs/sim-orbital-janitor.json`, `docs/sim-trillion-grains.json`, `docs/sim-gold-fever.json` and
`docs/sim-snowbound.json`.

The One Trillion Grains and Orbital Janitor tables were re-run after the bot learned to follow
the story (Gold Fever's work): every strategy except `cheapest` now saves for research a found
discovery is waiting on once it costs under half an hour of income, and every strategy digs out
a found site every fourth trip. Neither game's definitions changed. The bot now reaches the
trillionth grain 5 to 25 minutes later than before, because it also uncovers the ruins on the
way (for every strategy but `cheapest`, both victories now land within ten minutes of each
other); Orbital Janitor's times moved by a few minutes either way.

*Longest wait: the longest stretch before the game was finished with no new purchase, upgrade
level, discovery milestone, mystery or objective.

### One Trillion Grains

| Strategy | First upgrade | 5th upgrade | Wheelbarrow | Spade | First digger | First dredge drone | Longest wait* | All goals |
|---|---|---|---|---|---|---|---|---|
| cheapest | 50s | 4m 47s | 37m 32s | 18m 28s | 19m 49s | 1h 02m | 27m 05s | 1h 50m |
| productivity | 1m 11s | 7m 16s | 35m 12s | 25m 34s | 29m 53s | 51m 38s | 4m 13s | 1h 17m |
| roi | 1m 11s | 6m 38s | 31m 53s | 23m 56s | 24m 16s | 47m 55s | 6m 21s | 1h 11m |
| balanced | 1m 11s | 6m 38s | 38m 47s | 23m 56s | 23m 56s | 54m 53s | 5m 53s | 1h 21m |
| automation-first | 1m 11s | 6m 38s | 1h 01m | 23m 56s | 23m 56s | 1h 22m | 11m 32s | 1h 43m |
| exploration-first | 1m 40s | 19m 19s | 1h 11m | 43m 17s | 1h 03m | 2h 03m | 23m 23s | 2h 28m |

Milestones with the balanced strategy:

- 1h 11m: mystery, Five dots in a ring
- 1h 11m: mystery, Who built the spire?
- 1h 11m: mystery, A ship in the desert
- 1h 11m: mystery, The lens and the key
- 1h 13m: mystery, The cold hearth
- 1h 13m: victory, Understand the Sandwrights
- 1h 21m: victory, Deliver one trillion grains

### Orbital Janitor

| Strategy | First upgrade | 5th upgrade | Magnetic collector | PMV | First drone | Cutting laser | Cargo tug | Reclamation network | Longest wait* | All goals |
|---|---|---|---|---|---|---|---|---|---|---|
| cheapest | 2m 31s | 19m 11s | 19m 11s | 1h 05m | 38m 36s | 1h 25m | 2h 19m | 3h 46m | 14m 56s | 3h 46m |
| productivity | 4m 27s | 36m 06s | 36m 06s | 46m 52s | 55m 02s | 1h 40m | 1h 43m | 4h 19m | 52m 36s | 5h 11m |
| roi | 4m 27s | 32m 02s | 18m 54s | 58m 56s | 1h 06m | 1h 14m | 1h 38m | 3h 51m | 14m 38s | 4h 01m |
| balanced | 4m 27s | 37m 15s | 37m 15s | 48m 00s | 58m 01s | 1h 47m | 2h 24m | 3h 59m | 31m 07s | 4h 39m |
| automation-first | 4m 27s | 32m 02s | 18m 54s | 1h 41m | 41m 23s | 2h 25m | 4h 14m | 4h 02m | 17m 48s | 4h 27m |
| exploration-first | 2m 31s | 35m 13s | 35m 13s | 1h 00m | 1h 16m | 1h 24m | 1h 54m | 4h 07m | 21m 52s | 4h 18m |

Milestones with the balanced strategy:

- 2h 35m: mystery, The pulse
- 2h 49m: mystery, The impossible metal
- 3h 36m: victory, Clear 95% of the designated debris
- 3h 59m: victory, Build an autonomous reclamation network
- 4h 39m: mystery, The ring
- 4h 39m: victory, Investigate the ancient installation
- 4h 39m: victory, Resolve the mystery


## What the simulator changed

One Trillion Grains kept its original upgrade ladder and costs (each new tier costs a little more
than the original's: `round(cost × (1 + 0.09 × tier))`, to pay for the new automation branch).
The simulator confirmed it still reaches a trillion grains in about an hour to an hour and a half,
close to the original, and that the new archaeology fits inside that time rather than after it. One fix came from it:
the lens key could be dug out of reach before it was ever detected, a dead end; a `dig` stage now
passes once the material over its site is gone.

Orbital Janitor was balanced almost entirely with the simulator. In order:

1. **First trips took minutes for a few credits.** Debris was spread evenly through a 700 m
   shell, so a suit flying at 5 m/s spent most of its time travelling between pieces. Debris now
   comes in drifting patches of 5 to 10 pieces, the suit is faster, and the first two upgrades
   cost 12 and 20 credits. First upgrade: 2.5 to 4 minutes.
2. **The shuttle could never be bought.** It needed propellant, which only rocket stages
   carry, behind a layer that needed a cutting laser the bot had not bought because it was
   saving for the shuttle. Propellant is now drained without tools. Separately, raw materials
   delivered to the station's hold could not pay for research; costs are now paid from storage
   and holds together.
3. **Components never appeared.** Ten jobs of bulk sorting filled the queue and the components
   recipe never got a slot. Jobs of the same recipe now merge, several run in parallel (more with
   processing bays), they take turns, and higher-priority recipes run first. Components are made
   ten at a time.
4. **The trade contract sold what research needed.** Automatic selling now keeps the resource
   costs of available research, the next discovery interaction's cost and a working stock for
   multi-input recipes. The same "sell surplus" logic is a button in the market panel.
5. **Late money had nowhere to go, and the world could run dry.** Once the debris was gone,
   income stopped and the reclamation network was unaffordable. New debris now drifts in from
   collisions (it does not count toward the clean-up goal), late research costs were trimmed,
   and the exchange sells any priced material at three times its value so nothing is a dead end.
6. **The station starved for power.** A fleet delivering tonnes per minute queued hundreds of
   thousands of batches with 25 energy per second available; power cells for the final mystery
   took three hours. The late processing buildings now bring their own generators.
7. **Machines and the player chased the same objects.** The player would fly two kilometres to a
   cloud a drone had already emptied. Machines and the bot now skip objects someone else has
   claimed unless they are big enough to share, and prefer objects worth the trip (mass they can
   carry divided by distance). Completion dropped from 6 to 9 hours to about 4 to 5.
8. **Lost property paid more than salvage.** Find values scaled with cargo capacity without
   limit; they now have caps, and the collection-set reward too.

Things the numbers still show, and why they were left:

- The longest Orbital Janitor waits (15 to 40 minutes) come late, while saving components for the
  capstone machines. Income and the debris counter keep rising during them and the fleet visibly
  grows; the network is meant to be a big purchase.
- In One Trillion Grains the narrative goal used to finish 20 to 25 minutes after the trillionth
  grain when the bot did not go looking for the lens; now that it digs out found sites as it goes,
  the two goals land within about ten minutes of each other (except for the `cheapest` bot, which
ignores the story when it shops). The pyramid and furnace are
  optional and stay discoverable afterwards.

### Gold Fever

Gold Fever was balanced with the simulator from the first playable slice, and most of what it
found were not prices but holes in the loop:

1. **The bot dug forever in dust.** Material dumped back on the ground left vertices with a
   billionth of a kilogram of topsoil, and the bot scooped them one after another. Deposits now
   skip vertices that would get less than 2 % of the share, and extraction treats amounts below a
   millionth of the request as empty.
2. **Quartz had nowhere to go.** A player with a pickaxe but no stamp mill filled up with ore no
   building would take. The ore bin exists from the start (it stockpiles until the mill is
   built), and the mill takes small batches so a little ore is never stranded.
3. **Dumped rock buried the pit.** Overburden now lands a few metres behind the digger (and to the
   side of the line home for machines), never back in the hole.
4. **The story could stall.** Story sites stood on 40 to 60 degree slopes; they now sit on graded
   benches. The settlement is buried in clay, which a trowel cannot dig; the bot learned to buy
   the shovel first, and so did the hint text. The radar could not see the mother lode because it
   had no range stat. Every seed is now tested to have every site reachable.
5. **Surveys flattered the ground.** Averaging noisy samples of a log-normal grade overstated rich
   cells, so crews were sent to mediocre gravel. The survey now keeps a median estimate with a weak
   prior and forgets cells once they have been dug out.
6. **Knowledge was undervalued.** The income model saw instruments as worth nothing. The survey
   system now reports, through `rateFactor`, how much better the known ground is with a better
   instrument or a prospector, so strategies buy them at the right time.
7. **The first minutes were stingy.** The gravel nearest the camp was low grade under sand: a
   scripted player earned $1 a trip and needed two and a half minutes for the first upgrade. A
   bare, moderate bar now lies just below the camp, so the first pan pays about $6. A test plays
   those minutes at walking pace on four seeds.
8. **Rich ore nobody could break lured the diggers.** The survey's preference only discounted ore
   a digger's tools could not take, so twenty-five grams a kilo, discounted, still beat honest
   gravel: crews and the bot stripped rock off high-grade ore for an hour before anyone owned a
   rock drill. Unreachable gold is now worth nothing to the digger that cannot reach it.
9. **The bot hauled rock home.** Its allowance for tipping overburden at a pit was counted from
   leaving camp, so at a distant pit it was used up on the walk and the bot came back with
   minecarts of rock. It now counts from the first full load at the pit. Together with 8 this
   removed a two-hour slump in the automation-first and cheapest runs (income fell to a tenth
   between the end of the camp placers and the rock drill).
10. **Quartz was invisible to the bot.** It sampled the nearest unknown ground, which is always
    more river gravel, and never walked up the valley to the white outcrops a player can see from
    the trail. Once it owns a pick and a mill, visible quartz now ranks first among places to test,
    and so does ground at story sites it has opened.
11. **The bot lost the mother lode.** The survey forgets cells once they are dug out, so after the
    first pits in the chamber the bot only re-tested ground within 25 m of it, while the ore runs
    40 m out. The automation-first bot spent 79 minutes digging thin gravel with a fleet of
    thirty machines, finishing at 4 h 32 m. Re-testing out to 40 m brought it to just under 3 hours
    and cut the longest late waits of the `roi` and `productivity` runs from 42 and 50 minutes to
    22 and 27.
12. **The machine victory could become unaffordable.** On one seed the exploration-first bot mined
    1.78 of the valley's 1.96 tonnes of gold by two and a half hours, spent the money on extra
    excavator and ore-drill levels, and could never raise the $1.58 million for the integrated
    operation: the gold, and with it the income, was gone. The capstone now costs $910 thousand and
    there are three cheaper ore-drill levels instead of four, so the 22 technologies the industrial
    victory needs cost $2.2 million and everything in the tree, every repeatable level included,
    about $9.3 million. Each of the fifteen final runs below earned between $9.3 and $15.6 million
    from the valley, so a player who works it out can afford the machine victory whatever else they
    bought first. (Teaching the bot to
    save for whatever a victory names was tried and dropped: it starved the mine of the rock drill
    to buy machines early, and earned less than half as much in two hours.)

The bot's first gold and first sale (about a minute) are slower than a person's: it walks to
the wrecked claim first, and it pays fixed overheads at every stop. The scripted first-minutes
test, at walking pace with a few seconds for aiming and menus, gets gold at 11 s, a sale at 26 s
and the test pan at 59 s.

Results on the default seed (1849), every strategy, 6 simulated hours (`docs/sim-gold-fever.json`):

| Strategy | First gold | First sale | First upgrade | Pay dirt | Sluice | Wrecked claim | First miner | Pickaxe | Settlement | Mother lode | Economic | Narrative | Industrial | Longest wait | All victories |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cheapest | 1m 01s | 1m 51s | 1m 56s | 3m 12s | 19m 18s | 24s | 23m 15s | 32m 50s | 54m 23s | 3h 29m | 3h 37m | 3h 29m | 3h 42m | 24m 17s | 3h 42m |
| productivity | 1m 01s | 1m 51s | 1m 56s | 3m 24s | 33m 40s | 24s | 10m 49s | 45m 14s | 1h 16m | 1h 49m | 2h 43m | 2h 49m | 3h 05m | 26m 42s | 3h 05m |
| roi | 1m 01s | 1m 51s | 1m 56s | 3m 12s | 22m 27s | 24s | 10m 38s | 34m 51s | 1h 11m | 1h 33m | 2h 36m | 2h 47m | 2h 52m | 21m 58s | 2h 52m |
| balanced | 1m 01s | 1m 51s | 1m 56s | 3m 12s | 11m 29s | 24s | 15m 08s | 38m 10s | 1h 07m | 1h 35m | 2h 21m | 2h 15m | 2h 41m | 7m 48s | 2h 41m |
| automation-first | 1m 01s | 1m 51s | 1m 56s | 3m 21s | 38m 27s | 24s | 14m 45s | 56m 30s | 1h 03m | 1h 42m | 2h 33m | 2h 40m | 2h 46m | 15m 33s | 2h 46m |
| exploration-first | 1m 06s | 1m 57s | 2m 01s | 3m 35s | 24m 58s | 24s | 8m 08s | 41m 31s | 55m 25s | 1h 54m | 2h 33m | 2h 43m | 2h 47m | 9m 22s | 2h 47m |

The three main strategies on three more seeds (`node tools/simulate.mjs games/gold-fever --strategy
balanced,automation-first,exploration-first --seed N`):

| Strategy | First gold | First sale | First upgrade | Pay dirt | Sluice | Wrecked claim | First miner | Pickaxe | Settlement | Mother lode | Economic | Narrative | Industrial | Longest wait | All victories |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| balanced (seed 7) | 1m 00s | 1m 06s | 1m 47s | 2m 40s | 6m 24s | 24s | 10m 00s | 31m 07s | 35m 50s | 1h 34m | 2h 13m | 2h 13m | 2h 31m | 8m 44s | 2h 31m |
| automation-first (seed 7) | 1m 00s | 1m 06s | 1m 47s | 2m 40s | 23m 27s | 24s | 8m 24s | 27m 11s | 42m 14s | 1h 34m | 2h 09m | 2h 15m | 2h 25m | 14m 00s | 2h 25m |
| exploration-first (seed 7) | 1m 08s | 1m 14s | 2m 18s | 2m 37s | 17m 25s | 24s | 5m 52s | 22m 22s | 40m 55s | 1h 24m | 1h 54m | 3h 24m | 3h 40m | 1h 05m | 3h 40m |
| balanced (seed 2026) | 1m 01s | 1m 52s | 1m 56s | 8m 25s | 11m 12s | 26s | 24m 19s | 47m 14s | 1h 04m | 2h 04m | 2h 48m | 2h 42m | 3h 04m | 13m 22s | 3h 04m |
| automation-first (seed 2026) | 1m 01s | 1m 52s | 1m 56s | 8m 55s | 41m 55s | 26s | 16m 41s | 47m 22s | 1h 06m | 2h 07m | 2h 44m | 2h 54m | 3h 01m | 12m 20s | 3h 01m |
| exploration-first (seed 2026) | 1m 08s | 1m 58s | 2m 03s | 5m 21s | 35m 14s | 26s | 35m 14s | 1h 05m | 1h 07m | 2h 31m | 3h 02m | 3h 13m | 3h 26m | 12m 37s | 3h 26m |
| balanced (seed 31337) | 59s | 1m 48s | 1m 53s | 5m 52s | 7m 13s | 24s | 13m 40s | 33m 22s | 52m 05s | 1h 38m | 2h 12m | 2h 13m | 2h 34m | 13m 42s | 2h 34m |
| automation-first (seed 31337) | 59s | 1m 48s | 1m 53s | 4m 17s | 26m 28s | 24s | 12m 42s | 36m 51s | 57m 10s | 1h 41m | 2h 15m | 2h 20m | 2h 30m | 8m 37s | 2h 30m |
| exploration-first (seed 31337) | 1m 06s | 1m 57s | 2m 01s | 4m 06s | 22m 02s | 24s | 20m 26s | 38m 28s | 45m 47s | 1h 51m | 2h 11m | 2h 16m | 2h 40m | 13m 33s | 2h 40m |

Every run on every seed reaches all four victories, between 2 h 25 m and 3 h 42 m. Against the
design targets (the first three rows come from the scripted first-minutes test as well as the
bots; the rest are the range and median of the twelve balanced, automation-first and
exploration-first runs):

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

What the numbers say, and what was left alone:

- The bots' first minute is slow for the reasons above; the scripted player is inside every
  early target on every seed.
- The wrecked claim stands on the bank 70 m from camp and is found by anyone who walks past it,
  well before the 5–10 minute target. The first clue that has to be dug up, the map fragment,
  lands at 6 to 16 minutes, and the cabin it points to a minute or two later.
- The sluice box comes late (20–40 minutes) for strategies that spend on machines or
  instruments first; the balanced bot buys it at 6 to 11 minutes. That is the choice the tracks
  are meant to offer.
- In the first hour no bot waits longer than about 12 minutes without a purchase or a milestone.
  The longest late waits (10 to 27 minutes, once 65 for exploration-first on seed 7 after its other
  three victories) are saves for the machine capstones.

### Snowbound

Seed 1958, 6 simulated hours, every strategy finishes all four victories. Seeds 7 and 2026 land
within a quarter of an hour of these (balanced 2h 43m to 2h 52m; every other strategy except
`cheapest` 3h 02m to 3h 34m; `cheapest` 4h 32m to 4h 55m).

| Strategy | Wide pusher | Second road | Steel scoop | Snowblower | Ida's car | First plow crew | Pass signed | Longest wait* | All goals |
|---|---|---|---|---|---|---|---|---|---|
| cheapest | 1m 51s | 3m 27s | 21m 24s | 47m 33s | 26m 01s | 1h 20m | 4h 20m | 17m 09s | 4h 32m |
| productivity | 1m 51s | 1m 51s | 1h 26m | 2h 01m | 1h 33m | 2h 46m | 2h 39m | 25m 20s | 3h 21m |
| roi | 1m 51s | 3m 27s | 21m 17s | 1h 30m | 25m 54s | 2h 36m | 2h 26m | 9m 27s | 3h 10m |
| balanced | 1m 51s | 3m 27s | 16m 52s | 40m 53s | 19m 51s | 2h 15m | 2h 14m | 24m 22s | 2h 43m |
| automation-first | 1m 51s | 3m 27s | 21m 17s | 1h 30m | 25m 54s | 2h 35m | 2h 25m | 12m 30s | 3h 21m |
| exploration-first | 1m 51s | 1m 51s | 8m 08s | 1h 18m | 9m 29s | 2h 52m | 2h 32m | 20m 08s | 3h 34m |

Milestones with the balanced strategy: Ida's car 19m, the weather station 47m, Rotary No. 7 1h 02m,
the ring under the ice 1h 10m, the economic victory 2h 25m, the pass open 2h 40m, the engine
understood and both mysteries 2h 41m, the town open through a storm 2h 43m.

What the simulator found while Snowbound was balanced:

1. **Thrown snow landed on the next road.** At junctions the snow thrown off one road fell on
   another; at a berm whose stack was full of rounding slivers it fell back where it came from.
   Throws now look ring by ring for the nearest vertex off every road, land as loose snow, and a
   full stack is compacted before it refuses anything (a generic `Strata` fix).
2. **Snow thrown back on the buried car undid the digging.** Throws now also avoid discovery
   sites that are still being dug out.
3. **The pass paid a fortune once.** Contracts pay per kilogram removed, and the pass carries
   two hundred tonnes of old snow: at its first rate, opening it paid $1.9 M in ten minutes and
   bought the rest of the game. Rates are now much flatter (Main Street $0.09 a kilo, the pass
   $0.72) and the late roads pay more of their money by the minute while open.
4. **Packing locked out the shovel.** Deep road powder packed in minutes, faster than a plastic
   shovel could clear it. Packing is now slow and only above 12 cm.
5. **Main Street never opened.** The first road was 185 vertices long under 16 cm of snow, and
   the first storm came at 20 minutes: the bot first opened it after two hours. Main Street is
   now the four blocks of downtown under 10 cm, the early weather is lighter (and grows faster
   with time), and a road counts as open at 85 % clear.
6. **The story never started.** The bot only ever cleared roads, so it never dug out the car
   beside Main Street, and with plows on every road it stood at the garage. It now digs out a
   found site every fourth trip and drives the length of a road when there is nothing to clear.
   Story stages referred to flags that research sets; they now name the research itself, so the
   bot (and the goal list) can see what they wait for.
7. **Gateways looked worthless.** A plow that only lets you sign the ridge contract adds little
   capacity on its own, so ROI strategies waited an hour for it. Snowbound turns on the
   simulator's two-step lookahead (above).
8. **Machines with nothing to do.** `automation-first` bought every level of plow crew while the
   roads it could have signed waited. Snowbound sets `"automationFloor": 0.2`: a machine must
   return a fifth of the best purchase's return to jump the queue.

What the numbers say: the first upgrade comes before two minutes and the second road before
four on every strategy. Kids are hired at 8 to 18 minutes, but the first plow crew comes late
(1h 20m to 2h 50m): the bots prefer signing roads and better tools, which pay sooner. The longest
waits (9 to 25 minutes) are saves for the ridge and pass contracts and the rotary truck.

## Balancing a new game

1. Run `--strategy all` for a few hours.
2. Look at the first two upgrades (aim for under two minutes, then under five), the longest
   wait, the bottleneck list and anything under "Never bought".
3. A long wait "short of" a resource usually means that resource has one source that is gated
   or too slow; a long wait short of money means costs grow faster than income; "nothing the
   player could collect" means the world ran out or everything left needs a capability nobody has.
4. Change one thing, run again, compare.


## Grass Roots

The simulator uses the real mowing, regrowth, bagging, processing and contract rules. Its lawn
system hook travels between vertices and stops working a patch at cut height, rather than
spending an hour collecting tiny regrowth from an already-cut vertex. Purchase estimates include
contract pay as well as clipping sales. Neither hook grants currency or free equipment.

Default seed 1970, all six strategies, up to 24 simulated hours:

| Strategy | Gas mower | Second contract | Municipal park | Sports field | Economic victory |
|---|---|---|---|---|---|
| cheapest | 0h 2m | 0h 2m | 0h 52m | 3h 27m | 7h 43m |
| productivity | 0h 2m | 0h 4m | 3h 19m | 5h 18m | 9h 20m |
| roi | 0h 2m | 0h 4m | 3h 16m | 5h 16m | 9h 17m |
| balanced | 0h 2m | 0h 4m | 3h 54m | 8h 59m | 10h 54m |
| automation-first | 0h 2m | 0h 4m | 3h 36m | 10h 57m | 11h 49m |
| exploration-first | 0h 1m | 0h 4m | 3h 20m | 5h 19m | 9h 21m |

All runs reach the $50,000 contract-revenue victory and all five contracts. Tests also exercise
balanced play on seeds 7 and 2026, and continued cheapest-strategy play after victory until
five robot mowers and the industrial gang mower are owned. These are focused bot runs, not
human playtest measurements; the 7–12 hour economic ending remains a long-session pacing choice.
The optional five-robot fleet is later than the economic victory.

Full reports: [`sim-grass-roots.json`](sim-grass-roots.json). Reproduce with:

```sh
node tools/simulate.mjs games/grass-roots --strategy all --hours 24 --json docs/sim-grass-roots.json
node --test tests/grass-roots.test.mjs
```
