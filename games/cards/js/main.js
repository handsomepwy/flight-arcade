import * as Run from './run.js';
import * as UI from './ui.js';
import { Engine } from './engine.js';
import { CARDS, CHARS } from './data/cards.js';
import { ENEMIES } from './data/enemies.js';
import { RELICS, POTIONS } from './data/relics.js';
import * as Audio from './audio.js';

const RUN_KEY = 'fa.cards.run';
const PROF_KEY = 'fa.cards.profile';
const $app = document.getElementById('app');
const $ov = document.getElementById('overlay');
const $fx = document.getElementById('fx');

/* ---------------- persistence ---------------- */
function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
let run = load(RUN_KEY);
if (run && run.v !== 1) run = null;
let prof = Object.assign({
  stats: {}, byChar: {}, unlocked: { lamp: 0, storm: 0 }, history: [],
  settings: { sound: true, fast: false, confirmEnd: true },
}, load(PROF_KEY) || {});
prof.settings = Object.assign({ sound: true, fast: false, confirmEnd: true }, prof.settings);
Audio.setSound(prof.settings.sound);

function save() {
  try {
    if (run) localStorage.setItem(RUN_KEY, JSON.stringify(run));
    else localStorage.removeItem(RUN_KEY);
  } catch (e) { console.warn('save failed', e); }
}
function saveProf() { try { localStorage.setItem(PROF_KEY, JSON.stringify(prof)); } catch { /* ignore */ } }

/* ---------------- UI state (not saved) ---------------- */
const ui = { view: 'title', sel: null, potSel: null, ov: null, busy: false, newRun: { char: 'lamp', asc: 0 }, pickSel: null };
const delay = (ms) => (prof.settings.fast ? ms * 0.5 : ms);

/* ---------------- render ---------------- */
function render() {
  let html;
  if (!run || ui.view !== 'run') {
    if (ui.view === 'newrun') html = UI.newRunHTML(prof, ui.newRun);
    else if (ui.view === 'stats') html = UI.statsHTML(prof);
    else { ui.view = 'title'; html = UI.titleHTML(run, prof); }
  } else {
    const eng = new Engine(run);
    switch (run.screen) {
      case 'map': html = UI.mapHTML(run, prof); break;
      case 'combat': html = UI.combatHTML(run, eng, ui, prof); break;
      case 'reward': html = UI.rewardHTML(run, prof); break;
      case 'rest': html = UI.restHTML(run, prof); break;
      case 'shop': html = UI.shopHTML(run, prof); break;
      case 'event': html = UI.eventHTML(run, prof); break;
      case 'treasure': html = UI.treasureHTML(run, prof); break;
      case 'bossRelic': html = UI.bossRelicHTML(run, prof); break;
      case 'dead': html = UI.endHTML(run, false); break;
      case 'victory': html = UI.endHTML(run, true); break;
      default: html = UI.titleHTML(run, prof);
    }
  }
  const mapScroll = document.getElementById('mapwrap')?.scrollTop;
  $app.dataset.tint = run && ui.view === 'run' ? run.act : 1;
  $app.innerHTML = html;
  if (run && ui.view === 'run' && run.screen === 'combat') layoutHand();
  if (run && ui.view === 'run' && run.screen === 'map') scrollMap(mapScroll);
  renderOverlay();
}

function scrollMap(prev) {
  const w = document.getElementById('mapwrap');
  if (!w) return;
  const target = w.querySelector('.node.reach') || w.querySelector('.node.here');
  if (target) {
    const y = target.offsetTop - w.clientHeight * 0.6;
    w.scrollTop = Math.max(0, y);
  } else if (prev != null) w.scrollTop = prev;
}

/* ---------------- hand layout ---------------- */
function layoutHand() {
  const hand = document.getElementById('hand');
  if (!hand) return;
  const slots = [...hand.querySelectorAll('.slot')];
  const n = slots.length;
  if (!n) return;
  const W = hand.clientWidth - 40; // room for the outer cards' tilt
  const cw = slots[0].offsetWidth;
  const gap = 8;
  const step = n > 1 ? Math.min(cw + gap, (W - cw) / (n - 1)) : 0;
  const total = cw + step * (n - 1);
  const start = (W - total) / 2 + 20;
  const prevUids = layoutHand.prev || new Set();
  slots.forEach((s, i) => {
    const off = i - (n - 1) / 2;
    const rot = n > 1 ? off * Math.min(2.5, 10 / n) : 0;
    const y = Math.abs(off) * Math.abs(off) * (n > 6 ? 1.6 : 2.4);
    const selected = ui.sel === i;
    s.style.left = start + i * step + 'px';
    s.style.transform = selected ? `translateY(-34px) scale(1.1)` : `translateY(${y}px) rotate(${rot}deg)`;
    s.style.zIndex = selected ? 50 : i + 1;
    if (!prevUids.has(s.dataset.uid)) s.classList.add('drawn');
    s.style.animationDelay = '0ms';
  });
  layoutHand.prev = new Set(slots.map((s) => s.dataset.uid));
}

