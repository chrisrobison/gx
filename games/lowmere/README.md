# Lowmere

The village of Lowmere was drowned in 1931. You have a bucket. Somebody pays for what you carry
away.

This is the first playable slice (milestones 0 and 1 of [the plan](../../docs/LOWMERE-PLAN.md)):
the bucket, the buyer, the shovel, two parcels and the first two finds. Run the game and open
`#lowmere`.

## The loop

1. Look into water and hold the button to fill the bucket.
2. Carry it to the old pump house. Coins arrive in the tray.
3. Buy a shovel at the shed (**E**). About five trips pay for it.
4. Water runs downhill. Cut a ditch from the standing water to the main drain, south of it.
5. The estate pays for every litre that leaves a parcel. Once the water is down it offers the next.
6. A spring still feeds the ground, so the ditch only holds the water down. Its basin stays full,
   and you can keep bailing from it.
7. Buy a drainer's spade and a spring cap, and dig the spring head out 40 cm. The cap drops in, the
   parcel is dry for good and the estate pays its fee.
8. Search what the water leaves behind.

The shovel takes the highest ground within reach first, so working along a line gives a trench
with a level floor. A hand shovel takes a small bite; the drainer's spade and the navvy's shovel
take wider, deeper ones. Dug earth shows dark and spoil pale. A wider or deeper ditch drains
faster.

## Controls

| Keys | |
|---|---|
| W A S D, mouse | walk and look |
| Mouse button | fill the bucket, or dig |
| Q | swap bucket and shovel |
| F | throw spoil to the other side |
| E | shed, or look closer at a find |
| J | journal |

Touch: stick, **USE IT**, **TOOL**, **SIDE**, **USE**, **LOG**.

## Files

`extensions/valley.js` is the ground and water; `extensions/drainage.js` holds the two rules
(what is in your hands, and pay by the litre drained,
with the spring caps). The other definitions are plain JSON.
Each parcel in `game.json` carries a `ditch` line, which the economy simulator digs.

```sh
node --test tests/lowmere.test.mjs
node tools/simulate.mjs games/lowmere --hours 0.5
```

## Not built yet

Rain and ditches silting up, clay and other soil layers, a proper surveying level, parcels 3 to 6,
siphons, pumps, crews, the church and both endings. Touch buttons are wired but have not been
tried on a phone.
