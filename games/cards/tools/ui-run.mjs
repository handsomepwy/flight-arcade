import fs from 'node:fs';
export default async (p) => {
  await p.size(+(process.env.W||1180), +(process.env.H||820));
  await p.goto('http://localhost:8081/games/cards/index.html');
  await p.eval(`(() => { const L = window.__lf; L.run = L.Run.newRun('${process.env.CH || 'lamp'}', 0, ${process.env.SEED || 5}); L.ui.view = 'run'; L.save(); L.render(); })()`);
  await p.eval(`(() => { const s = JSON.parse(localStorage.getItem('fa.cards.profile') || '{}'); })()`);
  let res;
  try { res = await p.eval(fs.readFileSync(new URL('./uibot.js', import.meta.url), 'utf8')); }
  catch (e) { await p.wait(1500); console.log('NAV!', await p.eval('location.href'), await p.eval(`localStorage.getItem('botlog')`)); return; }
  console.log(res);
  await p.shot('bot-end.png');
};