/* ---------------- effects ---------------- */
function rectOf(uid) {
  const el = document.querySelector(`.cr[data-uid="${uid}"]`);
  return el ? el.getBoundingClientRect() : null;
}
function captureRects() {
  const m = {};
  document.querySelectorAll('.cr[data-uid]').forEach((el) => { m[el.dataset.uid] = el.getBoundingClientRect(); });
  return m;
}
function floatText(r, text, cls, i = 0) {
  if (!r) return;
  const d = document.createElement('div');
  d.className = 'float ' + cls;
  d.textContent = text;
  const spread = [0, 34, -34, 60, -60, 18, -18];
  let x = r.left + r.width / 2 + spread[Math.abs(i) % spread.length];
  let y = r.top + r.height * 0.35 + (i > 0 ? (i % 3) * 14 : 0);
  if (cls === 'movename') { x = r.left + r.width / 2; y = r.top - 6; }
  if (cls === 'blocked') x -= 50;
  d.style.left = x + 'px';
  d.style.top = y + 'px';
  $fx.appendChild(d);
  setTimeout(() => d.remove(), 1100);
}
function shakeEl(el, big) {
  if (!el) return;
  el.classList.remove('shake', 'shakebig');
  void el.offsetWidth;
  el.classList.add(big ? 'shakebig' : 'shake');
}
function playEvents(evs, oldRects) {
  let k = 0;
  const seen = {};
  for (const ev of evs) {
    if (ev.k === 'sfx') { Audio.sfx(ev.s); continue; }
    const r = (ev.uid && (rectOf(ev.uid) || oldRects[ev.uid])) || null;
    const idx = seen[ev.uid] = (seen[ev.uid] || 0) + 1;
    if (ev.k === 'dmg') {
      if (ev.n > 0) {
        floatText(r, '-' + ev.n, ev.kind === 'burn' ? 'burn' : 'dmg', idx);
        const el = document.querySelector(`.cr[data-uid="${ev.uid}"]`);
        shakeEl(el, ev.n >= 12);
        if (el) { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
        burst(r, ev.kind === 'burn' ? 'burn' : ev.uid === 'p' ? 'hurt' : run.char === 'storm' ? 'storm' : 'hit', Math.min(16, 6 + ev.n / 2));
        if (ev.uid === 'p' && ev.n >= 8) shakeEl($app, ev.n >= 18);
        if (ev.uid === 'p') { $fx.classList.remove('hurt'); void $fx.offsetWidth; $fx.classList.add('hurt'); }
      }
    } else if (ev.k === 'blocked') floatText(r, '🛡️' + ev.n, 'blocked', idx);
    else if (ev.k === 'block') floatText(r, '+' + ev.n + '🛡️', 'blockgain', idx);
    else if (ev.k === 'heal') floatText(r, '+' + ev.n, 'heal', idx);
    else if (ev.k === 'st' && ev.uid !== 'p' && UI.ST[ev.key] && ev.n > 0 && UI.ST[ev.key][3]) floatText(r, UI.ST[ev.key][0] + ev.n, 'stf', idx);
    else if (ev.k === 'st' && ev.uid === 'p' && UI.ST[ev.key] && ev.n !== 0) floatText(r, UI.ST[ev.key][0] + (ev.n > 0 ? '+' : '') + ev.n, 'stf', idx);
    else if (ev.k === 'die' && r) {
      const d = document.createElement('div');
      d.className = 'poof'; d.textContent = '💨';
      burst(r, 'die', 14);
      d.style.left = r.left + r.width / 2 + 'px'; d.style.top = r.top + r.height * 0.4 + 'px';
      $fx.appendChild(d); setTimeout(() => d.remove(), 800);
    } else if (ev.k === 'acted') {
      const el = document.querySelector(`.cr[data-uid="${ev.uid}"]`);
      if (el) { el.classList.add('acting'); }
      if (ev.move && el) floatText(el.getBoundingClientRect(), ev.move, 'movename', -6);
    } else if (ev.k === 'turn') banner(ev.n === 1 ? 'Fight!' : `Turn ${ev.n}`);
    else if (ev.k === 'toast') toast(ev.text);
    else if (ev.k === 'addcard') toast(`${CARDS[ev.id].name} ×${ev.n} added to your ${ev.pile === 'draw' ? 'draw pile' : ev.pile === 'hand' ? 'hand' : 'discard pile'}`);
    k++;
  }
}
// Short particle burst; a few DOM nodes with a CSS animation, removed after ~0.8s.
const BURST = {
  hit: ['#fff2d0', '#ffc46b', '#ff9a3c'], hurt: ['#ff7a7a', '#ff3b4f', '#ffd0d0'],
  burn: ['#ffd36e', '#ff8a2a', '#ff5a1f'], storm: ['#e8f6ff', '#8fd0ff', '#b49bff'], die: ['#d8cfe6', '#9a8db0', '#ffd59a'],
};
function burst(r, kind, n = 10) {
  if (!r) return;
  const cols = BURST[kind] || BURST.hit;
  const cx = r.left + r.width / 2, cy = r.top + r.height * 0.42;
  const t = delay(kind === 'burn' ? 800 : 560);
  for (let i = 0; i < n; i++) {
    const d = document.createElement('div');
    const ang = kind === 'burn' ? -Math.PI / 2 + (Math.random() - 0.5) * 1.6 : Math.random() * Math.PI * 2;
    const dist = (kind === 'burn' ? 50 : 40) + Math.random() * 60;
    d.className = 'pt' + (kind === 'storm' || kind === 'hit' ? ' streak' : '');
    d.style.left = cx + (Math.random() - 0.5) * 30 + 'px';
    d.style.top = cy + (Math.random() - 0.5) * 30 + 'px';
    d.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
    d.style.setProperty('--dy', Math.sin(ang) * dist + (kind === 'burn' ? -30 : 0) + 'px');
    d.style.setProperty('--a', (ang * 180 / Math.PI + 90).toFixed(0) + 'deg');
    d.style.setProperty('--c', cols[i % cols.length]);
    d.style.setProperty('--t', t + 'ms');
    $fx.appendChild(d);
    setTimeout(() => d.remove(), t + 60);
  }
}
function banner(text) {
  const d = document.createElement('div');
  d.className = 'banner'; d.textContent = text;
  $fx.appendChild(d);
  setTimeout(() => d.remove(), 1000);
}
function toast(text) {
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = text;
  $fx.appendChild(d);
  setTimeout(() => d.remove(), 2200);
}
function flyCard(slotEl, targetRect) {
  if (!slotEl) return;
  const card = slotEl.querySelector('.card');
  const r = card.getBoundingClientRect();
  const clone = card.cloneNode(true);
  clone.classList.add('flying');
  clone.style.left = r.left + 'px'; clone.style.top = r.top + 'px';
  clone.style.width = r.width + 'px'; clone.style.height = r.height + 'px';
  $fx.appendChild(clone);
  const tx = targetRect ? targetRect.left + targetRect.width / 2 - (r.left + r.width / 2) : window.innerWidth / 2 - (r.left + r.width / 2);
  const ty = targetRect ? targetRect.top + targetRect.height / 2 - (r.top + r.height / 2) : window.innerHeight * 0.35 - (r.top + r.height / 2);
  const anim = clone.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1 },
    { transform: `translate(${tx * 0.7}px,${ty * 0.7}px) scale(.7)`, opacity: 0.9, offset: 0.6 },
    { transform: `translate(${tx}px,${ty}px) scale(.35)`, opacity: 0 },
  ], { duration: delay(320), easing: 'ease-in' });
  anim.onfinish = () => clone.remove();
}

