// Run-level logic: new run, map, node entry, rewards, rest, shop, events, acts.
// All state is in the plain `run` object so it can be saved as JSON after every action.
import * as R from './rng.js';
import { CARDS, CHARS, cardPool, val } from './data/cards.js';
import { ENEMIES, ACTS } from './data/enemies.js';
import { RELICS, POTIONS } from './data/relics.js';
import { EVENTS } from './data/events.js';
import { Engine } from './engine.js';

export const ROWS = 15; // rows 0..13 normal, row 14 = boss
const COLS = 7;
export const BOSS_ROW = 14;

export const GLOOM = [
  'Standard climb.',
  'Elites have more HP.',
  'Enemies deal 15% more damage.',
  'Normal enemies have more HP. You heal less between acts.',
  'Enemies start each combat with 1 Strength.',
  'Bosses have more HP. Start with a Dread curse.',
];

function streams(seed) {
  const names = ['map', 'combat', 'ai', 'reward', 'shop', 'event', 'misc'];
  const o = {};
  names.forEach((n, i) => { o[n] = R.stream(seed, i + 1); });
  return o;
}

export function newRun(char, asc = 0, seed = R.newSeed()) {
  const ch = CHARS[char];
  const run = {
    v: 1, seed, char, asc, act: 1, floor: 0,
    p: { uid: 'p', hp: ch.hp, maxHp: ch.hp, block: 0, st: {}, ja: {} },
    gold: 99, deck: [], relics: [], potions: [null, null, null],
    uid: 0, rng: streams(seed),
    map: null, pos: null, path: [],
    screen: 'map', sd: null, combat: null, pick: null,
    stats: { kills: 0, cardsPlayed: 0, dmgDealt: 0, dmgTaken: 0, elites: 0, bosses: 0, gold: 0, started: Date.now() },
    removeCost: 75, rareBonus: 0, potionChance: 40,
    seenEvents: [], lastEnc: [], fights: 0, bossIds: {},
  };
  for (const id of ch.deck) addCard(run, id);
  if (asc >= 5) addCard(run, 'dread');
  gainRelic(run, ch.relic);
  startAct(run, 1);
  run.screen = 'event';
  run.sd = { id: 'blessing', phase: 'choose', outcome: null };
  return run;
}

function startAct(run, act) {
  run.act = act;
  run.map = genMap(run.rng.map, act);
  run.pos = null;
  run.path = [];
  run.fights = 0;
  const bosses = ACTS[act].boss;
  run.bossIds[act] = R.pick(run.rng.map, bosses);
  run.screen = 'map';
  run.sd = null;
}

/* ---------------- Map ---------------- */
export function genMap(rng, act) {
  const nodes = {}; // "r,c" -> {r,c,type,next:[c...]}
  const key = (r, c) => r + ',' + c;
  const get = (r, c) => (nodes[key(r, c)] ||= { r, c, type: null, next: [], x: R.rnd(rng) * 0.5 - 0.25 });
  const starts = [];
  for (let p = 0; p < 6; p++) {
    let c = R.int(rng, COLS);
    if (p === 1) while (c === starts[0]) c = R.int(rng, COLS);
    starts.push(c);
    for (let r = 0; r < BOSS_ROW - 1; r++) {
      const n = get(r, c);
      let nc = Math.min(COLS - 1, Math.max(0, c + R.int(rng, 3) - 1));
      // Avoid crossing edges
      if (nc === c + 1 && nodes[key(r, c + 1)]?.next.includes(c)) nc = c;
      if (nc === c - 1 && nodes[key(r, c - 1)]?.next.includes(c)) nc = c;
      if (!n.next.includes(nc)) n.next.push(nc);
      c = nc;
    }
    get(BOSS_ROW - 1, c);
  }
  for (const n of Object.values(nodes)) if (n.r === BOSS_ROW - 1) n.next = [3];
  nodes[key(BOSS_ROW, 3)] = { r: BOSS_ROW, c: 3, type: 'boss', next: [], x: 0 };

  // Parents
  const parents = {};
  for (const n of Object.values(nodes)) for (const nc of n.next) (parents[key(n.r + 1, nc)] ||= []).push(n);

  const rows = [];
  for (let r = 0; r < BOSS_ROW; r++) rows.push(Object.values(nodes).filter((n) => n.r === r).sort((a, b) => a.c - b.c));
  for (let r = 0; r < BOSS_ROW; r++) {
    for (const n of rows[r]) {
      if (r === 0) { n.type = 'fight'; continue; }
      if (r === 8) { n.type = 'treasure'; continue; }
      if (r === BOSS_ROW - 1) { n.type = 'rest'; continue; }
      const par = parents[key(r, n.c)] || [];
      let opts = r < 3
        ? [['fight', 60], ['event', 35], ['shop', 5]]
        : [['fight', 42], ['event', 22], ['elite', r >= 5 ? 11 : 0], ['rest', r >= 5 && r !== BOSS_ROW - 2 ? 12 : 0], ['shop', 7]];
      opts = opts.filter(([t, w]) => w > 0 && !(t !== 'fight' && t !== 'event' && par.some((p) => p.type === t)));
      n.type = R.weighted(rng, opts);
    }
  }
  return nodes;
}

