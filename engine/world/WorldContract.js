// The world adapter contract. The economy, technology, discovery and automation systems talk to
// the world only through these methods, so a voxel, underwater or asteroid world can be added
// without touching them. Adapters are plain classes registered in registries.worlds.
//
// @typedef {[number, number, number]} Vec3
// @typedef {{ center: Vec3, radius: number }} Region
//
// @typedef {Object} ExtractionRequest
// @property {Vec3}   point        where the action lands (from raycast)
// @property {string} [entityId]   specific entity aimed at, if any
// @property {number} amount       maximum units this action may remove
// @property {number} radius       area of effect around point
// @property {{quantity:number, mass:number, volume:number}} limit  free cargo space; never exceeded
// @property {(stat:string)=>number} capabilities  e.g. capabilities('cuttingPower')
// @property {'player'|'agent'} actor
// @property {string[]} [resources] only these resource ids
//
// @typedef {Object} ExtractionResult
// @property {Object<string, number>} removed   resource id -> quantity actually removed
// @property {Array<{kind:'region', bounds:number[]}|{kind:'entity', id:string, fraction:number}>} affected
// @property {string[]} depleted   entities now empty
// @property {string[]} revealed   hidden entities/compartments that became visible
// @property {{entityId:string, requires:Object<string,number>}} [blocked]  material that needs a better tool
// @property {'empty'|'blocked'|'full'} [reason]
//
// deposit() returns what was put down, { resourceId: quantity }. getDiscoverableEntities(region)
// returns the discovery sites reaching into the region.

export const WORLD_METHODS = [
  // required by the specification
  'initialize', 'update', 'raycast', 'queryResources', 'extract', 'deposit', 'findEntities',
  'getRemainingResources', 'getDiscoverableEntities', 'serialize', 'restore', 'dispose',
  // used by the discovery, automation and collectible systems
  'placeDiscovery', 'sitePosition', 'siteExposure', 'findExtractionTarget', 'randomSpawnPoint', 'metric',
];

export function assertWorldAdapter(world) {
  const missing = WORLD_METHODS.filter(m => typeof world[m] !== 'function');
  if (missing.length) throw new Error(`World adapter ${world.constructor.name} is missing: ${missing.join(', ')}`);
  return true;
}
