import { HeightfieldView } from './HeightfieldView.js';

export function install(registries) { registries.views.register('heightfield', HeightfieldView); }
