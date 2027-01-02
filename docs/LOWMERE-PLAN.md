# Lowmere (working title): plan

A game about draining a drowned valley. You start with a bucket, buy a shovel, and end up moving
whole lakes. What comes up out of the water tells you why it was put there.

Status: milestones 0 and 1 are built and playable (`games/lowmere/`).

## The loop

1. **Fill** the bucket wherever there is water. The water really leaves the simulation.
2. **Carry** it to the buyer and get paid by the litre.
3. **Buy** a shovel. Now you can cut a channel and let gravity do the carrying.
4. **Drain** a parcel. The estate pays for every cubic metre that leaves it, plus a bonus when it
   is dry.
5. **Search** the exposed ground, then take the next parcel, which is higher, deeper or harder.

The first lesson is the key one: a puddle beside the start takes a few hundred buckets, or one
short ditch. The player bails about fifteen, buys the shovel, cuts the ditch and watches it empty.

## The one puzzle

Water only goes downhill, so every parcel needs somewhere lower to send it. Each parcel asks a
slightly different question:

| Parcel | The problem | What solves it |
|---|---|---|
| 1. Home puddle | none | a short ditch |
| 2. Sheep meadow | the outfall is further off | a longer ditch, following the contours |
| 3. The orchard | a ridge in the way | a deep cut through clay, or a siphon |
| 4. Mill pond | a stream keeps refilling it | divert or dam the stream first, using your spoil |
| 5. The village | lower than everything around it | pumps |
| 6. The churchyard | refills from below at night | the mystery |

A surveying level shows heights and where water would run from a given spot, so routes are
planned and not guessed. Spoil lands beside the trench, or you carry it off and build with it.
Breaking the wrong bank floods work you have done. That costs time, never the game.

## Progression

| Stage | Tools | What changes |
|---|---|---|
| Hands | bucket, bigger bucket, yoke | carrying water for pay |
| Spade work | shovel, surveying level, pick (clay), mattock (roots) | ditches |
| Haulage | wheelbarrow, boots and waders | dams from spoil, working in deeper water |
| Water machines | siphon hose, hand pump, wind pump | water goes uphill |
| Crews | hired diggers on a marked line, steam excavator, sluice gates | several parcels at once |
| Last | a charge, or the key to the old sluice | the finale |

For scale: a shovelful is about 0.05 m³, so a first ditch (10 m long) is about 90 scoops, or a
minute and a half. A 40 m channel is about eight minutes by hand, which is when crews start to
look good. All of these figures are starting guesses for the simulator.

## The mystery: Lowmere

**What you are told.** The Water Board drowned the village of Lowmere in 1931 for a reservoir
that was never used. The estate that owns it now wants the land back. A separate buyer takes your
buckets: a slot in the wall of the old pump house, coins in a tray, nobody seen.

**What is true.** The Board did not drown Lowmere. The villagers did, to hold something shut
under the church. The water is the lock. The buyer is what is on the other side, paying to have
it removed.

**How it comes out**, each step uncovered by the water level actually dropping:

| Layer | Found | What it suggests |
|---|---|---|
| 1 | a boundary post dated before the reservoir was planned, scratched "do not let it go down" | someone expected draining |
| 2 | orchard trees ringed with iron, a child's slate with a flood drill on it | they rehearsed flooding |
| 3 | the sluice wheel, its handle removed from the *inside* of the valley | they opened it themselves |
| 4 | houses with packed trunks still in them; the parish book | they left on a chosen night, not by Board order |
| 5 | the Board's file: no reservoir was ever ordered | the official story was written afterwards |
| 6 | the church door, sealed from outside; coins in the gap, the same as the ones you are paid | you know who the buyer is |

**Ending, a choice.** Open the door, or use everything you have learned about channels to flood
the church again. Flooding is the last and largest water puzzle, and it undoes part of your own
work.

Two things keep it slow: the water level is what reveals things, so it cannot be rushed, and early
finds only make sense after later ones (the engine's journal connections already do this).

## Building it on GX

Modules: `heightfield`, `ground`, `water`, `contracts`. A map of 201×201 at 1.5 m is 300 m
square; the water costs about 0.7 ms per tick there, ten ticks a second.

Already there: flowing water over live terrain, digging and dumping, layered soil with tool
requirements, mass-balance contracts, discoveries, journal, crews, saves.

Needed:

| Change | Why | Size |
|---|---|---|
| Take water from a point and put it back, conserved | buckets, pumps, siphons; there is no such call today | small |
| Make the soak rate a setting | films under 12 cm now vanish at about 9 cm a minute, which would drain parcels for free | small |
| Rain, seasons and silting ditches | drained land refills when its ditch stops carrying water | medium |
| Contracts measured in water | `ContractBook` weighs ground; it needs to weigh water over a parcel | small to medium |
| A "water below this level" condition | to reveal finds | small |
| Trench-friendly digging and spoil | the current scoop is round; ditches need to feel clean | medium, needs playtesting |
| Surveying level overlay | planning routes | medium |
| Map generator | parcels, ridges, stream, village | the largest piece of work |
| Simulator support | the bot cannot design a ditch; the map has to supply candidate routes | medium |

## Risks

- **Do ditches feel good?** At 1.5 m a cell, the narrowest ditch is about two cells wide and water
  moves only north, south, east and west between points, so a diagonal ditch must be wide enough
  to connect. This decides the whole game, so it is tested first.
- **Buckets get dull.** Keep that stage under five minutes.
- **Waiting for water to drain.** A parcel should empty while you do something else, never while
  you watch a bar.
- **Softlocks.** A badly dug map must always be repairable: spoil can fill any trench.

## Milestones

0. **Ditch prototype.** One puddle, a slope, a shovel. Dig, watch it drain. Decide cell size.
1. **First ten minutes.** Bucket, buyer, shovel, parcels 1 and 2, first find.
2. **Real puzzles.** Parcels 3 and 4, soil layers, spoil dams, surveying level, rain and silting.
3. **Machines.** Siphon, pumps, crews, parcel 5.
4. **The church.** Parcel 6, both endings, balance.

## Decided

- The premise stands.
- After the church choice the game carries on, and the player is told they have finished.
- Rain and seasons refill drained land wherever its ditches have silted up or no longer carry
  water away. A ditch that still runs keeps its parcel dry, so upkeep is part of the game.
- Desktop first. Controls and interface are built so that touch can follow without rework.
- Springs (from playing the first slice): each parcel is fed from below. A ditch holds the water
  down, and a cap, set with better tools, finishes the parcel. The spring basin stays a place to
  fill the bucket until then.
- The ground grid is 0.75 m, not 1.5 m, so a hand shovel takes a small bite. The terrain mesh
  indexes at most 65,536 points, about 190 m square at that spacing; the full map needs that limit
  lifted first.
