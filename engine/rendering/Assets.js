// Asset registry: turns asset ids into GPU meshes. An asset is either
//  * a procedural generator registered by a game extension: fn(meshBuilder, params, ctx)
//    - returns nothing  -> one mesh
//    - returns parts    -> [{ mb, emis?, alpha?, mode?, layer?, kind?, ...animation data }]
//  * a declarative composite in assets.json: { models: { id: { parts: [...] } }, materials: {...} }
// Meshes are cached per (id, params) and shared by every instance.

import { MB, buildComposite } from './Geometry.js';
import { mulberry32, hashString } from '../core/Random.js';

export class AssetLibrary {
  constructor(renderer, generators, defs = {}, ctx = {}) {
    this.r = renderer; this.gen = generators; this.models = defs.models || {}; this.materials = defs.materials || {};
    this.ctx = ctx; this.cache = new Map();
  }
  has(id) { return !!id && (this.gen.has(id) || id in this.models); }
  key(id, params) { return params ? id + '|' + JSON.stringify(params) : id; }
  // Build CPU-side parts (no GL). Used by mesh()/parts() and by tests.
  buildParts(id, params = null) {
    const mb = new MB(mulberry32(hashString(id)));
    let parts = null;
    if (this.gen.has(id)) parts = this.gen.get(id)(mb, params || {}, { ...this.ctx, materials: this.materials, assets: this });
    else if (this.models[id]) buildComposite(mb, this.models[id], this.materials, undefined, (sub, b, m) => this.inline(sub, b, m));
    else throw new Error(`Unknown asset "${id}"`);
    // a composite can describe how it is held: { viewmodel: { kind: 'tool', pos, rot } }
    if (!Array.isArray(parts)) parts = [{ mb, ...(this.models[id]?.viewmodel || {}) }];
    return parts;
  }
  // embed another composite model inside one (composite "asset" parts)
  inline(id, mb, parent) { if (this.models[id]) buildComposite(mb, this.models[id], this.materials, parent, (s, b, m) => this.inline(s, b, m)); }
  parts(id, params = null) {
    const k = this.key(id, params);
    if (!this.cache.has(k)) this.cache.set(k, this.buildParts(id, params).filter(p => p.mb && p.mb.count).map(p => ({ ...p, mesh: this.r.mesh(p.mb.data()), mb: undefined })));
    return this.cache.get(k);
  }
  mesh(id, params = null) { return this.parts(id, params)[0]?.mesh || null; }
  // draw every part of an asset with one model matrix
  draw(id, model, { params = null, emis = null, alpha = 1, mode = 0, hideLayersFrom = Infinity } = {}) {
    for (const p of this.parts(id, params)) {
      if ((p.layer ?? -1) >= hideLayersFrom) continue;
      const a = p.alpha ?? alpha, transparent = a < 1;
      if (transparent) this.r.transparent(true);
      this.r.draw(p.mesh, model, p.mode ?? mode, p.emis || emis || [0, 0, 0], a);
      if (transparent) this.r.transparent(false);
    }
  }
}
