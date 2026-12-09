// HTML builders. Pure functions of state; main.js wires up input.
import { CARDS, CHARS, KEYWORDS, val } from './data/cards.js';
import { ENEMIES, ACTS } from './data/enemies.js';
import { RELICS, POTIONS } from './data/relics.js';
import { EVENTS } from './data/events.js';
import * as Run from './run.js';

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const ST = {
  str: ['💪', 'Strength', (n) => (n >= 0 ? `Attacks deal ${n} more damage.` : `Attacks deal ${-n} less damage.`)],
  dex: ['🤸', 'Dexterity', (n) => `Cards give ${n} more Block.`],
  weak: ['🥀', 'Weak', (n) => `Deals 25% less attack damage. ${n} turn(s).`, 1],
  vuln: ['💔', 'Vulnerable', (n) => `Takes 50% more attack damage. ${n} turn(s).`, 1],
  frail: ['🦴', 'Frail', (n) => `Cards give 25% less Block. ${n} turn(s).`, 1],
  burn: ['🔥', 'Burn', (n) => `Takes ${n} damage at the start of its turn (ignores Block), then Burn goes down by 1.`, 1],
  thorns: ['🌵', 'Thorns', (n) => `Attackers take ${n} damage.`],
  plated: ['🔩', 'Plated', (n) => `Gains ${n} Block at the end of each turn.`],
  rising: ['📈', 'Rising', (n) => `Gains ${n} Strength at the end of each turn.`],
  kindling: ['🪵', 'Kindling', (n) => `Whenever you apply Burn, apply ${n} more.`],
  blaze: ['☀️', 'Blaze Form', (n) => `At the start of your turn, apply ${n} Burn to ALL enemies.`],
  unbreak: ['🗿', 'Unbreakable', () => 'Block does not expire.'],
  bulwark: ['🕯️', 'Lantern Ward', (n) => `At the end of your turn, gain ${n} Block.`],
  eternal: ['♾️', 'Eternal Flame', (n) => `Gain ${n} extra Energy each turn.`],
  echo: ['🔁', 'Echo', () => 'Your next Attack this turn is played twice.'],
  nextDraw: ['📥', 'Draw Next Turn', (n) => `Draw ${n} more card(s) next turn.`],
  nextEnergy: ['🔋', 'Energy Next Turn', (n) => `Gain ${n} more Energy next turn.`],
  wildfire: ['🌲', 'Wildfire', () => 'When an enemy dies, its Burn spreads to ALL other enemies.'],
  charge: ['⚡', 'Charge', (n) => `${n} Charge stored. Discharge cards spend it all. Lost after combat.`],
  dynamo: ['⚙️', 'Dynamo', (n) => `Gain ${n} Charge at the start of your turn.`],
  conductor: ['🎼', 'Conductor', (n) => `Whenever you Discharge, gain ${n} Block per Charge spent.`],
  shell: ['🐚', 'Storm Shell', (n) => `At the end of your turn, gain ${n} Block plus your Charge.`],
  tesla: ['🗼', 'Tesla Coil', (n) => `At the end of your turn, deal ${n} damage to a random enemy for every 4 Charge.`],
  thunderhead: ['🌪️', 'Thunderhead', (n) => `Whenever you gain Charge, deal ${n} damage to ALL enemies per Charge gained.`],
  supercond: ['🧊', 'Superconductor', () => 'Discharge does not spend your Charge.'],
};

const INTENT = { def: ['🛡️', 'Block'], buff: ['💪', 'Buff'], debuff: ['🌀', 'Debuff'], summon: ['📯', 'Summon'], sleep: ['💤', 'Sleeping'], unknown: ['❔', 'Unknown'] };
const TYPE = { atk: 'Attack', skl: 'Skill', pow: 'Power', status: 'Status', curse: 'Curse' };
export const NODE = {
  fight: ['⚔️', 'Fight'], elite: ['😈', 'Elite'], rest: ['🔥', 'Rest'], shop: ['🛒', 'Shop'],
  event: ['❓', 'Unknown'], treasure: ['💰', 'Treasure'], boss: ['👑', 'Boss'],
};

/* ---------------- Cards ---------------- */
const KW_RE = new RegExp(`\\b(${Object.keys(KEYWORDS).join('|')})\\b`, 'g');