/* ---------------- combat actions ---------------- */
function combatAction(fn) {
  const rects = captureRects();
  const eng = new Engine(run);
  const ok = fn(eng);
  save();
  render();
  playEvents(eng.ev, rects);
  afterCombatAction();
  return ok;
}

function afterCombatAction() {
  const c = run && run.combat;
  if (!c) return;
  if (c.phase === 'won') {
    if (ui.ending) return;
    ui.busy = true; ui.ending = true;
    setTimeout(() => {
      ui.ending = false;
      if (!run || !run.combat || run.combat.phase !== 'won') { ui.busy = false; return; }
      Audio.sfx('win');
      Run.combatWon(run);
      ui.busy = false; ui.sel = null; ui.potSel = null;
      save(); render();
    }, delay(700));
  } else if (c.phase === 'lost') {
    if (ui.ending) return;
    ui.busy = true; ui.ending = true;
    setTimeout(() => { ui.ending = false; if (run && run.screen === 'combat') die(); ui.busy = false; }, delay(900));
  } else if (c.phase === 'enemy' && !ui.enemyLoop) {
    runEnemyPhase();
  }
}

function runEnemyPhase() {
  ui.enemyLoop = true;
  ui.busy = true;
  Audio.sfx('enemyTurn');
  const step = () => {
    if (!run || !run.combat || run.combat.phase !== 'enemy') { ui.enemyLoop = false; ui.busy = false; return; }
    const rects = captureRects();
    const eng = new Engine(run);
    const more = eng.enemyStep();
    save();
    render();
    playEvents(eng.ev, rects);
    if (more) setTimeout(step, delay(eng.ev.length > 1 ? 520 : 120));
    else {
      ui.enemyLoop = false; ui.busy = false;
      if (run.combat && run.combat.phase === 'player') Audio.sfx('turn');
      afterCombatAction();
    }
  };
  setTimeout(step, delay(350));
}

function playCard(i, targetUid, slotEl) {
  const c = run.combat;
  const card = c.hand[i];
  if (!card || ui.busy) return;
  const eng = new Engine(run);
  if (!eng.canPlay(card)) {
    const cost = UI.cardCost(card);
    toast(cost === null ? 'This card cannot be played.' : 'Not enough energy.');
    Audio.sfx('error');
    return;
  }
  flyCard(slotEl, targetUid ? rectOf(targetUid) : null);
  ui.sel = null;
  combatAction((e) => e.play(i, targetUid));
}

function endTurn() {
  if (ui.busy || !run.combat || run.combat.phase !== 'player') return;
  const eng = new Engine(run);
  const playable = run.combat.hand.some((c) => eng.canPlay(c));
  const go = () => { ui.sel = null; ui.potSel = null; layoutHand.prev = null; combatAction((e) => e.endTurn()); };
  if (prof.settings.confirmEnd && playable && run.combat.energy > 0) {
    confirmBox('You still have Energy and playable cards. End your turn?', go, 'End turn');
  } else go();
}

function die() {
  run.screen = 'dead';
  recordRun(false);
  Audio.sfx('lose');
  save(); render();
}

function recordRun(won) {
  if (run.recorded) return;
  run.recorded = true;
  const s = prof.stats;
  const sc = Run.score(run, won);
  s.runs = (s.runs || 0) + 1;
  if (won) s.wins = (s.wins || 0) + 1;
  s.kills = (s.kills || 0) + (run.stats.kills || 0);
  s.cardsPlayed = (s.cardsPlayed || 0) + (run.stats.cardsPlayed || 0);
  s.floors = (s.floors || 0) + run.floor;
  s.bestScore = Math.max(s.bestScore || 0, sc);
  const b = prof.byChar[run.char] = prof.byChar[run.char] || {};
  b.runs = (b.runs || 0) + 1;
  if (won) b.wins = (b.wins || 0) + 1;
  b.best = Math.max(b.best || 0, sc);
  if (won && run.asc >= (prof.unlocked[run.char] || 0) && run.asc < 5) {
    prof.unlocked[run.char] = run.asc + 1;
    setTimeout(() => toast(`Gloom ${run.asc + 1} unlocked for ${CHARS[run.char].name}!`), 600);
  }
  prof.history = [{ char: run.char, won, act: run.act, floor: run.floor, asc: run.asc, score: sc, date: Date.now() }, ...(prof.history || [])].slice(0, 30);
  saveProf();
}