export function nodeAt(run, r, c) { return run.map[r + ',' + c]; }
export function reachable(run) {
  if (!run.pos) return Object.values(run.map).filter((n) => n.r === 0);
  const cur = nodeAt(run, run.pos.r, run.pos.c);
  if (!cur) return [];
  if (cur.r === BOSS_ROW - 1) return [nodeAt(run, BOSS_ROW, 3)];
  return cur.next.map((c) => nodeAt(run, cur.r + 1, c)).filter(Boolean);
}

/* ---------------- Deck helpers ---------------- */
export function addCard(run, id, up = 0) {
  run.uid++;
  const c = { uid: 'd' + run.uid, id, up };
  run.deck.push(c);
  return c;
}
export const cardName = (c) => CARDS[c.id].name + (c.up ? '+' : '');
export const canUpgradeCard = (c) => !c.up && ['atk', 'skl', 'pow'].includes(CARDS[c.id].type);
export const canRemoveCard = (c) => !CARDS[c.id].fixed;

export function gainRelic(run, id) {
  if (!id || run.relics.some((r) => r.id === id)) return;
  run.relics.push({ id });
  const def = RELICS[id];
  if (def.pickup) def.pickup(run, { fillPotions: () => { for (let i = 0; i < run.potions.length; i++) if (!run.potions[i]) run.potions[i] = randomPotion(run); } });
}

export function randomRelic(run, tier, rng = run.rng.reward) {
  const tiers = ['common', 'uncommon', 'rare'];
  if (!tier) tier = R.weighted(rng, [['common', 50], ['uncommon', 33], ['rare', 17]]);
  let i = tiers.indexOf(tier);
  const owned = new Set(run.relics.map((r) => r.id));
  for (let k = 0; k < 3; k++) {
    const t = tiers[(i + k) % 3];
    const pool = Object.values(RELICS).filter((r) => r.tier === t && !owned.has(r.id)
      && !(r.id === 'emberStone' && run.char !== 'lamp'));
    if (pool.length) return R.pick(rng, pool).id;
  }
  return null;
}

export function randomPotion(run, rng = run.rng.reward) {
  const ids = Object.keys(POTIONS).filter((id) => !(id === 'spark' && run.char !== 'storm') && !(id === 'ember' && run.char === 'storm' && R.rnd(rng) < 0.5));
  return R.pick(rng, ids);
}
export function addPotion(run, id) {
  const i = run.potions.indexOf(null);
  if (i < 0) return false;
  run.potions[i] = id;
  return true;
}

function rollRarity(run, kind, rng) {
  if (kind === 'boss') return 'rare';
  const x = R.rnd(rng) * 100;
  const rare = (kind === 'elite' ? 10 : 3) + run.rareBonus;
  const unc = kind === 'elite' ? 40 : 37;
  if (x < rare) { run.rareBonus = -2; return 'rare'; }
  if (x < rare + unc) return 'uncommon';
  run.rareBonus = Math.min(run.rareBonus + 1, 30);
  return 'common';
}

export function cardChoices(run, kind, n, rng = run.rng.reward, forceRarity = null) {
  const out = [];
  const upChance = run.act === 2 ? 0.15 : run.act === 3 ? 0.3 : 0;
  let guard = 0;
  while (out.length < n && guard++ < 100) {
    const rar = forceRarity || rollRarity(run, kind, rng);
    const id = R.pick(rng, cardPool(run.char, rar));
    if (out.some((c) => c.id === id)) continue;
    out.push({ id, up: rar !== 'rare' && R.rnd(rng) < upChance ? 1 : 0 });
  }
  return out;
}