export function cardCost(card) {
  const def = CARDS[card.id];
  const c = val(def.cost, card.up);
  return c === null || c === undefined ? null : Math.max(0, c + (card.costMod || 0));
}

export function cardTextHTML(card, eng) {
  const def = CARDS[card.id];
  const up = card.up;
  let v = { d: val(def.d, up), b: val(def.b, up), m: val(def.m, up) };
  if (v.d !== undefined && card.bonus) v.d += card.bonus;
  if (eng && eng.c && def.dyn) Object.assign(v, def.dyn(eng, card));
  const base = { d: val(def.d, 0), b: val(def.b, 0), m: val(def.m, 0) };
  let shown = { ...v };
  if (eng && eng.c) {
    if (v.d !== undefined) shown.d = eng.attackDmg(eng.p, null, v.d);
    if (v.b !== undefined) shown.b = eng.blockAmt(v.b);
  }
  const live = !!(eng && eng.c);
  // [..] segments are only shown in combat (e.g. live values of dynamic cards).
  let t = esc(val(def.text, up)).replace(/\[(.*?)\]/g, live ? '$1' : '').replace(KW_RE, '<span class="kw">$1</span>');
  t = t.replace(/\{(d|b|m)\}/g, (_, k) => {
    const n = shown[k];
    let cls = '';
    if (n > v[k]) cls = 'buffed'; else if (n < v[k]) cls = 'nerfed';
    else if (up && base[k] !== undefined && v[k] !== base[k]) cls = 'upval';
    return `<b class="${cls}">${n}</b>`;
  });
  const kws = [];
  if (val(def.exhaust, up)) kws.push('Exhaust');
  if (def.ethereal) kws.push('Ethereal');
  if (def.retain) kws.push('Retain');
  if (def.innate) kws.push('Innate');
  if (kws.length) t += ' ' + kws.map((k) => `<span class="kw">${k}.</span>`).join(' ');
  return t;
}

export function cardHTML(card, opt = {}) {
  const def = CARDS[card.id];
  const cost = cardCost(card);
  const cls = ['card', 't-' + def.type, 'r-' + def.rarity];
  if (card.up) cls.push('up');
  if (opt.playable) cls.push('playable');
  if (opt.cls) cls.push(opt.cls);
  const costCls = opt.eng && cost !== null && cost > opt.eng.c.energy ? 'cost short' : 'cost';
  const upCost = card.up && val(def.cost, 0) !== val(def.cost, 1) ? ' upval' : '';
  return `<div class="${cls.join(' ')}" ${opt.attrs || ''}>
    ${cost === null ? '' : `<div class="${costCls}${upCost}">${cost}</div>`}
    <div class="cname${def.name.length > 11 ? ' long' : ''}">${esc(def.name)}${card.up ? '+' : ''}</div>
    <div class="art">${def.art}</div>
    <div class="ctype">${TYPE[def.type]}${def.rarity !== 'starter' && def.rarity !== 'special' ? ' · ' + def.rarity : ''}</div>
    <div class="ctext"><span>${cardTextHTML(card, opt.eng)}</span></div>
  </div>`;
}

export function keywordsFor(card) {
  const def = CARDS[card.id];
  const text = val(def.text, card.up) + (val(def.exhaust, card.up) ? ' Exhaust' : '') + (def.type === 'status' ? ' Soot' : '');
  const found = new Set();
  for (const k of Object.keys(KEYWORDS)) if (new RegExp(`\\b${k}\\b`).test(text)) found.add(k);
  return [...found].map((k) => `<div class="gl"><b>${k}</b> ${esc(KEYWORDS[k])}</div>`).join('');
}