/* ---------------- overlays ---------------- */
function confirmBox(text, yes, yesLabel = 'Yes') {
  ui.ov = { t: 'confirm', text, yes, yesLabel };
  renderOverlay();
}

function renderOverlay() {
  if (run && ui.view === 'run' && run.pick) { $ov.innerHTML = pickOverlay(); $ov.className = 'on'; return; }
  const o = ui.ov;
  if (!o) { $ov.innerHTML = ''; $ov.className = ''; return; }
  let h = '';
  const eng = run ? new Engine(run) : null;
  if (o.t === 'card') {
    h = `<div class="modal cardmodal">
      <div class="cardpair">${UI.cardHTML(o.card, { cls: 'huge', eng: o.live ? eng : null })}
      ${!o.card.up && UI.cardCost && CARDS[o.card.id].type !== 'status' && CARDS[o.card.id].type !== 'curse' && !o.noUp ? `<div class="arrow">→</div>${UI.cardHTML({ ...o.card, up: 1 }, { cls: 'huge' })}` : ''}</div>
      <div class="glossary">${UI.keywordsFor(o.card)}</div>
      <button class="btn primary" data-ov="close">Close</button></div>`;
  } else if (o.t === 'enemy') {
    const me = eng.byUid(o.uid);
    if (!me) { ui.ov = null; return renderOverlay(); }
    const def = ENEMIES[me.id];
    h = `<div class="modal"><div class="art-big">${def.emoji}</div><h2>${UI.esc(def.name)}</h2>
      <p>❤️ ${me.hp}/${me.maxHp}${me.block ? ` · 🛡️ ${me.block}` : ''}${def.boss ? ' · Boss' : def.elite ? ' · Elite' : ''}</p>
      <p>${UI.intentText(eng, me)}</p>
      ${statusList(me)}
      <button class="btn primary" data-ov="close">Close</button></div>`;
  } else if (o.t === 'self') {
    h = `<div class="modal"><div class="art-big">${CHARS[run.char].emoji}</div><h2>${UI.esc(CHARS[run.char].name)}</h2>
      <p>❤️ ${run.p.hp}/${run.p.maxHp}${run.p.block ? ` · 🛡️ ${run.p.block}` : ''}</p>${statusList(run.p) || '<p class="dim">No active effects.</p>'}
      <button class="btn primary" data-ov="close">Close</button></div>`;
  } else if (o.t === 'pile' || o.t === 'deck') {
    let cards, title;
    if (o.t === 'deck') { cards = run.deck; title = `Deck (${cards.length})`; }
    else {
      const c = run.combat;
      cards = c[o.pile];
      title = { draw: 'Draw pile', discard: 'Discard pile', exhaust: 'Exhausted' }[o.pile] + ` (${cards.length})`;
      if (o.pile === 'draw') cards = [...cards].sort((a, b) => (CARDS[a.id].name > CARDS[b.id].name ? 1 : -1));
    }
    if (o.t === 'deck') cards = [...cards].sort((a, b) => typeOrder(a) - typeOrder(b) || (CARDS[a.id].name > CARDS[b.id].name ? 1 : -1));
    h = `<div class="modal wide"><h2>${title}</h2>${o.pile === 'draw' ? '<p class="dim">Shown in alphabetical order, not draw order.</p>' : ''}
      <div class="cardgrid">${cards.map((c, i) => `<div data-ov="cardinfo" data-src="${o.t}" data-i="${i}">${UI.cardHTML(c)}</div>`).join('') || '<p class="dim">Empty.</p>'}</div>
      <button class="btn primary" data-ov="close">Close</button></div>`;
    o.list = cards;
  } else if (o.t === 'relic') {
    const r = run.relics[o.i]; const d = RELICS[r.id];
    h = `<div class="modal"><div class="art-big">${d.emoji}</div><h2>${UI.esc(d.name)}</h2><p>${UI.esc(d.text)}</p>
      ${r.id === 'tally' ? `<p class="dim">Count: ${r.n || 0}/10</p>` : ''}${r.used ? '<p class="dim">Used.</p>' : ''}
      <p class="dim">${d.tier} relic</p><button class="btn primary" data-ov="close">Close</button></div>`;
  } else if (o.t === 'potion') {
    const id = run.potions[o.i]; const d = POTIONS[id];
    const usable = (run.screen === 'combat' && run.combat && run.combat.phase === 'player' && !ui.busy) || d.anytime;
    h = `<div class="modal"><div class="art-big">${d.emoji}</div><h2>${UI.esc(d.name)}</h2><p>${UI.esc(d.text)}</p>
      <div class="row"><button class="btn ghost" data-ov="discardpot">Discard</button>
      <button class="btn primary" data-ov="usepot" ${usable ? '' : 'disabled'}>${d.target === 'enemy' ? 'Use (pick target)' : 'Use'}</button></div>
      ${usable ? '' : '<p class="dim">Can only be used during your turn in combat.</p>'}
      <button class="btn ghost" data-ov="close">Close</button></div>`;
  } else if (o.t === 'menu') {
    h = `<div class="modal"><h2>Menu</h2>
      <div class="col">
        <button class="btn" data-ov="help">How to play</button>
        <button class="btn" data-ov="settings">Settings</button>
        <button class="btn" data-ov="totitle">Save &amp; return to title</button>
        <a class="btn" href="../../index.html">Save &amp; exit to Flight Arcade</a>
        <button class="btn danger" data-ov="abandon">Abandon run</button>
        <button class="btn primary" data-ov="close">Resume</button>
      </div></div>`;
  } else if (o.t === 'help') {
    h = `<div class="modal wide help">${UI.HELP}<button class="btn primary" data-ov="close">Got it</button></div>`;
  } else if (o.t === 'settings') {
    const s = prof.settings;
    const tg = (k, label) => `<button class="btn toggle ${s[k] ? 'on' : ''}" data-ov="toggle" data-k="${k}">${label}: <b>${s[k] ? 'On' : 'Off'}</b></button>`;
    h = `<div class="modal"><h2>Settings</h2><div class="col">
      ${tg('sound', 'Sound')}${tg('fast', 'Fast animations')}${tg('confirmEnd', 'Confirm ending turn early')}
      <button class="btn primary" data-ov="close">Done</button></div></div>`;
  } else if (o.t === 'confirm') {
    h = `<div class="modal"><p class="big-text">${UI.esc(o.text)}</p><div class="row">
      <button class="btn ghost" data-ov="close">Cancel</button><button class="btn primary" data-ov="yes">${UI.esc(o.yesLabel)}</button></div></div>`;
  }
  $ov.innerHTML = `<div class="backdrop" data-ov="close"></div>${h}`;
  $ov.className = 'on';
}

