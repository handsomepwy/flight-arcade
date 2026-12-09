// Headless bot: plays many runs to catch engine errors and gauge difficulty.
//   node games/cards/tools/sim.mjs [runs] [char] [asc]
import * as Run from '../js/run.js';
import { Engine } from '../js/engine.js';
import { CARDS } from '../js/data/cards.js';
import { ENEMIES } from '../js/data/enemies.js';

const N = +process.argv[2] || 200;
const CHAR = process.argv[3] || 'lamp';
const ASC = +process.argv[4] || 0;
let wins = 0; const deaths = {}; const acts = {}; const floors = [];
let rs = 12345;
const rnd = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x7fffffff; };

const RAR = { common: 1, uncommon: 2, rare: 3 };
function cardValue(run, c) {
  const d = CARDS[c.id];
  let v = RAR[d.rarity] || 0;
  if (d.type === 'pow') v += 1;
  if (c.up) v += 0.5;
  if (d.type === 'curse' || d.type === 'status') v = -5;
  return v;
}

function playTurn(run) {
  const e = new Engine(run);
  const c = run.combat;
  const big = e.alive().some((x) => ENEMIES[x.id].boss || ENEMIES[x.id].elite);
  for (let i = 0; i < run.potions.length; i++) {
    const id = run.potions[i];
    if (!id) continue;
    if ((big && c.turn === 1) || run.p.hp < run.p.maxHp * 0.35) {
      const t = e.alive().sort((a, b) => b.hp - a.hp)[0];
      e.usePotion(i, t && t.uid);
      if (c.phase !== 'player') return;
    }
  }
  let guard = 0;
  while (c.phase === 'player' && guard++ < 30) {
    const alive = e.alive();
    const incoming = alive.reduce((s, x) => { const it = e.intentOf(x); return s + (it && it.dmg ? it.dmg * it.hits : 0); }, 0);
    const need = incoming - run.p.block;
    let best = null, bestScore = -1;
    c.hand.forEach((card, i) => {
      if (!e.canPlay(card)) return;
      const d = CARDS[card.id];
      const v = e.values(card);
      const cost = Math.max(0.5, e.costOf(card));
      let sc = 0;
      if (d.type === 'pow') sc = c.turn <= 3 || !big ? 30 : 12;
      else if (d.type === 'status') sc = 0.1;
      else {
        const txt = d.text + '';
        const dmg = (v.d || 0) * (txt.includes('ALL') ? alive.length : 1) * (/twice/.test(txt) ? 2 : 1) * (/\{m\} times/.test(txt) ? v.m : 1);
        const blk = v.b ? e.blockAmt(v.b) : 0;
        const burn = /Burn/.test(txt) && v.m ? v.m * 2 : 0;
        const ch = /Gain \{m\} Charge|Charge\./.test(txt) ? 3 : 0;
        const dis = /Discharge/.test(txt) ? ((run.p.st.charge || 0) >= 4 ? (run.p.st.charge || 0) * 2 : -5) : 0;
        sc = (dmg + burn + ch + dis + (need > 0 ? Math.min(blk, need) * 1.3 : blk * 0.2) + (v.m && /Draw|Energy|Weak|Vulnerable|Strength|Dexterity/.test(txt) ? 4 : 0)) / cost;
      }
      if (sc > bestScore) { bestScore = sc; best = i; }
    });
    if (best === null || bestScore <= 0.05) break;
    const d = CARDS[c.hand[best].id];
    let tgt = null;
    if (d.target === 'enemy') {
      const sorted = alive.slice().sort((a, b) => (a.hp + a.block) - (b.hp + b.block));
      tgt = /Burn|Vulnerable|Weak/.test(d.text) && !d.d ? alive.slice().sort((a, b) => b.hp - a.hp)[0] : sorted[0];
    }
    if (!e.play(best, tgt && tgt.uid)) break;
  }
  if (c.phase === 'player') e.endTurn();
}

function playCombat(run) {
  let guard = 0;
  while (run.combat && guard++ < 5000) {
    const c = run.combat;
    if (c.phase === 'won') { Run.combatWon(run); return 'won'; }
    if (c.phase === 'lost') return 'lost';
    if (c.phase === 'enemy') { new Engine(run).enemyStep(); continue; }
    playTurn(run);
  }
  throw new Error('combat stuck');
}