/* ---------------- Top bar ---------------- */
export function topbar(run, prof) {
  const p = run.p;
  const pots = run.potions.map((id, i) => id
    ? `<button class="pot" data-act="potion" data-i="${i}">${POTIONS[id].emoji}</button>`
    : `<button class="pot empty" data-act="potion" data-i="${i}"></button>`).join('');
  const relics = run.relics.map((r, i) => {
    const d = RELICS[r.id];
    const n = r.id === 'tally' ? `<i>${r.n || 0}</i>` : (r.used ? '<i>✗</i>' : '');
    return `<button class="relic" data-act="relic" data-i="${i}">${d.emoji}${n}</button>`;
  }).join('');
  const hp = run.combat ? p.hp : p.hp;
  return `<div class="topbar">
    <button class="tb-btn" data-act="menu" aria-label="Menu">☰</button>
    <div class="tb-stat hp" data-act="hpinfo">❤️ <b>${hp}</b>/${p.maxHp}</div>
    <div class="tb-stat gold">🪙 <b>${run.gold}</b></div>
    <div class="pots">${pots}</div>
    <div class="tb-floor">${esc(ACTS[run.act].name)} · <b>${run.floor}</b></div>
    <button class="tb-btn deck" data-act="deck">🃏 <b>${run.deck.length}</b></button>
    <div class="relics">${relics}</div>
  </div>`;
}

/* ---------------- Combat ---------------- */
function statusesHTML(cr) {
  return Object.entries(cr.st).filter(([k, n]) => ST[k] && n).map(([k, n]) => {
    const [icon, , , bad] = ST[k];
    const neg = bad || (k === 'str' && n < 0);
    const shown = ['unbreak', 'wildfire', 'supercond'].includes(k) ? '' : n;
    return `<span class="st ${neg ? 'bad' : 'good'}">${icon}<b>${shown}</b></span>`;
  }).join('');
}

export function intentHTML(eng, me) {
  const it = eng.intentOf(me);
  if (!it) return '';
  let s = '';
  if (it.dmg !== undefined) s += `<span class="atk">⚔️<b>${it.dmg}${it.hits > 1 ? '×' + it.hits : ''}</b></span>`;
  for (const i of it.icons) s += `<span>${INTENT[i][0]}</span>`;
  return s;
}
export function intentText(eng, me) {
  const it = eng.intentOf(me);
  if (!it) return '';
  const parts = [];
  if (it.dmg !== undefined) parts.push(`attack for ${it.dmg}${it.hits > 1 ? ` × ${it.hits} (${it.dmg * it.hits} total)` : ''}`);
  for (const i of it.icons) parts.push({ def: 'gain Block', buff: 'buff itself', debuff: 'weaken you', summon: 'call for help', sleep: 'do nothing', unknown: 'do something unknown' }[i]);
  return `<b>${esc(it.name)}</b>: intends to ${parts.join(', ')}.`;
}

function incomingHTML(eng, p) {
  if (!eng.c || eng.c.phase !== 'player') return '';
  let n = 0;
  for (const me of eng.alive()) {
    const it = eng.intentOf(me);
    if (it && it.dmg !== undefined) n += it.dmg * it.hits;
  }
  if (!n) return '';
  const net = Math.max(0, n - p.block);
  return `<span class="inc ${net ? '' : 'safe'}" title="Incoming damage">${net ? `⚠️ <b>${net}</b>` : '✅ <b>0</b>'}<small>${net ? 'incoming' : 'all blocked'}</small></span>`;
}

function creatureHTML(eng, cr, isPlayer, run, ui) {
  const def = isPlayer ? CHARS[run.char] : ENEMIES[cr.id];
  const pct = Math.max(0, Math.min(100, (cr.hp / cr.maxHp) * 100));
  const cls = ['cr', isPlayer ? 'player' : 'enemy'];
  if (!isPlayer && def.boss) cls.push('boss');
  if (!isPlayer && def.elite) cls.push('elite');
  if (!isPlayer && ui.targeting) cls.push('targetable');
  if (cr.block) cls.push('blocking');
  return `<div class="${cls.join(' ')}" data-uid="${cr.uid}" ${isPlayer ? 'data-act="selfinfo"' : 'data-act="enemy"'}>
    ${isPlayer ? `<div class="intent incoming">${incomingHTML(eng, cr)}</div>` : `<div class="intent">${intentHTML(eng, cr)}</div>`}
    <div class="avatar">${def.emoji}${def.badge ? `<span class="badge">${def.badge}</span>` : ''}</div>
    <div class="crname">${esc(isPlayer ? def.name.replace('The ', '') : def.name)}</div>
    <div class="hpbar"><div class="fill" style="width:${pct}%"></div>
      ${cr.block ? `<div class="blk">🛡️<b>${cr.block}</b></div>` : ''}
      <span class="hptxt">${Math.max(0, cr.hp)}/${cr.maxHp}</span></div>
    <div class="sts">${statusesHTML(cr)}</div>
  </div>`;
}

