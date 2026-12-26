// Fathomless interface: the gear key, what the diver is standing over, and news of finds.

function install(game) {
  const e = game.engine, salvage = e.systems.salvage, x = e.systems.expedition;
  if (!salvage) return;
  game.addAction({ id: 'gear', key: 'KeyB', label: 'Gear, workbench and selling', touchLabel: 'GEAR', run: g => g.openPanel('upgrades') });
  game.addHudLine(() => {
    if (x.mode !== 'swim' && x.mode !== 'walk') return '';
    const lines = [];
    if (x.mode === 'swim') {
      const depth = x.depth(), rating = e.stats.get('depthRating');
      if (depth > 1) lines.push(`<b>${depth.toFixed(0)} m</b> <small>of ${rating} m</small>`);
      if (x.diver.limited) lines.push('<small>Your gear will not go deeper</small>');
    }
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
