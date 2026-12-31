// Terrain worlds: a deformable heightfield, optionally layered.
import { HeightfieldWorld } from './HeightfieldWorld.js';
import { noiseField } from './generators.js';

export function register(registries) {
  registries.worlds.register('heightfield', HeightfieldWorld);
  registries.generators.register('noise-field', noiseField);
}
export const browser = () => import('./browser.js');