export function combatHTML(run, eng, ui, prof) {
  const c = run.combat;
  const enemies = c.enemies.filter((x) => !x.dead);
  const sel = ui.sel !== null ? c.hand[ui.sel] : null;
  const selDef = sel ? CARDS[sel.id] : null;
  ui.targeting = (selDef && selDef.target === 'enemy') || (ui.potSel !== null && POTIONS[run.potions[ui.potSel]]?.target === 'enemy');
  let hint = '';
  if (c.phase === 'enemy') hint = 'Enemy turn…';
  else if (ui.potSel !== null) hint = 'Tap an enemy to use the potion';
  else if (sel && selDef.target === 'enemy') hint = 'Tap an enemy, or drag the card onto one';
  else if (sel) hint = 'Tap the card again (or drag it up) to play';
  else if (c.turn === 1 && run.floor <= 1) hint = 'Tap a card to select it. Hold for details.';
  const playerTurn = c.phase === 'player';
  return `<div class="screen combat ${playerTurn ? '' : 'busy'} ${enemies.length > 3 ? 'crowded' : ''}">
    ${topbar(run, prof)}
    <div class="field" data-act="field">
      <div class="side pside">${creatureHTML(eng, run.p, true, run, ui)}</div>
      <div class="side eside">${enemies.map((e) => creatureHTML(eng, e, false, run, ui)).join('')}</div>
    </div>
    <div class="controls">
      <div class="energy ${c.energy ? '' : 'empty'}"><b>${c.energy}</b><small>energy</small></div>
      <button class="pile" data-act="pile" data-pile="draw">📚<b>${c.draw.length}</b><small>draw</small></button>
      <div class="hint">${hint}</div>
      <button class="pile" data-act="pile" data-pile="discard">♻️<b>${c.discard.length}</b><small>discard</small></button>
      ${c.exhaust.length ? `<button class="pile" data-act="pile" data-pile="exhaust">💨<b>${c.exhaust.length}</b><small>exhaust</small></button>` : ''}
      <button class="endturn ${playerTurn && !c.hand.some((x) => eng.canPlay(x)) ? 'ready' : ''}" data-act="endturn" ${playerTurn ? '' : 'disabled'}>${playerTurn ? 'End Turn' : '…'}</button>
    </div>
    <div class="hand" id="hand">${c.hand.map((card, i) => `<div class="slot" data-i="${i}" data-uid="${card.uid}">${cardHTML(card, { eng, playable: playerTurn && eng.canPlay(card), cls: ui.sel === i ? 'sel' : '' })}</div>`).join('')}</div>
  </div>`;
}

/* ---------------- Map ---------------- */
const ROWH = 84;
export function mapHTML(run, prof) {
  const reach = new Set(Run.reachable(run).map((n) => n.r + ',' + n.c));
  const visited = new Set(run.path.map((p) => p.r + ',' + p.c));
  const H = (Run.BOSS_ROW + 1) * ROWH + 60;
  const pos = (n) => ({ x: n.type === 'boss' ? 50 : ((n.c + 0.5 + n.x * 0.7) / 7) * 100, y: (Run.BOSS_ROW - n.r) * ROWH + (n.type === 'boss' ? 50 : 40) });
  let lines = '';
  const nodes = Object.values(run.map);
  for (const n of nodes) {
    const a = pos(n);
    const nexts = n.r === Run.BOSS_ROW - 1 ? [Run.nodeAt(run, Run.BOSS_ROW, 3)] : n.next.map((c) => Run.nodeAt(run, n.r + 1, c));
    for (const m of nexts) {
      if (!m) continue;
      const b = pos(m);
      const k1 = n.r + ',' + n.c, k2 = m.r + ',' + m.c;
      const walked = visited.has(k1) && visited.has(k2) && run.path.some((p, i) => i > 0 && p.r === m.r && p.c === m.c && run.path[i - 1].r === n.r && run.path[i - 1].c === n.c);
      const live = run.pos && run.pos.r === n.r && run.pos.c === n.c && reach.has(k2);
      lines += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${walked ? 'walked' : live ? 'live' : ''}"/>`;
    }
  }
  const btns = nodes.map((n) => {
    const p = pos(n);
    const k = n.r + ',' + n.c;
    const [icon, label] = NODE[n.type];
    const bossIcon = n.type === 'boss' ? ENEMIES[run.bossIds[run.act]].emoji : icon;
    const cls = ['node', 'n-' + n.type];
    if (reach.has(k)) cls.push('reach');
    if (visited.has(k)) cls.push('visited');
    if (run.pos && run.pos.r === n.r && run.pos.c === n.c) cls.push('here');
    return `<button class="${cls.join(' ')}" style="left:${p.x}%;top:${p.y}px" data-act="node" data-k="${k}" aria-label="${label}">${bossIcon}</button>`;
  }).join('');
  const legend = Object.entries(NODE).filter(([k]) => k !== 'boss').map(([, [i, l]]) => `<span>${i} ${l}</span>`).join('');
  return `<div class="screen map-screen">
    ${topbar(run, prof)}
    <div class="legend">${legend}</div>
    <div class="map-wrap" id="mapwrap"><div class="map" style="height:${H}px">
      <svg class="map-lines" viewBox="0 0 100 ${H}" preserveAspectRatio="none" style="height:${H}px">${lines}</svg>
      ${btns}
      <div class="map-title" style="top:${H - 26}px">${esc(ACTS[run.act].name)} — Act ${run.act}</div>
    </div></div>
  </div>`;
}

