// Extension system "air": the diver's gas supply, kept in the engine gauge "air" so the HUD
// shows it. It drains under water, faster when deep or working hard, and refills at the
// surface. Running out is a setback, not a death: you wake on deck and your load stays where
// you were.
//
// game.json player.gauges: [ { "id": "air", "label": "Air", "max": "airSupply" } ]
// game.json systems.air: { "free"?: depth without drain, "refill"?: seconds to full }

export class Air {
  constructor(engine, config = {}) { this.e = engine; this.cfg = { free: 1.2, refill: 4, ...config }; }
  rate(depth, boost) { return depth <= this.cfg.free ? 0 : (1 + depth / 30) * (boost ? 1.4 : 1); }
  update(dt) {
    const e = this.e, x = e.systems.expedition, gauge = e.gaugeDefs.find(g => g.id === 'air');
    if (!gauge) return;
    const max = e.gaugeMax(gauge);
    let v = Math.min(max, e.gauges.air ?? max);
    const depth = x.mode === 'sub' ? 0 : x.depth(), moving = x.intent.forward || x.intent.strafe || x.intent.vertical;
    const rate = this.rate(depth, x.intent.boost && moving);
    if (rate > 0) v -= dt * rate; else v = Math.min(max, v + max / this.cfg.refill * dt);
    if (v <= 0) { this.blackout(); v = max; }
    e.gauges.air = v;
  }
  blackout() {
    const e = this.e, x = e.systems.expedition, bag = e.systems.salvage?.drop(x.diver.x, x.diver.z);
    x.enterDeck([0, x.spec.length / 2 - 1.2]);
    e.count('rescues', 1);
    e.events.emit('notify', { title: 'Out of air', text: bag ? 'You were hauled aboard. Your bag is still down there.' : 'You were hauled aboard.', kind: 'warn' });
  }
}
