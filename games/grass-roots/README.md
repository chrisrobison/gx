# Grass Roots: A Lawn Care Empire

The lawn-mowing game for GX. Start with a reel mower and one residential customer, then add
powered equipment, larger contracts, crews, autonomous mowers and products made from grass
clippings.

## Play loop

1. Walk to a bright green contracted lawn.
2. Hold the primary action to mow. The green surface drops toward the brown soil as it is cut.
3. Return to the yard when the clipping bag is full.
4. The yard turns clippings into compost; the garden center sells finished products.
5. Buy wider, faster mowers and sign larger lawns.
6. Hire crews and robots. Grass regrows, making finished lawns recurring work.

The custom `lawns` system owns regrowth, contract activation, coverage, pay, maintenance bonuses,
save state, target weighting and the contracts UI. The neighborhood remains a standard layered
heightfield, so extraction, inventory, processing, technology and automation all use GX's normal
engine paths.

## Development

```sh
node tools/validate.mjs games/grass-roots
node --test tests/grass-roots.test.mjs
node tools/simulate.mjs games/grass-roots --strategy all --hours 24
python3 -m http.server 8765
# http://localhost:8765/#grass-roots
```

The yard and Garden Center have models at their interaction points. The neighborhood includes
a greenhouse, compost bays, a paved depot, park pavilion, sports clubhouse, benches, planters
and goals. Solid buildings have collision footprints, kept outside contracted mowing areas.
Grass is represented by deformable green terrain; individual blades and mowing-direction
stripes remain future visual work.

The simulator moves on when a patch reaches cut height instead of repeatedly harvesting tiny
regrowth, and values contract income when choosing upgrades. On seed 1970, all six strategies
reach every contract and the $50,000 contract-income victory in roughly 7h43m–11h49m. These are
simulated focused-player times, not human playtest measurements. Tests also cover two additional
seeds and continued play to five robots and the industrial mower after the economic victory.
See [balance results](../../docs/BALANCE.md) and [full reports](../../docs/sim-grass-roots.json).

Run `npm run test:browser -- --game grass-roots` for desktop/touch launch, controls, save/reload,
recovery and landmark screenshots. Install browser tools as described in the root README.