/* ---------------- Node entry ---------------- */
export function enterNode(run, node) {
  run.pos = { r: node.r, c: node.c };
  run.path.push({ r: node.r, c: node.c });
  run.floor++;
  run.stats.floors = (run.stats.floors || 0) + 1;
  let type = node.type;
  if (type === 'event') {
    const x = R.rnd(run.rng.event);
    if (x < 0.14) type = 'fight';
    else if (x < 0.18) type = 'treasure';
  }
  run.sd = { nodeType: node.type };
  if (type === 'fight') startFight(run, 'fight');
  else if (type === 'elite') startFight(run, 'elite');
  else if (type === 'boss') startFight(run, 'boss');
  else if (type === 'rest') {
    run.screen = 'rest';
    run.sd = { done: false };
    if (run.relics.some((r) => r.id === 'kettle')) new Engine(run).heal(8);
  } else if (type === 'shop') { run.screen = 'shop'; run.sd = genShop(run); }
  else if (type === 'treasure') {
    run.screen = 'treasure';
    run.sd = { opened: false, gold: R.range(run.rng.reward, 25, 50), relic: randomRelic(run) };
  } else startEvent(run);
}

function pickEncounter(run, kind) {
  const act = ACTS[run.act];
  let pool;
  if (kind === 'boss') return [run.bossIds[run.act]];
  if (kind === 'elite') pool = act.elite;
  else pool = run.fights < 3 ? act.easy : act.hard;
  const opts = pool.filter((g) => !run.lastEnc.includes(g.join('+')));
  const g = R.pick(run.rng.map, opts.length ? opts : pool);
  run.lastEnc = [g.join('+'), ...run.lastEnc].slice(0, 2);
  return g;
}

export function startFight(run, kind, group = null, extra = {}) {
  if (!group) group = pickEncounter(run, kind);
  if (kind !== 'elite' && kind !== 'boss') run.fights++;
  run.screen = 'combat';
  run.sd = { kind, ...extra };
  const e = new Engine(run);
  e.start(kind, group);
  return e;
}

/* ---------------- After combat ---------------- */
export function combatWon(run) {
  const kind = run.combat.kind;
  const p = run.p;
  p.block = 0; p.st = {}; p.ja = {};
  const heal = (n) => { p.hp = Math.min(p.maxHp, p.hp + n); };
  for (const r of run.relics) { const h = RELICS[r.id].combatEnd; if (h) h(run, heal); }
  run.combat = null;
  const rng = run.rng.reward;
  const rewards = [];
  const coin = run.relics.some((r) => r.id === 'coin') ? 1.5 : 1;
  const gold = Math.round(coin * (kind === 'boss' ? R.range(rng, 90, 110) : kind === 'elite' ? R.range(rng, 30, 40) : R.range(rng, 12, 22)));
  rewards.push({ t: 'gold', n: gold });
  if (R.rnd(rng) * 100 < run.potionChance || kind === 'elite') { rewards.push({ t: 'potion', id: randomPotion(run) }); run.potionChance = Math.max(10, run.potionChance - 10); }
  else run.potionChance = Math.min(80, run.potionChance + 10);
  if (kind === 'elite' || run.sd?.relic) { const r = randomRelic(run); if (r) rewards.push({ t: 'relic', id: r }); }
  let n = 3;
  if (run.relics.some((r) => r.id === 'compass')) n++;
  if (run.relics.some((r) => r.id === 'heavyCrown')) n--;
  rewards.push({ t: 'cards', cards: cardChoices(run, kind, n) });
  if (kind === 'elite') run.stats.elites++;
  if (kind === 'boss') run.stats.bosses++;
  run.screen = 'reward';
  run.sd = { kind, rewards, open: null };
}

export function takeReward(run, i) {
  const rw = run.sd.rewards[i];
  if (!rw || rw.taken) return false;
  if (rw.t === 'gold') { run.gold += rw.n; run.stats.gold += rw.n; rw.taken = true; }
  else if (rw.t === 'potion') { if (!addPotion(run, rw.id)) return false; rw.taken = true; }
  else if (rw.t === 'relic') { gainRelic(run, rw.id); rw.taken = true; }
  else if (rw.t === 'cards') { run.sd.open = i; }
  return true;
}
export function pickRewardCard(run, i, ci) {
  const rw = run.sd.rewards[i];
  if (ci >= 0) { const c = rw.cards[ci]; addCard(run, c.id, c.up); }
  rw.taken = true;
  run.sd.open = null;
}

export function leaveRewards(run) {
  if (run.sd.kind === 'boss') {
    if (run.act >= 3) { run.screen = 'victory'; run.sd = null; return; }
    const owned = new Set(run.relics.map((r) => r.id));
    const pool = Object.values(RELICS).filter((r) => r.tier === 'boss' && !owned.has(r.id)).map((r) => r.id);
    R.shuffle(run.rng.reward, pool);
    run.screen = 'bossRelic';
    run.sd = { choices: pool.slice(0, 3) };
    return;
  }
  run.screen = 'map';
  run.sd = null;
}

