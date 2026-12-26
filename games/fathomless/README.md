# Fathomless: The Halcyon Expedition

Dive on the wreck, bring up what lies on the sand, clean it on the workbench, sell it by radio
and buy the gear that takes you further down.

All five milestones of [the plan](../../docs/FATHOMLESS-PLAN.md) are in. The expedition runs from the
Petrel to the Halcyon Star (96 m), the vents (1,320 m) and the Sounding (3,400 m).

## The loop

- **Recover.** E picks up what you are over. Dark humps with pebbles round them are buried
  finds: hold the mouse button (FAN on touch) while looking at one.
- **Bring it home.** Your bag is limited and slows you. Climbing aboard stows it.
- **Process and sell.** B opens the gear, workbench and selling tabs.
- **Upgrade.** A better suit reaches the cargo spill at 42 m; cylinders buy time; a dredge
  clears sand faster; a lift bag raises the Petrel's bell.
- **Air.** Out of air, you wake on deck and your bag waits on the sea floor where you were.

## Surveying

The chart (**K**) starts blank apart from the coasts. The lead line sounds under the boat; an echo
sounder maps a strip; side-scan sonar also shows what lies on the bottom. Contacts have finds
around them. The harbour office pays for areas charted, and every 140 new cells make a chart sheet
to sell. Click the chart to mark a course and press **G** at the helm to steer for it. A metal
detector pings near buried finds.

## Going deeper

A submersible boards at the port rail. It needs no air, its arm lifts heavy things, and holding
**C** or **Space** in open water drops or sheds ballast to travel fast. Three hulls rate it to 450,
1,600 and 4,200 m. **P** photographs an animal; the field guide pays for each new kind.

## Crew and robots

**N** hires divers, buys recovery robots, survey drones and a support ship, and sends them to work
round the boat or your mark on the chart. They recover the same finds and chart the same sea that
you do. Heavy robots (or the abyssal hull) are needed for the last four stones.

## Controls

| Keys | |
|---|---|
| W A S D | sail, swim, walk |
| E | use: leave or take the helm, dive, board, land |
| Space / C | rise or jump overboard / dive |
| Shift | faster |
| Mouse button | fan sand away |
| B | gear, workbench, selling |
| L, R | lamp, swim home to the boat |
| F, V | depth hold, current assist |
| J | logbook |
| K | chart |
| G | steer for the marked course |
| N | crew and robots |
| P | photograph an animal |

Touch: stick, **UP**, **DOWN**, **USE**, **FAN**, **GEAR**, **LOG**.

## Files

The definitions are plain JSON. `extensions/models.js` builds the models and `extensions/ui.js` adds the gear key and readouts. The engine modules it
runs on are described in [docs/OCEAN.md](../../docs/OCEAN.md).
