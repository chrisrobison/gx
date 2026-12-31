import { GroundController } from './GroundController.js';

export function install(registries) { registries.controllers.register('ground', GroundController); }
