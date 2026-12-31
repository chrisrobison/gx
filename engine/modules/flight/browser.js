import { FlightController } from './FlightController.js';

export function install(registries) { registries.controllers.register('flight', FlightController); }