function typeOrder(c) { return { atk: 0, skl: 1, pow: 2, status: 3, curse: 4 }[CARDS[c.id].type]; }

function statusList(cr) {
  const items = Object.entries(cr.st).filter(([k, n]) => UI.ST[k] && n).map(([k, n]) => {
    const [icon, name, desc] = UI.ST[k];
    return `<div class="gl"><b>${icon} ${name} ${['unbreak', 'wildfire', 'supercond'].includes(k) ? '' : n}</b> ${UI.esc(desc(n))}</div>`;
  });
  return items.length ? `<div class="glossary">${items.join('')}</div>` : '';
}

function pickOverlay() {
  const pk = run.pick;
  const cards = Run.pickableCards(run, pk.mode);
  const title = { upgrade: 'Choose a card to upgrade', remove: 'Choose a card to remove', transform: 'Choose a card to transform', duplicate: 'Choose a card to duplicate' }[pk.mode];
  const sel = cards.find((c) => c.uid === ui.pickSel);
  let preview = '';
  if (sel) {
    preview = pk.mode === 'upgrade'
      ? `<div class="cardpair small">${UI.cardHTML(sel)}<div class="arrow">→</div>${UI.cardHTML({ ...sel, up: 1 })}</div>`
      : `<div class="cardpair small">${UI.cardHTML(sel)}</div>`;
  }
  const costTxt = pk.cost ? ` <span class="dim">(${pk.cost.hp ? `costs ${pk.cost.hp} HP` : ''}${pk.cost.gold ? `costs ${pk.cost.gold} gold` : ''})</span>` : pk.source === 'shop' ? ` <span class="dim">(costs ${run.removeCost} gold)</span>` : '';
  return `<div class="backdrop"></div><div class="modal wide pick">
    <h2>${title}${costTxt}</h2>
    <div class="cardgrid">${cards.map((c) => `<div class="${c.uid === ui.pickSel ? 'picked' : ''}" data-ov="pickcard" data-uid="${c.uid}">${UI.cardHTML(c)}</div>`).join('')}</div>
    <div class="pickbar">${preview || '<p class="dim">Tap a card.</p>'}
      <div class="row"><button class="btn ghost" data-ov="pickcancel">Cancel</button><button class="btn primary" data-ov="pickok" ${sel ? '' : 'disabled'}>Confirm</button></div></div>
  </div>`;
}

// Tap detection on pointer events (with click as a de-duplicated fallback), so
// buttons never depend on the browser synthesizing a click after a drag.
let suppressClickUntil = 0;
function bindTap(root, sel, fn) {
  let start = null;
  let lastFire = 0;
  // Only match elements inside root, never root itself or its ancestors.
  const find = (t) => { const el = t.closest(sel); return el && el !== root && root.contains(el) ? el : null; };
  root.addEventListener('pointerdown', (ev) => {
    const el = find(ev.target);
    start = el ? { el, id: ev.pointerId, x: ev.clientX, y: ev.clientY } : null;
  });
  root.addEventListener('pointerup', (ev) => {
    const s = start; start = null;
    if (!s || s.id !== ev.pointerId || Math.hypot(ev.clientX - s.x, ev.clientY - s.y) > 14) return;
    if (!s.el.isConnected || s.el.disabled) return;
    lastFire = performance.now();
    setTimeout(() => fn(s.el, ev), 0);
  });
  root.addEventListener('pointercancel', () => { start = null; });
  root.addEventListener('click', (ev) => {
    if (performance.now() - lastFire < 700 || performance.now() < suppressClickUntil) return;
    const el = find(ev.target);
    if (el && !el.disabled) fn(el, ev);
  });
}