for (let k = 0; k < N; k++) {
  const run = Run.newRun(CHAR, ASC, 1000 + k);
  let steps = 0, result = null;
  try {
    while (steps++ < 3000) {
      if (k < 5) JSON.parse(JSON.stringify(run));
      if (run.pick) {
        let opts = Run.pickableCards(run, run.pick.mode);
        if (run.pick.mode !== 'upgrade') opts = opts.sort((a, b) => cardValue(run, a) - cardValue(run, b));
        else opts = opts.sort((a, b) => cardValue(run, b) - cardValue(run, a));
        Run.applyPick(run, opts[0].uid); continue;
      }
      const s = run.screen;
      if (s === 'map') {
        const opts = Run.reachable(run);
        const pref = (n) => ({ rest: run.p.hp < run.p.maxHp * 0.5 ? 5 : 2, elite: run.p.hp > run.p.maxHp * 0.7 ? 4 : 0, shop: run.gold > 150 ? 4 : 1, treasure: 5, event: 2, fight: 3, boss: 1 }[n.type] + rnd());
        Run.enterNode(run, opts.sort((a, b) => pref(b) - pref(a))[0]);
      } else if (s === 'combat') { const r = playCombat(run); if (r === 'lost') { result = 'lost'; break; } }
      else if (s === 'reward') {
        run.sd.rewards.forEach((_, i) => Run.takeReward(run, i));
        if (run.sd.open !== null) {
          const rw = run.sd.rewards[run.sd.open];
          const scored = rw.cards.map((c, i) => [cardValue(run, c) + rnd(), i]).sort((a, b) => b[0] - a[0]);
          Run.pickRewardCard(run, run.sd.open, run.deck.length > 24 && scored[0][0] < 2.5 ? -1 : scored[0][1]);
        }
        Run.leaveRewards(run);
      } else if (s === 'rest') {
        if (!run.sd.done && !(run.p.hp < run.p.maxHp * 0.55 && Run.restHeal(run))) {
          if (Run.pickableCards(run, 'upgrade').length) { run.pick = { mode: 'upgrade', source: 'rest' }; continue; }
        }
        Run.finishNode(run);
      } else if (s === 'shop') {
        if (!run.sd.removed && run.gold >= run.removeCost) { run.pick = { mode: 'remove', source: 'shop' }; continue; }
        for (const kind of ['relics', 'cards', 'potions']) run.sd[kind].forEach((it, i) => { if (kind !== 'cards' || RAR[CARDS[it.id].rarity] >= 2) Run.buy(run, kind, i); });
        Run.finishNode(run);
      } else if (s === 'treasure') { Run.openTreasure(run); Run.finishNode(run); }
      else if (s === 'event') {
        if (run.sd.phase === 'choose') {
          const ok = Run.eventChoices(run).map((c, i) => [c, i]).filter(([c]) => !c.disabled);
          Run.chooseEvent(run, ok[Math.floor(rnd() * ok.length)][1]);
        } else if (run.sd.phase === 'cards') Run.eventPickCard(run, 0);
        else Run.finishNode(run);
      } else if (s === 'bossRelic') Run.chooseBossRelic(run, run.sd.choices[0]);
      else if (s === 'victory') { result = 'won'; break; }
      else throw new Error('unknown screen ' + s);
    }
  } catch (err) { console.log('seed', 1000 + k, 'act', run.act, 'floor', run.floor, run.screen, err.stack); process.exit(1); }
  if (result === 'won') wins++;
  else {
    const killer = run.combat ? run.combat.enemies.filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i).map((x) => x.id).join('+') : run.screen;
    deaths[killer] = (deaths[killer] || 0) + 1;
  }
  floors.push(run.floor);
  acts[run.act] = (acts[run.act] || 0) + 1;
}
console.log(`${CHAR} asc${ASC}: ${wins}/${N} wins. avg floor ${(floors.reduce((a, b) => a + b, 0) / N).toFixed(1)}. Ended in act:`, acts);
console.log(Object.entries(deaths).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}:${v}`).join('  '));
