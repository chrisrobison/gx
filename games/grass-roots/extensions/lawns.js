
import { ContractBook } from '../../../engine/modules/contracts/ContractBook.js';
import { esc } from '../../../engine/core/esc.js';

export class LawnCare extends ContractBook {
  constructor(engine, config) {
    super(engine, config);
    for (const def of config.contracts) {
      const lawn = engine.world.lawns.find(l => l.id === def.lawn);
      if (!lawn) throw new Error(`Contract lawn "${def.lawn}" is not in the neighborhood layout`);
      this.claim(def, (x, z) => Math.abs(x - lawn.x) <= lawn.w / 2 && Math.abs(z - lawn.z) <= lawn.d / 2, { lawn });
    }
    engine.hooks.targetWeight = (x, z) => this.targetWeight(x, z);
  }

  newGame() {
    for (const c of this.list) {
      c.active = this.isActive(c);
      c.mass = this.massOf(c);
      c.added = c.owed = c.debt = c.paid = c.removed = c.bonusPaid = c.open = 0;
      c.everOpen = false;
    }
  }

  update(dt) {
    this.acc += dt;
    if (this.acc < (this.cfg.tick ?? 0.5)) return;
    const T = this.acc;
    this.acc = 0;
    this.grow(T);
    this.settle(T);
    const active = this.list.filter(c => c.active), perfect = active.length > 0 && active.every(c => this.isOpen(c));
    if (perfect && !this.routePerfect) this.e.count('route:perfect', 1);
    this.routePerfect = perfect;
  }
  isClear(idx) { return this.e.world.sand[idx] / this.e.world.K <= (this.cfg.cutDepth ?? 0.055); }
  onSigned(c) { this.e.events.emit('lawn:signed', c); }
  onCleared(c, kg) { this.e.count('grass:mowed', kg); this.e.count(`grass:mowed:${c.id}`, kg); }
  onOpened(c) { this.e.count(`lawn:opened:${c.id}`, 1); this.e.events.emit('lawn:open', c); }

  grow(T) {
    const w = this.e.world;
    const per = (this.cfg.growthMetersPerMinute ?? 0.004) / 60 * T * w.K;
    if (!(per > 0)) return;
    w.accrete('grass-clippings', (idx) => {
      const ci = this.of[idx];
      if (ci < 0) return 0;
      const c = this.list[ci];
      const max = (c.lawn.depth || this.cfg.maxDepth || 0.24) * w.K;
      return Math.max(0, Math.min(per, max - w.sand[idx]));
    }, (idx, amount) => this.addedAt(idx, amount));
  }

  targetWeight(x, z) {
    const idx = this.e.world.vertexAt(x, z), ci = this.of[idx];
    if (ci < 0 || !this.list[ci].active) return 0.001;
    const depth = this.e.world.sand[idx] / this.e.world.K;
    return Math.max(0.01, depth - (this.cfg.cutDepth ?? 0.055));
  }

  // Estimate contract revenue as well as clipping sales when comparing purchases. The
  // sandbox supplies the prospective contract and crew counts without buying anything.
  get simulator() {
    const self = this;
    return {
      trip(sim) {
        const e = self.e, w = e.world, bag = e.inventories.carried;
        const start = e.time; let actions = 0;
        while (!bag.isFull() && e.time - start < 90) {
          let best = null, score = 0;
          for (const c of self.list) if (c.active) for (const idx of c.verts) {
            const excess = w.sand[idx] - self.cfg.cutDepth * w.K;
            if (excess <= 0.1) continue;
            const point = [-w.HALF + idx % w.N * w.CELL, 0, -w.HALF + (idx / w.N | 0) * w.CELL];
            const value = excess / (1 + Math.hypot(point[0] - e.player.position[0], point[2] - e.player.position[2]));
            if (value > score) { score = value; best = { idx, point }; }
          }
          if (!best) break;
          sim.travel(sim.surface(best.point)); sim.advance(sim.A.aimOverhead);
          while (!bag.isFull() && w.sand[best.idx] > self.cfg.cutDepth * w.K && e.time - start < 90) {
            const result = e.playerExtract({ point: best.point }); actions++;
            sim.advance(e.actionInterval() / sim.A.actionEfficiency);
            if (!(result.total > 0)) break;
          }
        }
        sim.extractActions = (sim.extractActions || 0) + actions;
        sim.avgTrip = sim.avgTrip * 0.8 + Math.hypot(e.player.position[0] - sim.home[0], e.player.position[2] - sim.home[2]) * 0.2;
        sim.travel(sim.home);
        return actions > 0;
      },
      income(sim, { node, agents }) {
        const e = self.e, stat = k => e.stats.get(k);
        const rate = stat('extractionAmount') * stat('extractionSpeed') / stat('extractionInterval') * sim.A.actionEfficiency;
        const capacity = stat('capacity'), distance = Math.max(10, sim.avgTrip);
        let throughput = capacity / (capacity / rate + 2 * distance / (stat('movementSpeed') * sim.A.travelEfficiency) + sim.A.dockOverhead);
        for (const [id, type] of e.automation.types) {
          const count = e.automation.count(id) + (agents?.[id] || 0);
          const bag = type.capacityMass * stat('agentCapacity');
          const cut = type.extraction.amount * stat('agentYield') * stat('agentRate') / type.extraction.interval;
          throughput += count * bag / (bag / cut + 2 * distance / (type.speed * stat('agentSpeed')) + 3);
        }
        let income = 0;
        for (const c of self.list.filter(c => c.active || c.def.tech === node?.id).sort((a, b) => b.def.rate - a.def.rate)) {
          // Renewable work plus the standing grass amortized over a fifteen-minute visit.
          const supply = c.verts.length * self.cfg.growthMetersPerMinute / 60 * e.world.K + self.massOf(c) / 900;
          const take = Math.min(throughput, supply);
          throughput -= take;
          income += take * c.def.rate * self.pay();
          if (take >= supply * 0.95) income += (c.def.bonus || 0) / 60 * self.pay();
        }
        return income;
      },
      report() { return { contracts: self.list.map(c => ({ id: c.def.id, active: c.active, paid: Math.round(c.paid), openMinutes: Math.round(c.open / 60) })) }; },
    };
  }
  serialize() { return { routePerfect: !!this.routePerfect, ...super.serialize() }; }
  restore(s) { if (!s) return; this.routePerfect = !!s.routePerfect; super.restore(s); }
}