export function chooseBossRelic(run, id) {
  if (id) gainRelic(run, id);
  const missing = run.p.maxHp - run.p.hp;
  run.p.hp += Math.round(missing * (run.asc >= 3 ? 0.5 : 0.75));
  startAct(run, run.act + 1);
}

/* ---------------- Rest ---------------- */
export function restHeal(run) {
  if (run.relics.some((r) => r.id === 'twinWick')) return false;
  let n = Math.round(run.p.maxHp * 0.3);
  if (run.relics.some((r) => r.id === 'bedroll')) n += 15;
  new Engine(run).heal(n);
  run.sd.done = true;
  run.sd.result = `You rest and recover ${n} HP.`;
  return true;
}

/* ---------------- Shop ---------------- */
function genShop(run) {
  const rng = run.rng.shop;
  const pool = (type) => Object.values(CARDS).filter((c) => c.char === run.char && c.type === type && c.rarity !== 'starter');
  const cards = [];
  for (const type of ['atk', 'atk', 'skl', 'skl', 'pow']) {
    for (let g = 0; g < 30; g++) {
      const rar = R.weighted(rng, [['common', 55], ['uncommon', 37], ['rare', 8]]);
      const opts = pool(type).filter((c) => (type === 'pow' ? c.rarity !== 'common' || true : true) && c.rarity === rar && !cards.some((x) => x.id === c.id));
      if (!opts.length) continue;
      const c = R.pick(rng, opts);
      const base = rar === 'common' ? 50 : rar === 'uncommon' ? 75 : 150;
      cards.push({ id: c.id, up: 0, price: Math.round(base * (0.9 + R.rnd(rng) * 0.2)) });
      break;
    }
  }
  const sale = R.int(rng, cards.length);
  if (cards[sale]) { cards[sale].price = Math.round(cards[sale].price / 2); cards[sale].sale = true; }
  const relics = [];
  for (let i = 0; i < 3; i++) {
    const tier = R.weighted(rng, [['common', 50], ['uncommon', 33], ['rare', 17]]);
    const id = randomRelic({ ...run, relics: run.relics.concat(relics.map((r) => ({ id: r.id }))) }, tier, rng);
    if (!id) continue;
    const t = RELICS[id].tier;
    const base = t === 'common' ? 150 : t === 'uncommon' ? 230 : 290;
    relics.push({ id, price: Math.round(base * (0.92 + R.rnd(rng) * 0.16)) });
  }
  const potions = [];
  for (let i = 0; i < 3; i++) potions.push({ id: randomPotion(run, rng), price: R.range(rng, 48, 72) });
  return { cards, relics, potions, removed: false };
}

export function buy(run, kind, i) {
  const sd = run.sd;
  const item = sd[kind][i];
  if (!item || item.sold || run.gold < item.price) return false;
  if (kind === 'potions' && !addPotion(run, item.id)) return false;
  if (kind === 'cards') addCard(run, item.id, item.up);
  if (kind === 'relics') gainRelic(run, item.id);
  run.gold -= item.price;
  item.sold = true;
  return true;
}

/* ---------------- Deck pick (upgrade / remove / transform) ---------------- */
export function pickableCards(run, mode) {
  if (mode === 'upgrade') return run.deck.filter(canUpgradeCard);
  if (mode === 'duplicate') return run.deck.filter((c) => ['atk', 'skl', 'pow'].includes(CARDS[c.id].type));
  return run.deck.filter(canRemoveCard);
}

export function applyPick(run, uid) {
  const pk = run.pick;
  const idx = run.deck.findIndex((c) => c.uid === uid);
  if (!pk || idx < 0) return false;
  const card = run.deck[idx];
  const cost = pk.cost || {};
  if (cost.gold) run.gold -= cost.gold;
  if (cost.hp) run.p.hp = Math.max(1, run.p.hp - cost.hp);
  if (pk.mode === 'upgrade') card.up = 1;
  else if (pk.mode === 'remove') run.deck.splice(idx, 1);
  else if (pk.mode === 'duplicate') addCard(run, card.id, card.up);
  else if (pk.mode === 'transform') {
    run.deck.splice(idx, 1);
    const rar = R.weighted(run.rng.event, [['common', 50], ['uncommon', 40], ['rare', 10]]);
    const ids = cardPool(run.char, rar).filter((x) => x !== card.id);
    const nc = addCard(run, R.pick(run.rng.event, ids));
    pk.result = CARDS[nc.id].name;
  }
  if (pk.source === 'shop') { run.gold -= run.removeCost; run.removeCost += 25; run.sd.removed = true; }
  if (pk.source === 'rest') { run.sd.done = true; run.sd.result = `${cardName(card)} upgraded.`; }
  if (pk.source === 'event') {
    run.sd.phase = 'done';
    run.sd.outcome = pk.text + (pk.result ? ` (${card.id && CARDS[card.id].name} became ${pk.result}.)` : '');
  }
  run.pick = null;
  return true;
}