/* ---------------- Panels ---------------- */
function panel(run, prof, inner, cls = '') {
  return `<div class="screen panel-screen ps-${cls}">${topbar(run, prof)}<div class="panel-wrap"><div class="panel">${inner}</div></div></div>`;
}

export function rewardHTML(run, prof) {
  const sd = run.sd;
  if (sd.open !== null && sd.open !== undefined) {
    const rw = sd.rewards[sd.open];
    return panel(run, prof, `<h2>Choose a card</h2>
      <div class="cardrow">${rw.cards.map((c, i) => `<div class="pickcard" data-act="rewardcard" data-i="${i}">${cardHTML(c, { cls: 'big' })}</div>`).join('')}</div>
      <div class="row"><button class="btn ghost" data-act="rewardcard" data-i="-1">Skip</button><button class="btn ghost" data-act="rewardback">Back</button></div>`, 'reward');
  }
  const items = sd.rewards.map((rw, i) => {
    let label = '';
    if (rw.t === 'gold') label = `🪙 ${rw.n} Gold`;
    else if (rw.t === 'potion') label = `${POTIONS[rw.id].emoji} ${esc(POTIONS[rw.id].name)} <small>${esc(POTIONS[rw.id].text)}</small>`;
    else if (rw.t === 'relic') label = `${RELICS[rw.id].emoji} ${esc(RELICS[rw.id].name)} <small>${esc(RELICS[rw.id].text)}</small>`;
    else label = `🃏 Add a card to your deck`;
    const full = rw.t === 'potion' && !rw.taken && !run.potions.includes(null);
    return `<button class="reward ${rw.taken ? 'taken' : ''}" data-act="reward" data-i="${i}" ${rw.taken ? 'disabled' : ''}>${label}${full ? '<small class="warn">Potion slots full: use or discard one first</small>' : ''}</button>`;
  }).join('');
  const title = sd.kind === 'boss' ? 'Boss defeated!' : sd.kind === 'elite' ? 'Elite defeated!' : 'Victory!';
  return panel(run, prof, `<h2>${title}</h2><div class="rewards">${items}</div>
    <div class="row"><button class="btn primary" data-act="leavereward">${sd.kind === 'boss' && run.act >= 3 ? 'Claim victory' : 'Continue'}</button></div>`, 'reward');
}

