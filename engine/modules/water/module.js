// Flowing water over a heightfield.
import { Water } from './Water.js';

export function register(registries) { registries.systems.register('water', Water); }
export const browser = () => import('./browser.js');
