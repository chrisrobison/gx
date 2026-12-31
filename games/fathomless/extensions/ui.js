// Fathomless interface: the gear key and chart, what the diver is standing over, and news.

import { installChartTab, installFleetTab, esc } from '../../../engine/modules/ocean/Chart.js';

const zone = d => (d < 30 ? 'sunlit water' : d < 200 ? 'dim shelf water' : d < 1000 ? 'twilight zone' : d < 3000 ? 'midnight zone' : 'abyss');

function install(game) {
  const e = game.engine, salvage = e.systems.salvage, x = e.systems.expedition;
  if (!salvage) return;
  game.addAction({ id: 'gear', key: 'KeyB', label: 'Gear, workbench and selling', touchLabel: 'GEAR', run: g => g.openPanel('upgrades') });
  const survey = e.systems.chart, life = e.systems.life;
  if (e.systems.fleet) {
    installFleetTab(game);
    game.addAction({ id: 'fleet', key: 'KeyN', label: 'Crew and robots', run: g => g.openPanel('fleet') });
    e.events.on('fleet:delivery', () => { if (game.engine === e) { game.audio.play('deposit'); game.saveSoon(); } });
  }
  if (life) {
    game.addTab('guide', 'Field guide', (g, body) => {
      const rows = life.cfg.species.map(s => life.documented.has(s.id)
        ? `<div class="gx-item done"><b>${esc(s.name)}</b>${esc(s.text)}<br><small>First photographed at ${life.documented.get(s.id)} m</small></div>`
        : '<div class="gx-item no"><b>???</b>Not yet photographed.</div>').join('');
      body.innerHTML = `<p style="margin:0 0 8px">${life.documented.size} of ${life.cfg.species.length} animals recorded. The Institute pays for each new one.</p><div class="gx-grid">${rows}</div>`;
    });
    game.addAction({ id: 'photo', key: 'KeyP', label: 'Photograph', touchLabel: 'PHOTO', run: g => { const r = life.photograph(); if (!r.ok) g.setMsg(r.reason, 2); else { g.audio.play('tick'); if (!r.fresh) g.setMsg(`${r.species.name}: already in the guide`, 2); } } });
    e.events.on('life:photo', ({ species, fresh }) => { if (game.engine === e && fresh) { game.audio.play('discovery'); game.toast('Recorded: ' + species.name, `+${e.wallet.format(species.reward || 0)} · ${species.text}`, 'story', '◉'); game.saveSoon(); } });
  }
  if (survey) {
    installChartTab(game);
    game.addAction({ id: 'chart', key: 'KeyK', label: 'Chart', touchLabel: 'CHART', run: g => g.openPanel('chart') });
    game.addAction({ id: 'steer', key: 'KeyG', label: 'Steer for the marked course', touchLabel: 'STEER', run: g => g.controller.steer() });
    const mine = fn => v => { if (game.engine === e) fn(v); };
    e.events.on('survey:contact', mine(({ contact, kind }) => { game.audio.play('ping'); game.toast('Sonar contact', `${contact.kind === 'halcyon' ? kind.name : 'Something on the bottom'}, ${Math.round(contact.depth)} m down. It is on your chart.`, '', '◇'); game.saveSoon(); }));
    e.events.on('survey:visited', mine(({ kind }) => { game.audio.play('discovery'); game.toast(kind.name || 'Something', 'What the sonar saw. Look around you.', 'story', '◆'); game.saveSoon(); }));
    e.events.on('survey:sheet', mine(() => game.toast('Chart sheet drawn', 'Sell it from the workbench panel.', '', '▦')));
    e.events.on('survey:contract', mine(({ contract }) => { game.audio.play('sell'); game.toast('Contract complete', `${contract.title}: +${e.wallet.format(contract.reward)}`, 'story', '✓'); game.saveSoon(); }));
    let beep = 0;
    game.addFrame(dt => {
      beep -= dt; if (game.state !== 'play' || !x.under || beep > 0) return;
      const hit = survey.ping(); if (!hit) { beep = 0.3; return; }
      beep = 0.15 + (hit.distance / e.stats.get('detector')) * 1.1; game.audio.play('tick');
    });
  }
  game.addHudLine(() => {
    if (!x.under && x.mode !== 'walk') {
      const c = survey?.course;
      return c && x.mode === 'helm' ? `<small>Mark ${Math.round(Math.hypot(c[0] - x.boat.x, c[1] - x.boat.z))} m${game.controller.steering ? ' · steering' : ' · G to steer'}</small>` : '';
    }
    const lines = [];
    if (x.under) {
      const depth = x.depth();
      if (depth > 1) lines.push(`<b>${depth.toFixed(0)} m</b> <small>of ${x.rating()} m · ${zone(depth)}</small>`);
      if (x.body.limited) lines.push(`<small>${x.mode === 'sub' ? 'The hull' : 'Your gear'} will not go deeper</small>`);
    }
    const hit = x.under ? survey?.ping() : null;
    const seen = x.under ? life?.target() : null;
    if (seen) lines.push(`<small>${life.documented.has(seen.species.id) ? esc(seen.species.name) : `Something new: ${game.touch ? 'tap PHOTO' : 'P'} to photograph it`}</small>`);
    if (hit) lines.push(`<small>Detector ${'▮'.repeat(1 + Math.round(hit.strength * 4))} ${hit.distance.toFixed(0)} m</small>`);
    if (salvage.buriedNear() && !salvage.target()) lines.push(`<small>Disturbed sand: ${game.touch ? 'hold FAN' : 'hold the mouse button'}, looking at it</small>`);
    return lines.join(' · ');
  });
  e.events.on('salvage:collected', ({ resource, qty }) => {
    if (game.engine !== e) return;
    game.audio.play('collect');
    game.toast(resource ? `${e.catalog.name(resource)}${qty > 1 ? ` ×${qty}` : ''}` : 'Your bag', resource ? e.catalog.get(resource).description : 'Back in your hands.', '', '◆');
  });
  e.events.on('salvage:unloaded', () => { if (game.engine === e) { game.audio.play('deposit'); game.toast('Stowed aboard', 'Press B to clean and sell your finds.', '', '⚓'); } });
}

export function register({ registries }) { registries.ui.register('fathomless', { install }); }
