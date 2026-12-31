import { WaterSurface } from './WaterSurface.js';

// draws the water as a layer of the terrain view
export function install(registries) {
  registries.ui.register('water-surface', {
    install(game) { const water = game.engine.systems.water; if (water) game.view.layers.push(new WaterSurface(game.renderer, game.engine.world, water)); },
  });
}
