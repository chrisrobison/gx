// Extension system "expedition": who the player is on the water. One person, one boat, five
// ways of moving (helm, deck, swim, walk, submersible) and the transitions between them. Controllers only
// write `intent` and call `interact()`/`jump()`; everything else happens here, headlessly.
//
// game.json systems.expedition: { "boat": { "position": [x, z], "yaw", "length", "beam",
//   "deck": height above the waterline, "helm": [x, z], "ladder": [x, z], "draft", "thrust" },
//   "diver": { "speed", "buoyancy" }, "walk": { "speed", "run" }, "assist": { ... } }
// The diver's limit is the player stat "depthRating"; a submersible, owned when "subDepth" is
// above zero, has its own limit and needs no air.

import { stepVessel, toWorld, toLocal, forwardOf, rightOf } from './Vessel.js';
import { stepDiver } from './Diver.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const EYE = 1.6, WADE = 1.25;

export class Expedition {
  constructor(engine, config = {}) {
    this.e = engine;
    const b = config.boat || {};
    this.spec = { position: [0, 0], yaw: 0, length: 11, beam: 4, deck: 0.75, helm: [0, -0.9], ladder: [0, 5.9], ...b };
    this.diverSpec = config.diver || {}; this.walkSpec = { speed: 3.2, run: 5.6, ...(config.walk || {}) };
    this.assist = { depthHold: true, currentAssist: true, ...(config.assist || {}) };
    this.intent = { forward: 0, strafe: 0, vertical: 0, boost: false, homing: false, dig: false, yaw: this.spec.yaw, pitch: 0 };
    this.mode = 'deck';
    this.boat = { x: this.spec.position[0], z: this.spec.position[1], yaw: this.spec.yaw, v: 0, throttle: 0, anchored: true, aground: false };
    this.local = [this.spec.helm[0], this.spec.helm[1] + 1.4];            // position on deck
    this.diver = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, touching: false, limited: false };
    this.walker = { x: 0, y: 0, z: 0 };
    this.craft = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, touching: false, limited: false };
    this.sync();
  }
  get sea() { return this.e.systems.sea; }
  get world() { return this.e.world; }
  newGame() { this.mode = 'helm'; this.local = [this.spec.helm[0], this.spec.helm[1]]; this.intent.yaw = this.boat.yaw; this.e.player.yaw = this.boat.yaw; this.sync(); }

  deckHeight(t = this.e.time) { return this.sea.height(this.boat.x, this.boat.z, t) + this.spec.deck; }
  ladder() { const [x, z] = toWorld(this.boat, ...this.spec.ladder); return [x, this.sea.height(x, z), z]; }
  // whoever is under water now: the diver, the submersible or nobody
  get body() { return this.mode === 'swim' ? this.diver : this.mode === 'sub' ? this.craft : null; }
  get under() { return this.body !== null; }
  depth() { const b = this.body; return b ? Math.max(0, this.sea.height(b.x, b.z) - b.y) : 0; }
  rating() { return this.e.stats.get(this.mode === 'sub' ? 'subDepth' : 'depthRating') || Infinity; }
  // the deck crane swings the submersible out from the port side
  atCrane() { const [lx, lz] = this.local; return (this.e.stats.get('subDepth') || 0) > 0 && lx < -this.spec.beam / 2 + 1.1 && Math.abs(lz - 2) < 1.6; }

  // feet (or, swimming, body) position, mirrored into engine.player for the rest of the engine
  sync() {
    const p = this.e.player.position;
    const b = this.body;
    if (b) { p[0] = b.x; p[1] = b.y; p[2] = b.z; }
    else if (this.mode === 'walk') { p[0] = this.walker.x; p[1] = this.walker.y; p[2] = this.walker.z; }
    else { const [x, z] = toWorld(this.boat, ...this.local); p[0] = x; p[1] = this.sea ? this.deckHeight() : this.spec.deck; p[2] = z; }
  }

  update(dt) {
    const i = this.intent, B = this.boat, t = this.e.time;
    const env = { sea: this.sea, world: this.world, t };
    // what is stowed aboard slows the boat a little; what the diver carries slows the diver more
    const stowed = Object.values(this.e.inventories.storage.serialize()).reduce((t, q) => t + q, 0);
    const power = (this.e.stats.get('boatPower') || 1) * (1 - 0.15 * Math.min(1, stowed / 300));
    stepVessel(B, this.mode === 'helm' ? { throttle: i.forward, turn: -i.strafe } : {}, dt, { ...env, spec: { ...this.spec, thrust: (this.spec.thrust ?? 4.2) * power } });
    if (this.mode === 'deck') {
      const f = forwardOf(i.yaw), r = rightOf(i.yaw), sp = this.walkSpec.speed * 0.8;
      const mx = f[0] * i.forward + r[0] * i.strafe, mz = f[1] * i.forward + r[1] * i.strafe;
      const [wx, wz] = toWorld(B, ...this.local);
      const [lx, lz] = toLocal(B, wx + mx * sp * dt, wz + mz * sp * dt);
      this.local = [clamp(lx, -this.spec.beam / 2 + 0.45, this.spec.beam / 2 - 0.45), clamp(lz, -this.spec.length / 2 + 1.2, this.spec.length / 2 - 0.4)];
    } else if (this.mode === 'sub') {
      const c = this.craft, load = this.e.inventories.carried.fillFraction();
      const spec = { speed: 4.6 * (1 - 0.2 * load), response: 1.4, buoyancy: 0, depthRating: this.rating() };
      let ctl = { ...i, ...this.assist, depthHold: true, currentAssist: true };
      if (i.homing) ctl = { ...ctl, ...this.homeward(c), boost: true };
      stepDiver(c, ctl, dt, { ...env, spec });
      this.ballast(c, i.homing ? 1 : i.vertical, spec.depthRating, dt);
    } else if (this.mode === 'swim') {
      const d = this.diver, load = this.e.inventories.carried.fillFraction();
      const speed = (this.diverSpec.speed ?? 2.6) * (this.e.stats.get('swimSpeed') || 1) * (1 - 0.35 * load);
      const spec = { ...this.diverSpec, speed, depthRating: this.e.stats.get('depthRating') || Infinity };
      let ctl = { ...i, ...this.assist };
      if (i.homing) ctl = { ...ctl, ...this.homeward(d), boost: true };   // swim back to the boat's ladder
      stepDiver(d, ctl, dt, { ...env, spec });
      const depth = this.sea.height(d.x, d.z, t) - d.y, floor = this.world.surfaceHeight(d.x, d.z);
      if (floor > -WADE && depth < 1.4) this.enterWalk(d.x, d.z);
    } else if (this.mode === 'walk') {
      const w = this.walker, f = forwardOf(i.yaw), r = rightOf(i.yaw);
      let mx = f[0] * i.forward + r[0] * i.strafe, mz = f[1] * i.forward + r[1] * i.strafe;
      const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
      const sp = i.boost ? this.walkSpec.run : this.walkSpec.speed;
      const nx = w.x + mx * sp * dt, nz = w.z + mz * sp * dt, h0 = this.world.surfaceHeight(w.x, w.z), h1 = this.world.surfaceHeight(nx, nz);
      if (h1 - h0 < sp * dt * 1.4 + 0.05) {
        const pos = [nx, Math.max(h1, -WADE) + 0.9, nz];
        this.world.collideSphere?.(pos, null, 0.35);
        w.x = pos[0]; w.z = pos[2];
      }
      w.y = this.world.surfaceHeight(w.x, w.z);
      if (w.y < -WADE - 0.05) this.enterSwim(w.x, this.sea.height(w.x, w.z, t) - 0.2, w.z);
    }
    this.sync();
    const d = this.depth();
    if (d > (this.e.counters['depth:max'] || 0)) this.e.counters['depth:max'] = d;
  }

  // In open water the submersible drops or sheds weight and travels far faster than it can
  // thrust, easing off well before the floor, the surface or the end of its rating.
  ballast(c, way, rating, dt) {
    if (!way) return;
    const surf = this.sea.height(c.x, c.z), floor = this.world.surfaceHeight(c.x, c.z);
    const room = way < 0 ? Math.min(c.y - floor, c.y - (surf - rating)) - 20 : surf - c.y - 20;
    if (!(room > 0)) return;
    const pos = [c.x, c.y + way * Math.min(45, room * 0.6) * dt, c.z];
    this.world.collideSphere?.(pos, null, 0.45);
    [c.x, c.y, c.z] = pos;
  }
  // steering toward the boat's ladder from wherever `d` is
  homeward(d) {
    const l = this.ladder(), dx = l[0] - d.x, dy = l[1] - 0.3 - d.y, dz = l[2] - d.z, h = Math.hypot(dx, dz);
    return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, h), forward: Math.min(1, Math.hypot(dx, dy, dz) / 2), strafe: 0, vertical: 0 };
  }
  enterSub() {
    const [x, z] = toWorld(this.boat, -this.spec.beam / 2 - 2.2, 2);
    Object.assign(this.craft, { x, z, y: this.sea.height(x, z) - 1.2, vx: 0, vy: 0, vz: 0, touching: false, limited: false });
    this.mode = 'sub'; this.e.count('subDives', 1); this.sync(); this.e.events.emit('expedition:mode', this.mode);
  }
  enterSwim(x, y, z, vx = 0, vz = 0) {
    Object.assign(this.diver, { x, y, z, vx, vy: 0, vz, touching: false, limited: false });
    this.mode = 'swim'; this.e.count('dives', 1); this.sync(); this.e.events.emit('expedition:mode', this.mode);
  }
  enterWalk(x, z) {
    Object.assign(this.walker, { x, z, y: this.world.surfaceHeight(x, z) });
    this.mode = 'walk'; this.sync(); this.e.events.emit('expedition:mode', this.mode);
  }
  enterDeck(local) { this.local = [...local]; this.mode = 'deck'; this.sync(); this.e.events.emit('expedition:mode', this.mode); }

  // a dry or wadeable spot beside the hull, if the boat is at a shore
  shorePoint() {
    const hb = this.spec.beam / 2 + 1.6, hl = this.spec.length / 2 + 1.6;
    for (const [lx, lz] of [[0, -hl], [0, -hl - 3], [-hb, -2], [hb, -2], [-hb, 2], [hb, 2], [-hb - 3, 0], [hb + 3, 0], [0, -hl - 6]]) {
      const [x, z] = toWorld(this.boat, lx, lz);
      if (this.world.surfaceHeight(x, z) > -WADE + 0.15) return [x, z];
    }
    return null;
  }

  // What E would do right now: { id, label } or null.
  action() {
    if (this.mode === 'helm') return { id: 'leave-helm', label: 'Drop anchor and leave the helm' };
    if (this.mode === 'deck') {
      const [lx, lz] = this.local;
      if (Math.hypot(lx - this.spec.helm[0], lz - this.spec.helm[1]) < 1.1) return { id: 'helm', label: 'Take the helm' };
      if (this.atCrane()) return { id: 'launch-sub', label: 'Board the submersible' };
      if (lz > this.spec.length / 2 - 1.6) return { id: 'dive', label: 'Dive in' };
      if (this.shorePoint()) return { id: 'ashore', label: 'Go ashore' };
      return null;
    }
    const l = this.ladder(), p = this.e.player.position;
    if (this.mode === 'sub') return Math.hypot(p[0] - this.boat.x, p[2] - this.boat.z) < this.spec.length / 2 + 6 && this.depth() < 4 ? { id: 'recover-sub', label: 'Hoist the submersible aboard' } : null;
    if (this.mode === 'swim' && Math.hypot(p[0] - l[0], p[2] - l[2]) < 3.6 && this.depth() < 2) return { id: 'board', label: 'Climb aboard' };
    if (this.mode === 'walk' && Math.hypot(p[0] - this.boat.x, p[2] - this.boat.z) < this.spec.length / 2 + 4) return { id: 'board', label: 'Board the boat' };
    return null;
  }
  interact() {
    const a = this.action(); if (!a) return false;
    if (a.id === 'helm') { this.local = [...this.spec.helm]; this.mode = 'helm'; this.boat.anchored = false; this.sync(); this.e.events.emit('expedition:mode', this.mode); }
    else if (a.id === 'leave-helm') { this.boat.anchored = true; this.boat.v = 0; this.enterDeck([this.spec.helm[0], this.spec.helm[1] + 0.7]); }
    else if (a.id === 'dive') { const [x, z] = toWorld(this.boat, 0, this.spec.length / 2 + 1.3); this.enterSwim(x, this.sea.height(x, z) - 0.3, z); }
    else if (a.id === 'ashore') { this.boat.anchored = true; this.boat.v = 0; this.enterWalk(...this.shorePoint()); this.e.count('landings', 1); }
    else if (a.id === 'board') this.enterDeck([0, this.spec.length / 2 - 1.2]);
    else if (a.id === 'launch-sub') { this.boat.anchored = true; this.boat.v = 0; this.enterSub(); }
    else if (a.id === 'recover-sub') this.enterDeck([-this.spec.beam / 2 + 0.7, 2]);
    return true;
  }
  // Space on deck: over the side, the way the player is facing
  jump() {
    if (this.mode !== 'deck') return false;
    const [lx, lz] = this.local, side = toLocal(this.boat, this.boat.x + forwardOf(this.intent.yaw)[0], this.boat.z + forwardOf(this.intent.yaw)[1]);
    let tx = lx, tz = lz;
    if (Math.abs(side[0]) > Math.abs(side[1])) tx = Math.sign(side[0]) * (this.spec.beam / 2 + 1.2); else tz = Math.sign(side[1]) * (this.spec.length / 2 + 1.2);
    const [x, z] = toWorld(this.boat, tx, tz);
    if (this.world.surfaceHeight(x, z) > -WADE) this.enterWalk(x, z);
    else this.enterSwim(x, this.sea.height(x, z) - 0.3, z, forwardOf(this.intent.yaw)[0], forwardOf(this.intent.yaw)[1]);
    return true;
  }

  serialize() {
    const r = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1000) / 1000 : v]));
    return { mode: this.mode, boat: r(this.boat), local: this.local.map(v => Math.round(v * 1000) / 1000), diver: r(this.diver), walker: r(this.walker), craft: r(this.craft), assist: { ...this.assist } };
  }
  restore(s) {
    if (!s) return;
    if (!['helm', 'deck', 'swim', 'walk', 'sub'].includes(s.mode)) throw new Error('Saved expedition is damaged');
    this.mode = s.mode; Object.assign(this.boat, s.boat); this.local = [...s.local];
    Object.assign(this.diver, s.diver); Object.assign(this.walker, s.walker); Object.assign(this.craft, s.craft); Object.assign(this.assist, s.assist);
    this.sync();
  }
}