bindTap($ov, '[data-ov]', (el) => {
  Audio.unlock();
  const a = el.dataset.ov;
  const o = ui.ov;
  if (a === 'close') { if (run && run.pick) return; ui.ov = null; }
  else if (a === 'cardinfo') { const list = o.list; ui.ov = { t: 'card', card: list[+el.dataset.i], back: o }; }
  else if (a === 'help') ui.ov = { t: 'help' };
  else if (a === 'settings') ui.ov = { t: 'settings' };
  else if (a === 'toggle') { prof.settings[el.dataset.k] = !prof.settings[el.dataset.k]; Audio.setSound(prof.settings.sound); saveProf(); }
  else if (a === 'totitle') { ui.ov = null; ui.view = 'title'; ui.sel = null; save(); render(); return; }
  else if (a === 'abandon') { confirmBox('Abandon this run? It counts as a loss.', () => { run.screen = 'dead'; recordRun(false); save(); render(); }, 'Abandon'); return; }
  else if (a === 'yes') { const f = o.yes; ui.ov = null; renderOverlay(); f(); return; }
  else if (a === 'discardpot') { run.potions[o.i] = null; ui.ov = null; save(); render(); return; }
  else if (a === 'usepot') {
    const i = o.i; const d = POTIONS[run.potions[i]];
    ui.ov = null;
    if (d.target === 'enemy') { ui.potSel = i; ui.sel = null; render(); return; }
    if (run.combat) combatAction((e) => e.usePotion(i));
    else { const e = new Engine(run); e.usePotion(i); Audio.sfx('potion'); save(); render(); }
    return;
  }
  else if (a === 'pickcard') { ui.pickSel = el.dataset.uid; Audio.sfx('click'); }
  else if (a === 'pickcancel') { run.pick = null; ui.pickSel = null; save(); render(); return; }
  else if (a === 'pickok') {
    if (ui.pickSel && Run.applyPick(run, ui.pickSel)) { Audio.sfx(run.screen === 'shop' ? 'gold' : 'power'); }
    ui.pickSel = null; save(); render(); return;
  }
  renderOverlay();
});

/* ---------------- main click handling ---------------- */
bindTap($app, '[data-act]', (el, ev) => {
  Audio.unlock();
  if (el.tagName === 'A') return;
  const a = el.dataset.act;
  const i = el.dataset.i !== undefined ? +el.dataset.i : null;
  const H = handlers[a];
  if (H) H(el, i, ev);
});