export function restHTML(run, prof) {
  const sd = run.sd;
  const noHeal = run.relics.some((r) => r.id === 'twinWick');
  let n = Math.round(run.p.maxHp * 0.3) + (run.relics.some((r) => r.id === 'bedroll') ? 15 : 0);
  const body = sd.done
    ? `<p class="big-text">${esc(sd.result)}</p><div class="row"><button class="btn primary" data-act="finish">Continue</button></div>`
    : `<p>The fire is warm. You have time for one thing.</p>
      <div class="choices">
        <button class="choice" data-act="rest" ${noHeal ? 'disabled' : ''}><span class="ci">🛌</span><b>Rest</b><small>${noHeal ? 'Twin Wick prevents resting.' : `Heal ${n} HP.`}</small></button>
        <button class="choice" data-act="smith" ${run.deck.some(Run.canUpgradeCard) ? '' : 'disabled'}><span class="ci">⚒️</span><b>Smith</b><small>Upgrade a card.</small></button>
      </div>`;
  return panel(run, prof, `<div class="art-big">🔥</div><h2>Rest Site</h2>${body}`, 'rest');
}

export function shopHTML(run, prof) {
  const sd = run.sd;
  const price = (p, sold) => `<div class="price ${run.gold < p ? 'short' : ''}">${sold ? 'Sold' : `🪙 ${p}`}</div>`;
  const cards = sd.cards.map((it, i) => `<div class="shopitem ${it.sold ? 'sold' : ''}" data-act="buy" data-kind="cards" data-i="${i}">
      ${cardHTML(it)}${it.sale && !it.sold ? '<div class="sale">SALE</div>' : ''}${price(it.price, it.sold)}</div>`).join('');
  const relics = sd.relics.map((it, i) => `<div class="shopitem relicitem ${it.sold ? 'sold' : ''}" data-act="buy" data-kind="relics" data-i="${i}">
      <div class="relicbig">${RELICS[it.id].emoji}</div><b>${esc(RELICS[it.id].name)}</b><small>${esc(RELICS[it.id].text)}</small>${price(it.price, it.sold)}</div>`).join('');
  const pots = sd.potions.map((it, i) => `<div class="shopitem relicitem ${it.sold ? 'sold' : ''}" data-act="buy" data-kind="potions" data-i="${i}">
      <div class="relicbig">${POTIONS[it.id].emoji}</div><b>${esc(POTIONS[it.id].name)}</b><small>${esc(POTIONS[it.id].text)}</small>${price(it.price, it.sold)}</div>`).join('');
  const rem = `<div class="shopitem relicitem ${sd.removed ? 'sold' : ''}" data-act="removecard">
      <div class="relicbig">🗑️</div><b>Remove a card</b><small>Take one card out of your deck for good.</small>${price(run.removeCost, sd.removed)}</div>`;
  return `<div class="screen shop-screen">${topbar(run, prof)}
    <div class="shop-scroll">
      <div class="shop-head"><span class="art-mid">🛒</span><h2>Merchant</h2><button class="btn primary" data-act="finish">Leave</button></div>
      <div class="shopgrid cards">${cards}</div>
      <div class="shopgrid small">${relics}${pots}${rem}</div>
    </div></div>`;
}

export function eventHTML(run, prof) {
  const sd = run.sd;
  const ev = EVENTS.find((x) => x.id === sd.id);
  let body;
  if (sd.phase === 'choose') {
    const ch = Run.eventChoices(run);
    body = `<p>${esc(ev.text)}</p><div class="evchoices">${ch.map((c, i) => `<button class="evchoice" data-act="evchoice" data-i="${i}" ${c.disabled ? 'disabled' : ''}><b>${esc(c.label)}</b><small>${esc(c.desc)}</small></button>`).join('')}</div>`;
  } else if (sd.phase === 'cards') {
    body = `<p>${esc(sd.outcome || '')}</p><h3>Choose a card</h3><div class="cardrow">${sd.cards.map((c, i) => `<div class="pickcard" data-act="evcard" data-i="${i}">${cardHTML(c, { cls: 'big' })}</div>`).join('')}</div>
      <div class="row"><button class="btn ghost" data-act="evcard" data-i="-1">Skip</button></div>`;
  } else {
    body = `<p class="big-text">${esc(sd.outcome || '')}</p><div class="row"><button class="btn primary" data-act="finish">Continue</button></div>`;
  }
  return panel(run, prof, `<div class="art-big">${ev.art}</div><h2>${esc(ev.title)}</h2>${body}`, 'event');
}

