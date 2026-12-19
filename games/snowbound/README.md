# Snowbound: The Long Winter

Keep the roads of a mountain town open through worsening storms, earn council contracts,
and follow missing weather observer Ida's trail to the machine beneath the pass.

## Play loop

1. Clear the road under your first contract. The council pays for net snow removed and for time the road stays open.
2. Throw snow off the road, or switch to loading it for delivery to the depot. Throwing it back onto a road must be cleared again before it pays.
3. Buy stronger tools, sign more roads and hire crews. Packed snow, road ice, lake ice and firn require progressively better equipment.
4. Watch the forecast. Thaws leave ice; salt protects roads temporarily and costs money.
5. Investigate exposed discoveries, read the journal and follow the trail up the pass.

WASD moves, mouse looks, and holding the primary button clears snow. E uses a nearby facility,
J opens the journal, F switches throw/load modes, T salts the current road and G dumps a load.
Touch devices show corresponding buttons. Progress saves separately from the other GX games.

## Development

```sh
node tools/validate.mjs games/snowbound
node --test tests/snowbound.test.mjs
node tools/simulate.mjs games/snowbound --strategy all --hours 6
npm start
# http://localhost:8765/#snowbound
```

The town, weather, contracts, machines and UI are extensions of the shared layered terrain engine.
Tests cover snow conservation, contract accounting, tool requirements, salting, automation,
deterministic save restoration and completion with the balanced strategy.
See [the balance notes](../../docs/BALANCE.md) for simulator assumptions and measured progression.
