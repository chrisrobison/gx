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
node tools/simulate.mjs games/grass-roots --hours 2
python3 -m http.server 8765
# http://localhost:8765/#grass-roots
```

This first release concentrates on a complete residential-to-municipal progression. A later
visual pass can add GPU grass blades, recorded mowing direction for stripes, fences and flowerbed
obstacles without changing the economy or contract model.
