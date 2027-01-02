// Lowmere's two rules. `hands`: what you are holding, filling the bucket, throwing spoil clear and
// selling water at the pump house. `parcels`: the estate pays for water that leaves each parcel.
import { ContractBook } from '../../../engine/modules/contracts/ContractBook.js';
import { esc } from '../../../engine/core/esc.js';
import { HOLLOWS, drainFloor } from './valley.js';

const LITRES = 1000;          // litres in a cubic metre
const DRY = 0.04;             // metres of water that no longer counts
const distance = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

export class Hands {
  constructor(engine, config) {
    this.e = engine; this.cfg = config; this.tool = 'pail'; this.side = 1;
    engine.hooks.primary = target => (this.tool === 'pail' ? this.fill(target) : null);
    engine.events.on('world:extracted', ({ actor, point, removed }) => { if (actor === 'player' && removed.soil > 0) this.throwSpoil(point, removed.soil); });
  }
  newGame() { this.tool = 'pail'; this.side = 1; }
  hasSpade() { return !!this.e.equipment.equipped('spade'); }
  setTool(tool) { this.tool = tool === 'spade' && this.hasSpade() ? 'spade' : 'pail'; this.e.events.emit('hands:changed', this.tool); return this.tool; }
  swap() { return this.setTool(this.tool === 'pail' ? 'spade' : 'pail'); }
  room() { return this.e.inventories.carried.room('water'); }
  fill(target) {
    const none = reason => ({ removed: {}, total: 0, reason });
    const room = this.room();
    if (!(room > 0.01)) return none('full');
    const w = this.e.world, [x, , z] = target.point, W = this.e.systems.water;
    if (!W.cellsNear(x, z, 1.2).some(c => W.d[c] > DRY / 2 && !w.isEdge(c))) return none('empty');
    const got = W.take(x, z, room / LITRES, 1.2) * LITRES;
    if (!(got > 0.01)) return none('empty');
    this.e.inventories.carried.add('water', got);
    this.e.count('bailed', got);
    return { removed: { water: got }, total: got };
  }
  // the spoil lands in a low heap a few metres to one side of where it was dug
  throwSpoil(point, amount) {
    const e = this.e, w = e.world, W = e.systems.water, yaw = e.player.yaw, taken = e.inventories.carried.remove('soil', amount);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw), reach = this.cfg.throwDistance ?? 3;
    let side = this.side;
    if (W.depthAt(point[0] + rx * reach * side, point[2] + rz * reach * side) > 0.1 && W.depthAt(point[0] - rx * reach * side, point[2] - rz * reach * side) <= 0.1) side = -side;
    let left = taken;
    for (let out = reach; left > 1e-9 && out < reach + 8; out += w.CELL) {
      for (const along of [0, -w.CELL, w.CELL]) {
        const x = point[0] + rx * out * side - rz * along, z = point[2] + rz * out * side + rx * along;
        left -= w.depositAt(w.vertexAt(x, z), { soil: Math.min(left, taken / 3) }).soil || 0;
      }
    }
    // nowhere to put it (the edge of the map): it goes back where it came from
    if (left > 1e-9) w.depositAt(w.vertexAt(point[0], point[2]), { soil: left });
  }
  update() {
    const e = this.e, water = e.inventories.carried.amount('water');
    if (!(water > 0)) return;
    const f = e.processing.facility(this.cfg.buyer);
    if (distance(e.player.position, f.def.position) <= f.def.radius) e.processing.sell(this.cfg.buyer, 'water', water, e.inventories.carried);
  }
  serialize() { return { tool: this.tool, side: this.side }; }
  restore(s) { this.tool = s?.tool === 'spade' ? 'spade' : 'pail'; this.side = s?.side === -1 ? -1 : 1; }

  // how the economy simulator plays this: bail until it owns a spade, then dig each parcel's ditch
  get simulator() {
    const self = this;
    return {
      trip(sim) {
        const e = self.e, P = e.systems.parcels;
        const parcel = P.list.find(c => c.active && !e.flags['drained:' + c.id]);
        const bail = () => {
          self.setTool('pail');
          // the home puddle, or once that is gone whichever spring basin still runs
          const from = P.list.find(c => c.active && !c.capped);
          const s = from ? HOLLOWS[from.id].spring : HOLLOWS.home;
          sim.travel(sim.surface([s.x, 0, s.z - 2]));
          e.playerExtract({ point: [s.x, 0, s.z] }); sim.advance(e.actionInterval());
          sim.travel(sim.surface(e.processing.facility(self.cfg.buyer).def.position)); sim.advance(1);
          return true;
        };
        if (!self.hasSpade()) return bail();
        if (!parcel) return undefined;
        const held = e.flags['held:' + parcel.id], cap = e.flags['cap:' + parcel.id];
        if (held && !cap) return bail();                      // earn the price of a cap
        self.setTool('spade');
        const next = () => (held ? P.headCut(parcel) : self.nextCut(parcel)), until = e.time + 60;
        const first = next();
        if (!first) { sim.advance(20); return true; }          // the ditch is cut: let it run
        sim.travel(sim.surface(first.point));
        for (let cut = first; cut && e.time < until; cut = next()) {
          if (distance(e.player.position, cut.point) > 3) sim.travel(sim.surface(cut.point));
          e.player.yaw = cut.yaw;
          if (!(e.playerExtract({ point: cut.point }).total > 0)) break;
          sim.advance(e.actionInterval() / sim.A.actionEfficiency);
        }
        return true;
      },
      income(sim, { node }) {
        const e = self.e, price = e.processing.price(self.cfg.buyer, 'water');
        const pails = e.stats.get('capacity') * price / 8;
        if (node?.id?.startsWith('cap-')) return pails + 100;   // nothing else finishes a parcel
        return pails + (self.hasSpade() || node?.id === 'spade-shovel' ? e.stats.get('extractionAmount') / 100 + 1 : 0);
      },
      report() { return { parcels: self.e.systems.parcels.list.map(c => ({ id: c.id, dry: Math.round(c.clear * 100), paid: Math.round(c.paid) })) }; },
    };
  }
  // the next point of a parcel's surveyed ditch line that is still above grade
  nextCut(parcel) {
    const w = this.e.world, line = parcel.def.ditch;
    const [ax, az] = line[0], [bx, bz] = line[line.length - 1], len = Math.hypot(bx - ax, bz - az);
    const from = w.originalHeight(HOLLOWS[parcel.id].x, HOLLOWS[parcel.id].z) - 0.05, to = drainFloor() + 0.25;
    for (let s = 0; s <= len; s += 0.75) {
      const t = s / len, i = w.vertexAt(ax + (bx - ax) * t, az + (bz - az) * t);
      const x = -w.HALF + (i % w.N) * w.CELL, z = -w.HALF + ((i / w.N) | 0) * w.CELL;
      if (w.H[i] > from + (to - from) * t + 0.05) return { point: [x, w.H[i], z], yaw: Math.atan2(-(bx - ax), -(bz - az)) };
    }
    return null;
  }
}