export function treasureHTML(run, prof) {
  const sd = run.sd;
  const body = sd.opened
    ? `<div class="art-big">🎁</div><h2>Treasure</h2><p class="big-text">🪙 ${sd.gold} gold${sd.relic ? `<br>${RELICS[sd.relic].emoji} <b>${esc(RELICS[sd.relic].name)}</b><br><small>${esc(RELICS[sd.relic].text)}</small>` : ''}</p>
       <div class="row"><button class="btn primary" data-act="finish">Continue</button></div>`
    : `<div class="art-big chest" data-act="opentreasure">🧰</div><h2>Treasure</h2><p>A chest sits in the clearing.</p>
       <div class="row"><button class="btn primary" data-act="opentreasure">Open it</button></div>`;
  return panel(run, prof, body, 'treasure');
}

export function bossRelicHTML(run, prof) {
  const items = run.sd.choices.map((id) => `<button class="choice relicchoice" data-act="bossrelic" data-id="${id}"><span class="ci">${RELICS[id].emoji}</span><b>${esc(RELICS[id].name)}</b><small>${esc(RELICS[id].text)}</small></button>`).join('');
  return panel(run, prof, `<div class="art-big">👑</div><h2>Boss Relic</h2><p>Choose one. Then on to Act ${run.act + 1}: ${esc(ACTS[run.act + 1].name)}.</p>
    <div class="choices three">${items}</div><div class="row"><button class="btn ghost" data-act="bossrelic" data-id="">Skip</button></div>`, 'bossrelic');
}

export function endHTML(run, won) {
  const s = run.stats;
  const mins = Math.round((Date.now() - s.started) / 60000);
  return `<div class="screen end-screen ${won ? 'won' : 'lost'}"><div class="panel-wrap"><div class="panel">
    <div class="art-big">${won ? '🌅' : '🕯️'}</div>
    <h1>${won ? 'The Gloam Is Broken' : 'Your Light Goes Out'}</h1>
    <p>${won ? 'You reached the top of the Starless Peak and the dawn came back with you.' : `Fell in ${esc(ACTS[run.act].name)}, floor ${run.floor}.`}</p>
    <div class="statgrid">
      <div><b>${Run.score(run, won)}</b><small>score</small></div>
      <div><b>${run.floor}</b><small>floors</small></div>
      <div><b>${s.kills || 0}</b><small>kills</small></div>
      <div><b>${s.elites || 0}</b><small>elites</small></div>
      <div><b>${s.cardsPlayed || 0}</b><small>cards played</small></div>
      <div><b>${s.dmgDealt || 0}</b><small>damage dealt</small></div>
      <div><b>${run.deck.length}</b><small>deck size</small></div>
      <div><b>${mins}</b><small>minutes</small></div>
    </div>
    <div class="row"><button class="btn ghost" data-act="enddeck">View deck</button><button class="btn primary" data-act="endrun">Back to title</button></div>
  </div></div></div>`;
}

/* ---------------- Title & meta ---------------- */
export function titleHTML(run, prof) {
  const cont = run && !['dead', 'victory'].includes(run.screen)
    ? `<button class="btn primary big" data-act="continue">Continue<small>${esc(CHARS[run.char].name)} · Act ${run.act} · Floor ${run.floor}${run.asc ? ' · Gloom ' + run.asc : ''}</small></button>` : '';
  return `<div class="screen title-screen">
    <a class="back-link" href="../../index.html" aria-label="Back to Flight Arcade">‹</a>
    <div class="title-inner">
      <div class="logo">🏮</div>
      <h1>Lanternfall</h1>
      <p class="tag">Climb the Gloam. Build your deck. Keep the light.</p>
      <div class="title-btns">
        ${cont}
        <button class="btn ${cont ? '' : 'primary'} big" data-act="newrun">New Run</button>
        <div class="row"><button class="btn ghost" data-act="stats">Stats</button><button class="btn ghost" data-act="help">How to play</button><button class="btn ghost" data-act="settings">Settings</button></div>
      </div>
    </div>
  </div>`;
}