const CSS = `
.gr-bar{height:7px;border-radius:4px;background:rgba(255,255,255,.18);overflow:hidden;margin-top:3px}.gr-bar i{display:block;height:100%;background:#67b346}
.gr-table{width:100%;border-collapse:collapse;font-size:.92em}.gr-table td,.gr-table th{padding:.5em;border-bottom:1px solid var(--gx-line,#ccd);text-align:left;vertical-align:top}.gr-table th{font-size:.78em;text-transform:uppercase;letter-spacing:.06em;opacity:.7}.gr-off{opacity:.5}
`;

function installUi(game) {
  const e = game.engine, L = e.systems.lawns;
  if (!L) return;
  if (!game.grassRoots) {
    game.grassRoots = {};
    const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  }

  game.addHudLine(() => {
    const p = e.player.position, c = L.contractAt(p[0], p[2]);
    if (!c) return '<small>Find the bright green lawns on the map</small>';
    if (!c.active) return `<small>${esc(c.def.name)} · contract not signed</small>`;
    const pct = Math.round(c.clear * 100);
    return `<b>${esc(c.def.name)}</b> · ${pct}% freshly cut<div class="gr-bar"><i style="width:${pct}%"></i></div>`;
  });

  game.addMapLayer((ctx, _size, toMap, { full }) => {
    ctx.save();
    for (const c of L.list) {
      const [x0, y0] = toMap(c.lawn.x - c.lawn.w / 2, c.lawn.z - c.lawn.d / 2);
      const [x1, y1] = toMap(c.lawn.x + c.lawn.w / 2, c.lawn.z + c.lawn.d / 2);
      ctx.fillStyle = !c.active ? 'rgba(90,100,90,.35)' : c.clear >= L.cfg.openFraction ? 'rgba(90,190,80,.85)' : 'rgba(45,115,45,.75)';
      ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      if (full) { ctx.fillStyle = '#fff'; ctx.font = '700 11px sans-serif'; ctx.fillText(c.def.name, Math.min(x0, x1) + 4, Math.min(y0, y1) + 13); }
    }
    ctx.restore();
  });

  game.addTab('contracts', 'Contracts', (g, body) => {
    const rows = L.list.map(c => {
      const tech = c.def.tech ? e.tech.node(c.def.tech) : null;
      const state = c.active ? `${Math.round(c.clear * 100)}% cut<div class="gr-bar"><i style="width:${Math.round(c.clear * 100)}%"></i></div>` : tech ? `Sign in Upgrades (${e.wallet.format(tech.cost?.dollars || 0)})` : 'Not available';
      return `<tr class="${c.active ? '' : 'gr-off'}"><td><b>${esc(c.def.name)}</b><br><small>${esc(c.def.description || '')}</small></td><td>${e.wallet.format(c.def.rate * L.pay())}/kg<br><small>+${e.wallet.format((c.def.bonus || 0) * L.pay())}/min</small></td><td>${state}</td><td>${e.wallet.format(c.paid)}</td></tr>`;
    }).join('');
    body.innerHTML = `<p>Mow active lawns below the marked cut height. Grass grows back, so a finished lawn becomes recurring work. Bagged clippings can be composted at the yard.</p><table class="gr-table"><tr><th>Lawn</th><th>Pays</th><th>Now</th><th>Earned</th></tr>${rows}</table>`;
  });

  e.events.on('lawn:open', c => {
    if (game.state === 'play') game.toast(`${c.def.name} is looking sharp`, `${Math.round(c.clear * 100)}% freshly cut. Maintenance bonuses continue while it stays that way.`, 'money', '✓');
  });
  e.events.on('lawn:signed', c => {
    if (game.state === 'play') game.toast(`New contract: ${c.def.name}`, c.def.description || 'Another lawn joins the route.', 'info', '✎');
  });
}

export function register({ registries }) {
  registries.systems.register('lawns', LawnCare);
  registries.ui.register('grass-roots', { install: installUi });
}