export class Parcels extends ContractBook {
  constructor(engine, config) {
    super(engine, config);
    this.W = engine.systems.water;
    for (const def of config.parcels) {
      const h = HOLLOWS[def.id];
      this.claim(def, (x, z) => Math.hypot((x - h.x) / h.rx, (z - h.z) / h.rz) <= 1);
    }
    this.saved.push('capped');
    this.bubble = 0;
  }
  newGame() {
    for (const c of this.list) Object.assign(c, { active: false, mass: 0, added: 0, owed: 0, debt: 0, paid: 0, removed: 0, bonusPaid: 0, open: 0, clear: 0, everOpen: false, capped: false });
    this.plug();
    this.settle(0);
  }
  restore(s) { super.restore(s); this.plug(); }
  plug() { for (const c of this.list) { const spring = this.W.spring(c.id); if (spring) spring.off = !!c.capped; } }
  // how far the spring head has been dug below the old ground, in metres
  headDepth(c) { const w = this.e.world, { x, z } = HOLLOWS[c.id].spring; return w.originalHeight(x, z) - w.surfaceHeight(x, z); }
  // the stroke that digs the head out further, or null once it is deep enough for the cap
  headCut(c) {
    const w = this.e.world, { x, z } = HOLLOWS[c.id].spring;
    return this.headDepth(c) < this.cfg.capDepth ? { point: [x, w.surfaceHeight(x, z), z], yaw: this.e.player.yaw } : null;
  }
  // the cap goes in once the water is down, it has been bought and the head is dug out
  tryCap(c) {
    if (c.capped || !this.e.flags['held:' + c.id] || !this.e.flags['cap:' + c.id] || this.headDepth(c) < this.cfg.capDepth - 1e-6) return false;
    c.capped = true; this.plug(); this.e.events.emit('parcel:capped', c);
    return true;
  }
  // a parcel is weighed by the water standing on it, in litres
  massOf(c) { const { d, w } = this.W, area = w.CELL * w.CELL * LITRES; let m = 0; for (const i of c.verts) m += d[i]; return m * area; }
  isClear(idx) { return this.W.d[idx] <= DRY; }
  // held: the ditch keeps the water down. drained: held with the spring capped, which is for good
  measured(c) {
    const e = this.e;
    if (c.clear >= 0.5) e.flags['half:' + c.id] = true;
    if (c.clear >= this.cfg.heldFraction && !e.flags['held:' + c.id]) { e.flags['held:' + c.id] = true; e.events.emit('parcel:held', c); }
    this.tryCap(c);
    if (c.capped && c.clear >= (this.cfg.openFraction ?? 0.9) && !e.flags['drained:' + c.id]) {
      e.flags['drained:' + c.id] = true;
      e.count('parcels:drained', 1);
      if (c.def.prize) e.wallet.earn(c.def.prize, 'prizes');
      e.events.emit('parcel:drained', c);
    }
  }
  onSigned(c) { this.e.events.emit('parcel:signed', c); }
  update(dt) {
    // the uncapped springs of offered parcels show themselves
    this.bubble += dt;
    if (this.bubble >= 0.25) {
      this.bubble = 0;
      for (const c of this.list) if (c.active && !c.capped) this.e.events.emit('spring:bubble', c);
    }
    this.acc += dt;
    if (this.acc < 0.5) return;
    const T = this.acc; this.acc = 0;
    this.settle(T);
  }
}

