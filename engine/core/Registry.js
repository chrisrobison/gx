// Named registries are the extension points of the engine. Game extension modules
// (games/<id>/extensions/*.js) receive these and register their own implementations.
export class Registry {
  constructor(kind) { this.kind = kind; this.map = new Map(); }
  register(id, impl) {
    if (this.map.has(id)) throw new Error(`${this.kind} "${id}" is already registered`);
    this.map.set(id, impl); return impl;
  }
  has(id) { return this.map.has(id); }
  get(id) {
    const v = this.map.get(id);
    if (v === undefined) throw new Error(`Unknown ${this.kind} "${id}". Registered: ${[...this.map.keys()].join(', ') || '(none)'}`);
    return v;
  }
  ids() { return [...this.map.keys()]; }
}

export function createRegistries() {
  return {
    worlds: new Registry('world adapter'),          // id -> class implementing the world contract
    generators: new Registry('world generator'),    // id -> generator object used by a world adapter
    conditions: new Registry('condition type'),     // key -> (cond, engine) => boolean
    effects: new Registry('effect type'),           // type -> { apply(effect, engine, source), persistent, describe }
    assets: new Registry('asset generator'),        // id -> (meshBuilder, params, ctx) => void  (presentation only)
    behaviors: new Registry('behavior'),            // agent behaviour id -> { step(agent, type, dt, automation) }
    systems: new Registry('system'),                // id -> class(engine, config): update(dt), serialize(), restore(s); simulation only
    ui: new Registry('ui plugin'),                  // id -> { install(game) }: panels, actions, map layers, HUD lines (presentation only)
    controllers: new Registry('controller'),        // id -> controller class (presentation only)
    renderers: new Registry('renderer'),            // presentation.renderer id -> (canvas, presentation) => Renderer (presentation only)
    views: new Registry('world view'),              // adapter id -> view class (presentation only)
  };
}
