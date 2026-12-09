import fs from 'node:fs';
export default async (p) => {
  await p.size(820, 1180);
  await p.goto('http://localhost:8081/games/cards/index.html');
  await p.eval(`(() => { const L = window.__lf; L.run = L.Run.newRun('lamp', 0, 21); L.ui.view = 'run'; L.save(); L.render(); })()`);
  const dump = `(() => { const L = window.__lf, c = L.run.combat; if (!c) return L.run.screen + ' ' + L.run.floor; return JSON.stringify({ fl: L.run.floor, phase: c.phase, energy: c.energy, turn: c.turn, sel: L.ui.sel, busy: L.ui.busy, ov: L.ui.ov && L.ui.ov.t, hand: c.hand.map(x => x.id), enemies: c.enemies.map(e => e.id + ' ' + e.hp + (e.dead?' DEAD':'')), playable: document.querySelectorAll('#hand .card.playable').length, targetable: document.querySelectorAll('.cr.enemy.targetable').length }); })()`;
  for (const n of [100, 100, 100, 100, 100]) {
    const bot = fs.readFileSync(new URL('./uibot.js', import.meta.url), 'utf8').replace('steps++ < 4000', 'steps++ < ' + n);
    await p.eval(bot);
    console.log(await p.eval(dump));
  }
  await p.shot('stuck.png');
};