const CSS = `
.lm-bar{height:7px;border-radius:4px;background:rgba(127,127,127,.3);overflow:hidden;margin-top:3px}.lm-bar i{display:block;height:100%;background:#4d9bc4}
`;

function installUi(game) {
  const e = game.engine, H = e.systems.hands, P = e.systems.parcels, W = e.systems.water;
  if (!H || !P) return;
  if (!game.lowmere) { game.lowmere = true; const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style); }
  game.setToolSlot(() => H.tool);
  game.addAction({ id: 'swap', key: 'KeyQ', label: 'Swap bucket and shovel', touchLabel: 'TOOL', run: g => {
    if (!H.hasSpade()) g.toast('No shovel yet', 'The shed sells one.', '', '!');
    else g.toast(H.swap() === 'spade' ? 'Shovel in hand' : 'Bucket in hand', '', '', '⇄');
  } });
  game.addAction({ id: 'side', key: 'KeyF', label: 'Throw spoil to the other side', touchLabel: 'SIDE', run: g => { H.side = -H.side; g.toast(H.side > 0 ? 'Throwing spoil to the right' : 'Throwing spoil to the left', '', '', '↔'); } });

  game.addHudLine((g, frame) => {
    const lines = [], bucket = e.inventories.carried;
    if (bucket.amount('water') > 0 && H.room() <= 0.01) lines.push('<b>Bucket full.</b> Take it to the pump house.');
    const t = frame.target, pos = e.player.position;
    for (const c of P.list) {
      if (!c.active || c.capped || Math.hypot(pos[0] - HOLLOWS[c.id].spring.x, pos[2] - HOLLOWS[c.id].spring.z) > 5) continue;
      const cm = Math.max(0, Math.round(P.headDepth(c) * 100)), need = Math.round(P.cfg.capDepth * 100);
      lines.push(e.flags['cap:' + c.id] ? `Spring head dug <b>${Math.min(cm, need)} of ${need} cm</b>${e.flags['held:' + c.id] ? '' : ' · get the water down first'}` : 'A <b>spring</b> feeds this ground. It needs capping.');
    }
    if (t) {
      const deep = W.depthAt(t.point[0], t.point[2]);
      if (deep > 0.02) lines.push(`Water here: <b>${Math.round(deep * 100)} cm</b>`);
      if (e.flags.level) { const rise = t.point[1] - drainFloor(); lines.push(`<small>Ground here is ${rise >= 0 ? `${Math.round(rise * 100)} cm above` : `${Math.round(-rise * 100)} cm below`} the drain floor</small>`); }
    }
    return lines.join('<br>');
  });

  game.addMapLayer((ctx, _size, toMap) => {
    const w = e.world; ctx.save(); ctx.fillStyle = 'rgba(70,130,175,.9)';
    for (let c = 0; c < W.d.length; c++) {
      if (!(W.d[c] > DRY)) continue;
      const x = -w.HALF + (c % w.N) * w.CELL, z = -w.HALF + ((c / w.N) | 0) * w.CELL, [px, py] = toMap(x - w.CELL / 2, z - w.CELL / 2), [qx, qy] = toMap(x + w.CELL / 2, z + w.CELL / 2);
      ctx.fillRect(px, py, Math.max(1, qx - px), Math.max(1, qy - py));
    }
    ctx.restore();
  });

  game.addTab('parcels', 'Parcels', (g, body) => {
    body.innerHTML = '<p>The estate pays for every litre that leaves a parcel, and a fee when it is dry for good: ditched, with its spring capped.</p>' + P.list.map(c => c.active
      ? `<div class="gx-item" style="text-align:left"><b>${esc(c.def.name)}</b> <small>${esc(c.def.description || '')}</small><br>${Math.round(c.clear * 100)}% dry · ${c.capped ? 'spring capped' : 'spring running'} · earned ${esc(e.wallet.format(c.paid))}<div class="lm-bar"><i style="width:${Math.round(c.clear * 100)}%"></i></div></div>`
      : '<div class="gx-item" style="text-align:left;opacity:.5"><b>Another parcel</b> <small>The estate has not offered it yet.</small></div>').join('');
  });

  e.events.on('parcel:drained', c => { if (game.state === 'play') game.toast(`${c.def.name} is dry`, `The estate pays ${e.wallet.format(c.def.prize || 0)}.`, 'money', '✓'); });
  e.events.on('parcel:held', c => { if (game.state === 'play' && !c.capped) game.toast('The water is down', 'But the spring still feeds it. Cap it to finish the job.', 'story', '≈'); });
  e.events.on('parcel:capped', () => { if (game.state === 'play') { game.audio.play('cap'); game.toast('Spring capped', 'It will not come back.', 'money', '■'); } });
  e.events.on('spring:bubble', c => {
    if (game.state !== 'play') return;
    const { x, z } = HOLLOWS[c.id].spring, y = e.world.surfaceHeight(x, z) + W.depthAt(x, z) + 0.05;
    game.particles.burst(0, [x, y, z], 3, { speed: 0.5, up: 1.6, life: 0.6, size: 0.06, col: [0.75, 0.86, 0.9], spread: 0.25 });
  });
  e.events.on('parcel:signed', c => { if (game.state === 'play') game.toast(`The estate offers ${c.def.name}`, c.def.description || '', 'story', '✎'); });
  // the first shovel goes straight into your hands
  e.events.on('tech:acquired', ({ node }) => { if (node.id === 'spade-shovel') H.setTool('spade');
    else if (node.id.startsWith('cap-')) game.toast('Cap on the barrow', 'Dig out the spring head and it goes in.', '', '■'); });
}

export function register({ registries }) {
  registries.systems.register('hands', Hands);
  registries.systems.register('parcels', Parcels);
  registries.ui.register('lowmere', { install: installUi });
}