const handlers = {
  // title
  continue: () => { ui.view = 'run'; Audio.sfx('click'); render(); resumeIfNeeded(); },
  newrun: () => {
    const go = () => { ui.view = 'newrun'; ui.newRun.asc = Math.min(ui.newRun.asc, prof.unlocked[ui.newRun.char] || 0); render(); };
    if (run && !['dead', 'victory'].includes(run.screen)) confirmBox('Start a new run? Your current run will be abandoned and counted as a loss.', () => { recordRun(false); run = null; save(); go(); }, 'Start new');
    else go();
  },
  pickchar: (el) => { ui.newRun.char = el.dataset.id; ui.newRun.asc = prof.unlocked[el.dataset.id] || 0; Audio.sfx('click'); render(); },
  asc: (el) => { ui.newRun.asc = Math.max(0, Math.min(prof.unlocked[ui.newRun.char] || 0, ui.newRun.asc + +el.dataset.d)); render(); },
  begin: () => {
    run = Run.newRun(ui.newRun.char, Math.min(ui.newRun.asc, prof.unlocked[ui.newRun.char] || 0));
    ui.view = 'run'; ui.sel = null; ui.potSel = null;
    save(); Audio.sfx('power'); render();
    if (!prof.seenHelp) { prof.seenHelp = true; saveProf(); ui.ov = { t: 'help' }; renderOverlay(); }
  },
  title: () => { ui.view = 'title'; render(); },
  stats: () => { ui.view = 'stats'; render(); },
  help: () => { ui.ov = { t: 'help' }; renderOverlay(); },
  settings: () => { ui.ov = { t: 'settings' }; renderOverlay(); },
  // top bar
  menu: () => { ui.ov = { t: 'menu' }; renderOverlay(); },
  deck: () => { ui.ov = { t: 'deck' }; renderOverlay(); },
  relic: (el, i) => { ui.ov = { t: 'relic', i }; renderOverlay(); },
  potion: (el, i) => {
    if (!run.potions[i]) return;
    if (ui.potSel === i) { ui.potSel = null; render(); return; }
    ui.ov = { t: 'potion', i }; renderOverlay();
  },
  hpinfo: () => {},
  // map
  node: (el) => {
    if (ui.busy) return;
    const [r, c] = el.dataset.k.split(',').map(Number);
    const node = Run.nodeAt(run, r, c);
    if (!Run.reachable(run).includes(node)) {
      const [icon, label] = UI.NODE[node.type];
      toast(`${icon} ${label}${node.type === 'boss' ? ': ' + ENEMIES[run.bossIds[run.act]].name : ''}`);
      return;
    }
    Audio.sfx('click');
    ui.sel = null; ui.potSel = null; layoutHand.prev = null;
    Run.enterNode(run, node);
    save();
    render();
    if (run.screen === 'combat') { Audio.sfx('turn'); banner('Fight!'); }
  },
  // combat
  endturn: () => endTurn(),
  pile: (el) => { ui.ov = { t: 'pile', pile: el.dataset.pile }; renderOverlay(); },
  selfinfo: () => {
    if (ui.sel !== null) { const card = run.combat.hand[ui.sel]; if (CARDS[card.id].target !== 'enemy') { playCard(ui.sel, null, document.querySelector(`.slot[data-i="${ui.sel}"]`)); return; } }
    ui.ov = { t: 'self' }; renderOverlay();
  },
  enemy: (el) => {
    const uid = el.dataset.uid;
    if (ui.busy) { ui.ov = { t: 'enemy', uid }; renderOverlay(); return; }
    if (ui.potSel !== null) {
      const i = ui.potSel; ui.potSel = null;
      combatAction((e) => e.usePotion(i, uid));
      return;
    }
    if (ui.sel !== null) {
      const card = run.combat.hand[ui.sel];
      if (CARDS[card.id].target === 'enemy') { playCard(ui.sel, uid, document.querySelector(`.slot[data-i="${ui.sel}"]`)); return; }
      playCard(ui.sel, null, document.querySelector(`.slot[data-i="${ui.sel}"]`));
      return;
    }
    ui.ov = { t: 'enemy', uid }; renderOverlay();
  },
  field: (el, i, ev) => {
    if (ev.target.closest('.cr')) return;
    if (ui.sel !== null || ui.potSel !== null) { ui.sel = null; ui.potSel = null; render(); }
  },
  // rewards
  reward: (el, i) => {
    const rw = run.sd.rewards[i];
    if (rw.t === 'potion' && !run.potions.includes(null)) { toast('Potion slots are full. Tap a potion at the top to discard it.'); Audio.sfx('error'); return; }
    if (Run.takeReward(run, i)) Audio.sfx(rw.t === 'gold' ? 'gold' : 'click');
    save(); render();
  },
  rewardcard: (el, i) => {
    if (i >= 0 && ui.lastTap !== 'rc' + i) {
      // First tap shows details; second tap takes it.
      ui.lastTap = 'rc' + i;
      document.querySelectorAll('.pickcard').forEach((p) => p.classList.toggle('chosen', p === el));
      toast('Tap again to add it to your deck');
      return;
    }
    ui.lastTap = null;
    Run.pickRewardCard(run, run.sd.open, i);
    Audio.sfx(i >= 0 ? 'power' : 'click');
    save(); render();
  },
  rewardback: () => { run.sd.open = null; ui.lastTap = null; save(); render(); },
  leavereward: () => {
    const left = run.sd.rewards.filter((r) => !r.taken && !(r.t === 'potion' && !run.potions.includes(null)));
    const go = () => {
      Run.leaveRewards(run);
      if (run.screen === 'victory') { recordRun(true); Audio.sfx('win'); }
      save(); render();
    };
    if (left.length) confirmBox('Leave rewards behind?', go, 'Leave them');
    else go();
  },
  bossrelic: (el) => { Run.chooseBossRelic(run, el.dataset.id || null); Audio.sfx('power'); save(); render(); },
  // rest
  rest: () => { if (Run.restHeal(run)) Audio.sfx('heal'); save(); render(); },
  smith: () => { run.pick = { mode: 'upgrade', source: 'rest' }; ui.pickSel = null; save(); render(); },
  finish: () => { Run.finishNode(run); Audio.sfx('click'); save(); render(); },
  // shop
  buy: (el) => {
    const kind = el.dataset.kind; const i = +el.dataset.i;
    const item = run.sd[kind][i];
    if (item.sold) return;
    if (kind === 'cards' && ui.lastTap !== 'b' + kind + i) {
      ui.lastTap = 'b' + kind + i;
      ui.ov = { t: 'card', card: { id: item.id, up: item.up }, noUp: false };
      renderOverlay();
      toast(run.gold >= item.price ? 'Tap the card again to buy it' : 'Not enough gold');
      return;
    }
    if (run.gold < item.price) { toast('Not enough gold.'); Audio.sfx('error'); return; }
    if (kind === 'potions' && !run.potions.includes(null)) { toast('Potion slots are full.'); Audio.sfx('error'); return; }
    if (kind !== 'cards' && ui.lastTap !== 'b' + kind + i) { ui.lastTap = 'b' + kind + i; toast('Tap again to buy'); return; }
    ui.lastTap = null;
    if (Run.buy(run, kind, i)) Audio.sfx('gold');
    save(); render();
  },
  removecard: () => {
    if (run.sd.removed) return;
    if (run.gold < run.removeCost) { toast('Not enough gold.'); Audio.sfx('error'); return; }
    run.pick = { mode: 'remove', source: 'shop' }; ui.pickSel = null; save(); render();
  },
  // events
  evchoice: (el, i) => { Run.chooseEvent(run, i); Audio.sfx('click'); ui.pickSel = null; save(); render(); if (run.screen === 'combat') Audio.sfx('turn'); },
  evcard: (el, i) => {
    if (i >= 0 && ui.lastTap !== 'ec' + i) {
      ui.lastTap = 'ec' + i;
      document.querySelectorAll('.pickcard').forEach((p) => p.classList.toggle('chosen', p === el));
      toast('Tap again to add it to your deck');
      return;
    }
    ui.lastTap = null;
    Run.eventPickCard(run, i); Audio.sfx('power'); save(); render();
  },
  opentreasure: () => { Run.openTreasure(run); Audio.sfx('gold'); save(); render(); },
  // end
  enddeck: () => { ui.ov = { t: 'deck' }; renderOverlay(); },
  endrun: () => { run = null; save(); ui.view = 'title'; render(); },
};

