# Fathomless: The Halcyon Expedition

Dive on the wreck, bring up what lies on the sand, clean it on the workbench, sell it by radio
and buy the gear that takes you further down.

This is **milestone 2**. There is no survey chart or sonar yet; see
[the plan](../../docs/FATHOMLESS-PLAN.md).

## The loop

- **Recover.** E picks up what you are over. Dark humps with pebbles round them are buried
  finds: hold the mouse button (FAN on touch) while looking at one.
- **Bring it home.** Your bag is limited and slows you. Climbing aboard stows it.
- **Process and sell.** B opens the gear, workbench and selling tabs.
- **Upgrade.** A better suit reaches the cargo spill at 42 m; cylinders buy time; a dredge
  clears sand faster; a lift bag raises the Petrel's bell.
- **Air.** Out of air, you wake on deck and your bag waits on the sea floor where you were.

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

Touch: stick, **UP**, **DOWN**, **USE**, **FAN**, **GEAR**, **LOG**.

## Files

The definitions are plain JSON. `extensions/models.js` builds the models and `extensions/ui.js` adds the gear key and readouts. The engine modules it
runs on are described in [docs/OCEAN.md](../../docs/OCEAN.md).
