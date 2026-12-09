// Headless bot: plays many runs to catch engine errors and gauge difficulty.
//   node games/cards/tools/sim.mjs [runs] [char] [asc]
import * as Run from '../js/run.js';
import { Engine } from '../js/engine.js';
import { CARDS } from '../js/data/cards.js';
import { POTIONS } from '../js/data/relics.js';

const N = +process.argv[2] || 200;
const CHAR = process.argv[3] || 'lamp';
const ASC = +process.argv[4] || 0;
let wins = 0; const deaths = {}; const acts = {};
let rs = 12345;
const rnd = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x7fffffff; };

function playCombat(run) {
  let guard = 0;
  while (run.combat && guard++ < 5000) {
    const e = new Engine(run);
    const c = run.combat;
    if (c.phase === 'won') { Run.combatWon(run); return 'won'; }
    if (c.phase === 'lost') return 'lost';
    if (c.phase === 'enemy') { e.enemyStep(); JSON.parse(JSON.stringify(run)); continue; }
    // potions: use when low
    for (let i = 0; i < run.potions.length; i++) {
      const id = run.potions[i];
      if (id && (run.p.hp < run.p.maxHp * 0.4 || e.alive().some(x => x.maxHp > 100))) {
        const t = e.alive()[0];
        e.usePotion(i, t && t.uid);
      }
    }
    if (c.phase !== 'player') continue;
    // play: prefer powers, then attacks if enemy has low hp, else by cost
    const incoming = e.alive().reduce((s, x) => { const it = e.intentOf(x); return s + (it && it.dmg ? it.dmg * it.hits : 0); }, 0);
    const order = c.hand.map((card, i) => ({ card, i })).filter(({ card }) => e.canPlay(card));
    if (!order.length) { e.endTurn(); continue; }
    order.sort((a, b) => score(b.card) - score(a.card));
    function score(card) {
      const d = CARDS[card.id];
      if (d.type === 'pow') return 100;
      if (d.type === 'skl' && (d.b) && run.p.block < incoming) return 50 + rnd();
      if (d.type === 'atk') return 40 + rnd();
      return 10 + rnd();
    }
    const pick = order[0];
    const d = CARDS[pick.card.id];
    const tgts = e.alive().sort((a, b) => a.hp - b.hp);
    if (!e.play(pick.i, d.target === 'enemy' ? tgts[0].uid : null)) e.endTurn();
  }
  if (guard >= 5000) throw new Error('combat stuck');
}

for (let k = 0; k < N; k++) {
  const run = Run.newRun(CHAR, ASC, 1000 + k);
  let steps = 0, result = null;
  try {
    while (steps++ < 3000) {
      JSON.parse(JSON.stringify(run));
      if (run.pick) { const opts = Run.pickableCards(run, run.pick.mode); Run.applyPick(run, opts[0].uid); continue; }
      const s = run.screen;
      if (s === 'map') { const opts = Run.reachable(run); Run.enterNode(run, opts[Math.floor(rnd() * opts.length)]); }
      else if (s === 'combat') { const r = playCombat(run); if (r === 'lost') { result = 'lost'; break; } }
      else if (s === 'reward') {
        run.sd.rewards.forEach((_, i) => Run.takeReward(run, i));
        if (run.sd.open !== null) Run.pickRewardCard(run, run.sd.open, rnd() < 0.7 ? 0 : -1);
        Run.leaveRewards(run);
      }
      else if (s === 'rest') { if (run.p.hp < run.p.maxHp * 0.6 && Run.restHeal(run)) {} else { const o = Run.pickableCards(run, 'upgrade'); if (o.length) { run.pick = { mode: 'upgrade', source: 'rest' }; Run.applyPick(run, o[0].uid); } } Run.finishNode(run); }
      else if (s === 'shop') { for (const kind of ['relics', 'cards', 'potions']) run.sd[kind].forEach((_, i) => Run.buy(run, kind, i)); Run.finishNode(run); }
      else if (s === 'treasure') { Run.openTreasure(run); Run.finishNode(run); }
      else if (s === 'event') {
        if (run.sd.phase === 'choose') { const ch = Run.eventChoices(run); const i = ch.findIndex(c => !c.disabled); Run.chooseEvent(run, i); }
        else if (run.sd.phase === 'cards') Run.eventPickCard(run, 0);
        else Run.finishNode(run);
      }
      else if (s === 'bossRelic') Run.chooseBossRelic(run, run.sd.choices[0]);
      else if (s === 'victory') { result = 'won'; break; }
      else throw new Error('unknown screen ' + s);
    }
  } catch (err) { console.log('seed', 1000 + k, 'act', run.act, 'floor', run.floor, run.screen, err.stack); process.exit(1); }
  if (result === 'won') wins++;
  else {
    const killer = run.combat ? run.combat.enemies.map(x => x.id).join('+') : run.screen;
    deaths[killer] = (deaths[killer] || 0) + 1;
  }
  acts[run.act] = (acts[run.act] || 0) + 1;
}
console.log(`${CHAR} asc${ASC}: ${wins}/${N} wins. Ended in act:`, acts);
console.log(Object.entries(deaths).sort((a, b) => b[1] - a[1]).slice(0, 15));