/* ---------------- hand input: tap, long-press, drag ---------------- */
let drag = null;
$app.addEventListener('pointerdown', (ev) => {
  Audio.unlock();
  const slot = ev.target.closest('#hand .slot');
  if (!slot || !run || !run.combat) return;
  const i = +slot.dataset.i;
  drag = { i, slot, x0: ev.clientX, y0: ev.clientY, t0: performance.now(), moved: false, dragging: false, lp: false, id: ev.pointerId };
  drag.timer = setTimeout(() => {
    if (!drag || drag.moved) return;
    drag.lp = true;
    const card = run.combat.hand[i];
    ui.ov = { t: 'card', card, live: true, noUp: true };
    renderOverlay();
  }, 420);
  try { slot.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
});

$app.addEventListener('pointermove', (ev) => {
  if (!drag || ev.pointerId !== drag.id) return;
  const dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0;
  const dist = Math.hypot(dx, dy);
  if (dist > 10) { drag.moved = true; clearTimeout(drag.timer); }
  if (!drag.dragging && drag.moved && !drag.lp && !ui.busy && run.combat.phase === 'player' && (dy < -15 || dist > 30)) {
    drag.dragging = true;
    ui.sel = drag.i;
    drag.slot.classList.add('dragging');
    document.querySelectorAll('#hand .slot').forEach((s, k) => s.querySelector('.card').classList.toggle('sel', k === drag.i));
    const def = CARDS[run.combat.hand[drag.i].id];
    if (def.target === 'enemy') document.querySelectorAll('.cr.enemy').forEach((e) => e.classList.add('targetable'));
    drag.rect = drag.slot.getBoundingClientRect();
  }
  if (drag.dragging) {
    drag.slot.style.transform = `translate(${dx}px, ${dy}px) scale(1.05)`;
    drag.slot.style.zIndex = 100;
    const over = hitEnemy(ev.clientX, ev.clientY);
    document.querySelectorAll('.cr.enemy').forEach((e) => e.classList.toggle('hover', e === over));
    const hand = document.getElementById('hand').getBoundingClientRect();
    document.querySelector('.field')?.classList.toggle('dropzone', ev.clientY < hand.top - 20 && CARDS[run.combat.hand[drag.i].id].target !== 'enemy');
  }
});

function hitEnemy(x, y) {
  for (const e of document.querySelectorAll('.cr.enemy')) {
    const r = e.getBoundingClientRect();
    if (x >= r.left - 10 && x <= r.right + 10 && y >= r.top - 20 && y <= r.bottom + 10) return e;
  }
  return null;
}

function endDrag(ev, cancelled) {
  if (!drag || ev.pointerId !== drag.id) return;
  clearTimeout(drag.timer);
  const d = drag;
  drag = null;
  if (d.lp) { suppressClickUntil = performance.now() + 700; return; }
  if (cancelled) { render(); return; }
  if (d.dragging) {
    const card = run.combat.hand[d.i];
    const def = CARDS[card.id];
    const hand = document.getElementById('hand').getBoundingClientRect();
    if (def.target === 'enemy') {
      const over = hitEnemy(ev.clientX, ev.clientY);
      if (over) { playCard(d.i, over.dataset.uid, d.slot); return; }
    } else if (ev.clientY < hand.top - 20) { playCard(d.i, null, d.slot); return; }
    ui.sel = null;
    render();
    return;
  }
  // tap
  if (ui.busy || run.combat.phase !== 'player') {
    const card = run.combat.hand[d.i];
    ui.ov = { t: 'card', card, live: true, noUp: true }; renderOverlay();
    return;
  }
  ui.potSel = null;
  if (ui.sel === d.i) {
    const card = run.combat.hand[d.i];
    const def = CARDS[card.id];
    if (def.target !== 'enemy') { playCard(d.i, null, d.slot); return; }
    const alive = run.combat.enemies.filter((x) => !x.dead);
    if (alive.length === 1) { playCard(d.i, alive[0].uid, d.slot); return; }
    ui.sel = null;
  } else {
    ui.sel = d.i;
    Audio.sfx('click');
  }
  render();
}
// Defer: re-rendering inside pointerup detaches the touch target, and then
// browsers can swallow the next tap's click.
const lite = (ev) => ({ pointerId: ev.pointerId, clientX: ev.clientX, clientY: ev.clientY });
$app.addEventListener('pointerup', (ev) => { const e = lite(ev); setTimeout(() => endDrag(e, false), 0); });
$app.addEventListener('pointercancel', (ev) => { const e = lite(ev); setTimeout(() => endDrag(e, true), 0); });
$app.addEventListener('contextmenu', (ev) => ev.preventDefault());

/* ---------------- boot ---------------- */
// iOS only unlocks audio inside a real gesture handler; tap handlers above run deferred.
for (const t of ['pointerdown', 'touchend', 'click']) document.addEventListener(t, () => Audio.unlock(), { capture: true, passive: true });

function resumeIfNeeded() {
  if (!run || run.screen !== 'combat' || !run.combat) return;
  const ph = run.combat.phase;
  if (ph === 'enemy' || ph === 'won' || ph === 'lost') afterCombatAction();
}

window.addEventListener('resize', () => { if (run && run.screen === 'combat' && ui.view === 'run') layoutHand(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

if (run && !['dead', 'victory'].includes(run.screen)) ui.view = 'title';
render();

// Debug hooks for automated testing.
window.__lf = { get run() { return run; }, set run(v) { run = v; }, ui, render, save, Run, Engine };