/* ---------------- Events ---------------- */
function startEvent(run) {
  const pool = EVENTS.filter((ev) => ev.acts.includes(run.act) && !run.seenEvents.includes(ev.id));
  const list = pool.length ? pool : EVENTS.filter((ev) => ev.acts.includes(run.act));
  const ev = R.pick(run.rng.event, list);
  run.seenEvents.push(ev.id);
  run.screen = 'event';
  run.sd = { id: ev.id, phase: 'choose', outcome: null };
}

export function eventApi(run) {
  const rng = run.rng.event;
  const api = {
    run,
    rand: () => R.rnd(rng),
    gold: (n) => { run.gold = Math.max(0, run.gold + n); },
    heal: (n) => { run.p.hp = Math.min(run.p.maxHp, run.p.hp + n); },
    hurt: (n) => { run.p.hp = Math.max(1, run.p.hp - n); },
    maxHp: (n) => { run.p.maxHp = Math.max(1, run.p.maxHp + n); run.p.hp = Math.min(run.p.maxHp, Math.max(1, run.p.hp + Math.max(0, n))); },
    addCard: (id, up = 0) => addCard(run, id, up),
    relic: (tier = null) => { const id = randomRelic(run, tier, rng); if (!id) { run.gold += 50; return '50 gold'; } gainRelic(run, id); return RELICS[id].name; },
    potion: () => addPotion(run, randomPotion(run, rng)),
    potionId: (id) => addPotion(run, id),
    canUpgrade: () => run.deck.some(canUpgradeCard),
    canRemove: () => run.deck.some(canRemoveCard),
    upgradeRandom: (n) => {
      const opts = R.shuffle(rng, run.deck.filter(canUpgradeCard)).slice(0, n);
      opts.forEach((c) => { c.up = 1; });
      return opts.map((c) => CARDS[c.id].name).join(', ');
    },
    upgradeStarters: () => {
      const opts = run.deck.filter((c) => canUpgradeCard(c) && CARDS[c.id].rarity === 'starter');
      opts.forEach((c) => { c.up = 1; });
      return opts.length;
    },
    randomCards: (rar, n) => {
      const out = [];
      let g = 0;
      while (out.length < n && g++ < 50) {
        const r = rar || R.weighted(rng, [['common', 45], ['uncommon', 40], ['rare', 15]]);
        const id = R.pick(rng, cardPool(run.char, r));
        if (!out.some((c) => c.id === id)) out.push({ id, up: 0 });
      }
      return out;
    },
  };
  return api;
}

export function eventChoices(run) {
  const ev = EVENTS.find((x) => x.id === run.sd.id);
  return ev.choices(eventApi(run));
}

export function chooseEvent(run, i) {
  const ch = eventChoices(run)[i];
  if (!ch || ch.disabled) return null;
  const out = ch.go(eventApi(run)) || { text: '' };
  if (out.pick) {
    run.pick = { mode: out.pick.mode, cost: out.pick.cost, source: 'event', text: out.text };
    return out;
  }
  if (out.cards) { run.sd.phase = 'cards'; run.sd.cards = out.cards; run.sd.outcome = out.text; return out; }
  if (out.fight !== undefined) {
    const group = out.fight === 'elite' ? null : out.fight;
    startFight(run, out.fight === 'elite' ? 'elite' : 'fight', group, { relic: !!out.relic });
    return out;
  }
  run.sd.phase = 'done';
  run.sd.outcome = out.text;
  return out;
}

export function eventPickCard(run, ci) {
  if (ci >= 0) { const c = run.sd.cards[ci]; addCard(run, c.id, c.up); }
  run.sd.phase = 'done';
}

export function finishNode(run) {
  run.screen = 'map';
  run.sd = null;
}

export function score(run, won) {
  return run.floor * 5 + (run.stats.elites || 0) * 25 + (run.stats.bosses || 0) * 100 + (won ? 250 : 0) + run.asc * 50;
}

export function openTreasure(run) {
  const sd = run.sd;
  if (sd.opened) return;
  sd.opened = true;
  run.gold += sd.gold;
  run.stats.gold += sd.gold;
  if (sd.relic) gainRelic(run, sd.relic);
}
