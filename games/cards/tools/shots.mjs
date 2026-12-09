// Screenshots of key screens: node cdp.mjs shots.mjs  (W H env)
export default async (p) => {
  const W = +(process.env.W || 1180), H = +(process.env.H || 820), tag = W > H ? 'L' : 'P';
  await p.size(W, H);
  await p.goto('http://localhost:8081/games/cards/index.html');
  await p.eval(`(() => { localStorage.removeItem('fa.cards.run'); location.reload(); })()`);
  await p.wait(1200);
  await p.shot(`shot-${tag}-title.png`);
  await p.eval(`(() => { const L = window.__lf; L.run = L.Run.newRun('lamp', 0, 21); L.ui.view = 'run'; L.save(); L.render(); })()`);
  await p.wait(300);
  await p.eval(`(() => { const o = document.querySelector('#overlay.on [data-ov=close]'); o && o.click(); const c = document.querySelector('.evchoice'); c && c.click(); })()`);
  await p.wait(400);
  await p.eval(`(() => { const f = document.querySelector('[data-act=finish]'); f && f.click(); })()`);
  await p.wait(400);
  await p.shot(`shot-${tag}-map.png`);
  await p.eval(`(() => { const n = document.querySelector('.node.reach'); n.click(); })()`);
  await p.wait(1500);
  await p.shot(`shot-${tag}-combat.png`);
  await p.tapSel('#hand .slot');
  await p.wait(400);
  await p.shot(`shot-${tag}-combat-sel.png`);
};
