// Extension system "sea": time of day, weather and the water itself. Deterministic and
// headless; renderers only read it.
//
// game.json systems.sea: { "startHour": 8, "hoursPerMinute": 0.5, "weather": "fair",
//   "windBearing": 70, "swellBearing": 110, "blendSeconds": 80,
//   "presets": { id: { name, wind, swellH, swellT, chop, foam, cloud, next: [[id, weight]] } },
//   "hold": [min, max seconds], "current": CurrentField options }

import { WaveModel } from '../math/WaveSpectrum.js';
import { CurrentField } from '../world/CurrentField.js';
import { Random } from '../core/Random.js';

export const WEATHER = {                 // Adrift's presets
  calm: { name: 'Calm', wind: 3.5, swellH: 0.6, swellT: 11, chop: 0.7, foam: 0.5, cloud: 0.12, next: [['fair', 0.75], ['breezy', 0.25]] },
  fair: { name: 'Fair', wind: 7, swellH: 0.9, swellT: 12, chop: 0.9, foam: 0.8, cloud: 0.3, next: [['calm', 0.45], ['breezy', 0.55]] },
  breezy: { name: 'Fresh breeze', wind: 10.5, swellH: 1.2, swellT: 12, chop: 1.0, foam: 1.0, cloud: 0.45, next: [['fair', 0.7], ['squall', 0.3]] },
  squall: { name: 'Squall', wind: 13, swellH: 1.4, swellT: 12, chop: 1.1, foam: 1.2, cloud: 0.9, next: [['breezy', 0.6], ['fair', 0.4]] },
  storm: { name: 'Storm', wind: 21, swellH: 2.4, swellT: 13, chop: 1.25, foam: 1.6, cloud: 1.0, next: [['squall', 1]] },
};
// compass bearing (0 = north, 90 = east) -> direction angle in the x/z plane.
// Wind and swell bearings are where they come from, so their waves travel the opposite way.
export const angleOfBearing = b => { const r = b * Math.PI / 180; return Math.atan2(-Math.cos(r), Math.sin(r)); };

export class Sea {
  constructor(engine, config = {}) {
    this.e = engine;
    this.cfg = { startHour: 8, hoursPerMinute: 0.5, weather: 'fair', windBearing: 70, swellBearing: 110, blendSeconds: 80, hold: [180, 420], ...config };
    this.presets = { ...WEATHER, ...(config.presets || {}) };
    this.rng = new Random(engine.seed).fork('weather');
    this.current = new CurrentField({ seed: engine.seed, ...(this.cfg.current || {}) });
    this.waves = new WaveModel({ count: this.cfg.waveModes ?? 96 });
    this.apply({ cur: this.cfg.weather, prev: null, mix: 1, until: this.cfg.hold[0], windB: this.cfg.windBearing });
  }
  preset(id) { const p = this.presets[id]; if (!p) throw new Error(`Unknown weather "${id}"`); return p; }
  spectrum(id, windB) { const p = this.preset(id); return { wind: p.wind, windTh: angleOfBearing(windB + 180), swellH: p.swellH, swellT: p.swellT, swellTh: angleOfBearing(this.cfg.swellBearing + 180) }; }
  apply(s) {
    this.state = { ...s }; this.job = null;
    if (s.prev && s.mix < 1) { this.waves.set(this.spectrum(s.prev, s.prevB ?? s.windB)); this.waves.blendTo(this.spectrum(s.cur, s.windB)); this.waves.setMix(s.mix); }
    else this.waves.set(this.spectrum(s.cur, s.windB));
  }
  // change the weather (also usable from effects and tests)
  change(id) {
    const s = this.state;
    s.prev = s.cur; s.prevB = s.windB; s.cur = id; s.mix = 0;
    s.windB = (s.windB + (this.rng.float() - 0.5) * 60 + 360) % 360;
    // the old sea is already loaded; work out the new one over the next few ticks
    if (this.waves.b) { this.waves.setMix(1); }
    this.job = this.waves.prepare(this.spectrum(s.cur, s.windB));
    this.e.events.emit('sea:weather', { from: s.prev, to: id });
  }
  update(dt) {
    const s = this.state;
    if (this.job) { if (this.job()) this.job = null; return; }
    if (s.mix < 1) { s.mix = Math.min(1, s.mix + dt / this.cfg.blendSeconds); this.waves.setMix(s.mix); if (s.mix >= 1) s.prev = null; return; }
    if (this.e.time < s.until) return;
    s.until = this.e.time + this.rng.range(...this.cfg.hold);
    const next = this.preset(s.cur).next || [];
    let r = this.rng.float() * next.reduce((a, [, w]) => a + w, 0);
    for (const [id, w] of next) if ((r -= w) <= 0) { this.change(id); break; }
  }
  hour(t = this.e.time) { return (this.cfg.startHour + t / 60 * this.cfg.hoursPerMinute) % 24; }
  // blended weather values for presentation
  look() {
    const s = this.state, b = this.preset(s.cur), a = s.prev ? this.preset(s.prev) : b, t = s.mix;
    const l = k => (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * t;
    return { wind: l('wind'), chop: l('chop'), foam: l('foam'), cloud: l('cloud'), name: b.name };
  }
  damping(x, z) { return this.e.world.bathymetry.waveDamping(x, z); }
  height(x, z, t = this.e.time) { return this.waves.height(x, z, t, this.damping(x, z)); }
  // total water velocity (wave orbits + current) at a point below the surface
  flow(x, depth, z, t = this.e.time, out = [0, 0, 0]) {
    this.waves.orbitalVelocity(x, depth, z, t, this.damping(x, z), out);
    const c = this.current.at(x, depth, z);
    out[0] += c[0]; out[2] += c[2];
    return out;
  }
  serialize() { return { ...this.state, rng: this.rng.state }; }
  restore(s) {
    if (!s) return;
    const { rng, ...state } = s;
    this.apply(state); if (rng != null) this.rng.state = rng;
  }
}
