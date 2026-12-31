// Boats, diving, salvage and the sea itself.
import { OceanWorld } from './sim/OceanWorld.js';
import { Sea } from './sim/Sea.js';
import { Expedition } from './sim/Expedition.js';
import { Salvage } from './sim/Salvage.js';
import { Air } from './sim/Air.js';
import { Survey } from './sim/Survey.js';
import { Marine } from './sim/Marine.js';
import { Fleet } from './sim/Fleet.js';

export function register(registries) {
  registries.worlds.register('ocean', OceanWorld);
  registries.systems.register('sea', Sea);
  registries.systems.register('expedition', Expedition);
  registries.systems.register('salvage', Salvage);
  registries.systems.register('air', Air);
  registries.systems.register('chart', Survey);
  registries.systems.register('life', Marine);
  registries.systems.register('fleet', Fleet);
}
export const browser = () => import('./browser.js');
