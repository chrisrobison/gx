// Worlds of objects adrift in open space.
import { FreeSpaceWorld } from './FreeSpaceWorld.js';

export function register(registries) { registries.worlds.register('free-space', FreeSpaceWorld); }
export const browser = () => import('./browser.js');