export function newRunHTML(prof, sel) {
  const chars = Object.values(CHARS).map((ch) => {
    const st = prof.byChar[ch.id] || {};
    return `<button class="charpick ${sel.char === ch.id ? 'on' : ''}" data-act="pickchar" data-id="${ch.id}" style="--acc:${ch.accent}">
      <div class="charemoji">${ch.emoji}</div><b>${esc(ch.name)}</b><small>${esc(ch.blurb)}</small>
      <small class="dim">❤️ ${ch.hp} · Wins ${st.wins || 0}/${st.runs || 0}</small></button>`;
  }).join('');
  const maxG = Math.min(5, prof.unlocked[sel.char] || 0);
  const g = Math.min(sel.asc, maxG);
  const gl = Run.GLOOM.slice(1, g + 1).map((t, i) => `<li>${i + 1}. ${esc(t)}</li>`).join('');
  return `<div class="screen title-screen newrun"><div class="panel-wrap"><div class="panel">
    <h2>Choose your climber</h2>
    <div class="charrow">${chars}</div>
    <div class="gloom">
      <div class="gloomrow"><b>Gloom level</b>
        <button class="btn ghost sq" data-act="asc" data-d="-1" ${g <= 0 ? 'disabled' : ''}>−</button>
        <span class="glevel">${g}</span>
        <button class="btn ghost sq" data-act="asc" data-d="1" ${g >= maxG ? 'disabled' : ''}>+</button>
      </div>
      <small class="dim">${maxG < 5 ? `Win at Gloom ${maxG} with this climber to unlock Gloom ${maxG + 1}.` : 'All Gloom levels unlocked.'}</small>
      ${gl ? `<ul>${gl}</ul>` : '<small>No modifiers.</small>'}
    </div>
    <div class="row"><button class="btn ghost" data-act="title">Back</button><button class="btn primary" data-act="begin">Begin</button></div>
  </div></div></div>`;
}

export function statsHTML(prof) {
  const s = prof.stats;
  const rows = Object.values(CHARS).map((ch) => {
    const b = prof.byChar[ch.id] || {};
    return `<tr><td>${ch.emoji} ${esc(ch.name)}</td><td>${b.runs || 0}</td><td>${b.wins || 0}</td><td>${b.best || 0}</td><td>${prof.unlocked[ch.id] || 0}</td></tr>`;
  }).join('');
  const hist = (prof.history || []).slice(0, 12).map((h) => `<tr><td>${CHARS[h.char]?.emoji || ''} ${h.won ? '🏆' : '💀'}</td><td>Act ${h.act} · F${h.floor}</td><td>G${h.asc}</td><td>${h.score}</td><td>${new Date(h.date).toLocaleDateString()}</td></tr>`).join('');
  return `<div class="screen title-screen"><div class="panel-wrap"><div class="panel">
    <h2>Stats</h2>
    <div class="statgrid">
      <div><b>${s.runs || 0}</b><small>runs</small></div><div><b>${s.wins || 0}</b><small>wins</small></div>
      <div><b>${s.kills || 0}</b><small>kills</small></div><div><b>${s.bestScore || 0}</b><small>best score</small></div>
      <div><b>${s.cardsPlayed || 0}</b><small>cards played</small></div><div><b>${s.floors || 0}</b><small>floors climbed</small></div>
    </div>
    <table class="tbl"><tr><th>Climber</th><th>Runs</th><th>Wins</th><th>Best score</th><th>Gloom</th></tr>${rows}</table>
    ${hist ? `<h3>Recent runs</h3><table class="tbl">${hist}</table>` : ''}
    <div class="row"><button class="btn primary" data-act="title">Back</button></div>
  </div></div></div>`;
}

export const HELP = `<h2>How to play</h2>
<p><b>Goal:</b> climb three acts. Each act ends with a boss. If your HP hits 0, the run is over.</p>
<p><b>Map:</b> tap a glowing node to move there. ⚔️ fights, 😈 elites (hard, but drop relics), 🔥 rest sites (heal or upgrade a card), 🛒 shops, ❓ events, 💰 treasure.</p>
<p><b>Combat:</b> each turn you get 3 Energy and draw 5 cards. Tap a card to select it, then tap an enemy (or drag the card onto it). Cards that don't need a target: tap again or drag up. Hold any card, or tap an enemy, for details.</p>
<p><b>Intents:</b> the icon above each enemy shows what it will do next turn. ⚔️ 12 means it will attack for 12. Block (🛡️) absorbs damage and expires at the start of your next turn.</p>
<p><b>After combat:</b> take gold, potions and pick 1 of 3 cards (or skip — a lean deck is often stronger).</p>
<p><b>Saving:</b> the run saves after every action. Close the app any time and continue later.</p>`;
