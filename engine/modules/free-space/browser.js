import { FreeSpaceView } from './FreeSpaceView.js';

export function install(registries) { registries.views.register('free-space', FreeSpaceView); }
