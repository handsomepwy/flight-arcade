(async () => {
  const L = window.__lf;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const q = (s) => document.querySelector(s);
  const qa = (s) => [...document.querySelectorAll(s)];
  const trail = window.__trail = [];
  window.addEventListener('beforeunload', () => localStorage.setItem('botlog', JSON.stringify(trail.slice(-15))));
  const click = async (el) => { trail.push((L.run && L.run.screen) + ' ' + el.outerHTML.slice(0, 90)); el.click(); await sleep(60); };
  const tapSlot = async (el) => {
    trail.push('slot ' + el.dataset.i);
    trail.push('slot ' + el.dataset.i);
    const r = el.getBoundingClientRect();
    const o = { pointerId: 7, clientX: r.left + r.width/2, clientY: r.top + r.height/2, bubbles: true };
    el.dispatchEvent(new PointerEvent('pointerdown', o));
    el.dispatchEvent(new PointerEvent('pointerup', o));
    await sleep(60);
  };
  const log = [];
  let steps = 0, lastScreen = '';
  const errors = [];
  window.addEventListener('error', e => errors.push(e.message));
  while (steps++ < 4000) {
    const run = L.run;
    if (!run) break;
    const ov = q('#overlay.on');
    if (ov) {
      if (q('[data-ov=pickcard]')) { await click(q('[data-ov=pickcard]')); await click(q('[data-ov=pickok]')); continue; }
      if (q('[data-ov=yes]')) { await click(q('[data-ov=yes]')); continue; }
      await click(q('.modal [data-ov=close]')); continue;
    }
    const s = run.screen;
    if (s !== lastScreen) { log.push(`${s}@${run.act}.${run.floor} hp${run.p.hp}`); lastScreen = s; }
    if (s === 'map') { const n = qa('.node.reach'); await click(n[Math.floor(Math.random() * n.length)]); }
    else if (s === 'combat') {
      if (L.ui.busy) { await sleep(50); continue; }
      const c = run.combat;
      const slots = qa('#hand .slot').filter(sl => sl.querySelector('.card.playable'));
      if (!slots.length) { await click(q('[data-act=endturn]')); continue; }
      const sl = slots[0];
      await tapSlot(sl);
      if (L.ui.sel === null) continue;
      const card = c.hand[L.ui.sel];
      if (q('.cr.enemy.targetable')) { await click(q('.cr.enemy')); }
      else await tapSlot(q(`#hand .slot[data-i="${L.ui.sel}"]`));
      await sleep(30);
    }
    else if (s === 'reward') {
      if (q('[data-act=rewardcard]')) { const p = q('.pickcard'); await click(p); await click(p); continue; }
      const r = qa('.reward:not(.taken):not([disabled])').filter(b => !b.querySelector('.warn'));
      if (r.length) { await click(r[0]); continue; }
      await click(q('[data-act=leavereward]'));
    }
    else if (s === 'rest') { if (q('[data-act=finish]')) await click(q('[data-act=finish]')); else await click(run.p.hp < run.p.maxHp * .6 && !q('[data-act=rest]').disabled ? q('[data-act=rest]') : q('[data-act=smith]')); }
    else if (s === 'shop') { const it = qa('.shopitem[data-kind=relics]:not(.sold)').find(e => run.gold >= run.sd.relics[+e.dataset.i].price); if (it) { await click(it); await click(it); } else await click(q('[data-act=finish]')); }
    else if (s === 'event') {
      if (q('.evchoice:not([disabled])')) await click(q('.evchoice:not([disabled])'));
      else if (q('.pickcard')) { const p = q('.pickcard'); await click(p); await click(p); }
      else await click(q('[data-act=finish]'));
    }
    else if (s === 'treasure') { if (q('[data-act=finish]')) await click(q('[data-act=finish]')); else await click(q('button[data-act=opentreasure]')); }
    else if (s === 'bossRelic') await click(q('[data-act=bossrelic]'));
    else if (s === 'dead' || s === 'victory') { log.push('END ' + s); break; }
    await sleep(20);
  }
  return JSON.stringify({ steps, log, errors });
})()
