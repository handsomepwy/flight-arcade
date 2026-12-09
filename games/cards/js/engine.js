// Combat engine. Stateless wrapper around run state: everything lives in `run`
// (run.p = player creature, run.combat = battle), so saving the run saves the battle.
// UI-facing events are collected in this.ev ({k:'dmg'|'block'|'heal'|'st'|'die'|'sfx', ...}).
import { CARDS, val } from './data/cards.js';
import { ENEMIES } from './data/enemies.js';
import { RELICS, POTIONS } from './data/relics.js';
import * as R from './rng.js';

const DURATION = ['weak', 'vuln', 'frail'];
export const DEBUFFS = new Set(['weak', 'vuln', 'frail', 'burn']);
const MAX_HAND = 10;

export class Engine {
  constructor(run) { this.run = run; this.ev = []; }
  get c() { return this.run.combat; }
  get p() { return this.run.p; }
  emit(k, o = {}) { this.ev.push({ k, ...o }); }
  rand(stream) { return R.rnd(this.run.rng[stream]); }
  weighted(stream, opts) { return R.weighted(this.run.rng[stream], opts); }
  alive() { return this.c ? this.c.enemies.filter((x) => !x.dead) : []; }
  byUid(uid) { return uid === 'p' ? this.p : this.c.enemies.find((x) => x.uid === uid); }
  has(id) { return this.run.relics.some((r) => r.id === id); }
  relic(id) { return this.run.relics.find((r) => r.id === id); }
  get asc() { return this.run.asc || 0; }

  /* ---------------- setup ---------------- */
  start(kind, group) {
    const run = this.run;
    run.combat = {
      kind, turn: 0, phase: 'player', enemies: [], draw: [], hand: [], discard: [], exhaust: [],
      energy: 0, euid: 0, played: 0, attacks: 0, ei: 0, firstPlayDone: false,
    };
    const p = this.p;
    p.block = 0; p.st = {}; p.ja = {};
    for (const id of group) this.spawn(id);
    const deck = run.deck.map((c) => ({ uid: c.uid, id: c.id, up: c.up }));
    R.shuffle(run.rng.combat, deck);
    // Innate cards go on top. Draw pile top = end of array.
    const innate = deck.filter((c) => CARDS[c.id].innate);
    const rest = deck.filter((c) => !CARDS[c.id].innate);
    this.c.draw = rest.concat(innate);
    for (const e of this.alive()) this.rollIntent(e);
    this.startTurn(true);
  }

  spawn(id, fresh = false) {
    const def = ENEMIES[id];
    const c = this.c;
    let hp = R.range(this.run.rng.combat, def.hp[0], def.hp[1]);
    const a = this.asc;
    if (def.boss && a >= 5) hp = Math.round(hp * 1.12);
    else if (def.elite && a >= 1) hp = Math.round(hp * 1.12);
    else if (!def.boss && !def.elite && a >= 3) hp = Math.round(hp * 1.08);
    const me = { uid: 'e' + c.euid++, id, hp, maxHp: hp, block: 0, st: {}, ja: {}, turn: 0, hist: [], intent: null, dead: false, fresh };
    c.enemies.push(me);
    if (def.init) def.init(this, me);
    return me;
  }

  summon(id) {
    if (this.alive().length >= 5) return null;
    const me = this.spawn(id, true);
    this.rollIntent(me);
    this.emit('spawn', { uid: me.uid });
    return me;
  }

  rollIntent(me) {
    const def = ENEMIES[me.id];
    me.intent = def.ai(this, me);
  }

  /* ---------------- numbers ---------------- */
  scaleEnemyDmg(n) { return this.asc >= 2 ? Math.ceil(n * 1.15) : n; }

  attackDmg(src, tgt, base) {
    let d = base + (src.st.str || 0);
    if (src.st.weak) d *= 0.75;
    if (tgt && tgt.st.vuln) d *= 1.5;
    if (src === this.p && this.c && this.c.doubleDmg) d *= 2;
    return Math.max(0, Math.floor(d));
  }
  blockAmt(n) {
    let b = n + (this.p.st.dex || 0);
    if (this.p.st.frail) b *= 0.75;
    return Math.max(0, Math.floor(b));
  }

  // Resolved values for a card instance (before strength / dex modifiers).
  values(card) {
    const def = CARDS[card.id];
    const v = { d: val(def.d, card.up), b: val(def.b, card.up), m: val(def.m, card.up) };
    if (v.d !== undefined && card.bonus) v.d += card.bonus;
    if (def.dyn && this.c) Object.assign(v, def.dyn(this, card));
    return v;
  }
  costOf(card) {
    const def = CARDS[card.id];
    const cost = val(def.cost, card.up);
    if (cost === null || cost === undefined) return null;
    return Math.max(0, cost + (card.costMod || 0));
  }
  canPlay(card) {
    const c = this.c;
    if (!c || c.phase !== 'player') return false;
    const cost = this.costOf(card);
    if (cost === null) return false;
    return cost <= c.energy;
  }

  /* ---------------- primitives used by cards ---------------- */
  hit(t, base) {
    if (!t || t.dead) { const a = this.alive(); if (!a.length) return 0; t = a[0]; }
    return this.attack(this.p, t, base);
  }
  hitAll(base) { for (const t of this.alive()) this.attack(this.p, t, base); }
  hitRandom(base) {
    const a = this.alive(); if (!a.length) return;
    this.attack(this.p, a[R.int(this.run.rng.combat, a.length)], base);
  }

  attack(src, tgt, base) {
    if (src.dead || tgt.dead || (src !== this.p && this.p.hp <= 0)) return 0;
    const d = this.attackDmg(src, tgt, base);
    const dealt = this.damage(tgt, d, { attack: true, src });
    if (tgt.st.thorns && !src.dead && dealt >= 0) this.damage(src, tgt.st.thorns, { thorns: true });
    return dealt;
  }

  // Damage that respects Block. Returns HP lost.
  damage(t, n, opt = {}) {
    if (t.dead || n < 0) return 0;
    let blocked = 0;
    if (!opt.pierce) { blocked = Math.min(t.block, n); t.block -= blocked; n -= blocked; }
    if (blocked) this.emit('blocked', { uid: t.uid, n: blocked });
    if (n > 0) this.loseHp(t, n, opt.burn ? 'burn' : (opt.thorns ? 'thorns' : 'hit'));
    else if (!blocked) this.emit('dmg', { uid: t.uid, n: 0 });
    if (opt.attack) this.emit('sfx', { s: n > 0 ? (n >= 15 ? 'bighit' : 'hit') : 'clank' });
    return n;
  }

  loseHp(t, n, kind = 'hit') {
    if (t.dead || n <= 0) return;
    t.hp -= n;
    if (t === this.p) this.run.stats.dmgTaken = (this.run.stats.dmgTaken || 0) + n;
    else this.run.stats.dmgDealt = (this.run.stats.dmgDealt || 0) + n;
    this.emit('dmg', { uid: t.uid, n, kind });
    if (t.hp <= 0) {
      if (t === this.p) this.playerDies();
      else this.killEnemy(t);
    }
  }

  playerDies() {
    const ph = this.relic('phoenix');
    if (ph && !ph.used) {
      ph.used = true;
      this.p.hp = Math.floor(this.p.maxHp / 2);
      this.emit('heal', { uid: 'p', n: this.p.hp });
      this.emit('sfx', { s: 'phoenix' });
      this.emit('toast', { text: 'Phoenix Plume revives you!' });
      return;
    }
    this.p.hp = 0;
    if (this.c) this.c.phase = 'lost';
  }

  killEnemy(t, selfDestruct = false) {
    if (t.dead) return;
    t.hp = Math.max(0, t.hp); t.dead = true; t.block = 0;
    if (selfDestruct) t.hp = 0;
    this.emit('die', { uid: t.uid });
    this.emit('sfx', { s: 'die' });
    if (!selfDestruct) this.run.stats.kills = (this.run.stats.kills || 0) + 1;
    const burn = t.st.burn || 0;
    for (const o of this.alive()) {
      const def = ENEMIES[o.id];
      if (def.onAllyDeath && o.id === t.id) def.onAllyDeath(this, o);
    }
    if (this.p.st.wildfire && burn > 0) for (const o of this.alive()) this.apply(o, 'burn', burn, true);
    if (this.has('trimmer') && this.c && this.c.phase === 'player' && this.alive().length) { this.gainEnergy(1); this.draw(1); }
    this.checkEnd();
  }

  checkEnd() {
    const c = this.c;
    if (!c || c.phase === 'won' || c.phase === 'lost') return;
    if (this.p.hp <= 0) { c.phase = 'lost'; return; }
    // Bosses: minions die with the boss.
    const boss = c.enemies.find((x) => ENEMIES[x.id].boss);
    if (boss && boss.dead) for (const x of this.alive()) { x.dead = true; this.emit('die', { uid: x.uid }); }
    if (!this.alive().length) c.phase = 'won';
  }

  block(n, raw = false) {
    const b = raw ? n : this.blockAmt(n);
    if (b <= 0) return;
    this.p.block += b;
    this.emit('block', { uid: 'p', n: b });
    this.emit('sfx', { s: 'block' });
  }
  enemyBlock(me, n) {
    me.block += n;
    this.emit('block', { uid: me.uid, n });
  }

  apply(t, key, n, noBonus = false) {
    if (!t || t.dead || !n) return;
    if (key === 'burn' && t !== this.p && !noBonus) {
      n += (this.p.st.kindling || 0) + (this.has('emberStone') ? 1 : 0);
    }
    t.st[key] = (t.st[key] || 0) + n;
    if (t.st[key] === 0) delete t.st[key];
    // Debuffs applied to the player by enemies skip their first tick.
    if (t === this.p && this.c && this.c.phase === 'enemy' && DURATION.includes(key)) t.ja[key] = 1;
    this.emit('st', { uid: t.uid, key, n });
    if (DEBUFFS.has(key) && n > 0) this.emit('sfx', { s: key === 'burn' ? 'burn' : 'debuff' });
  }
  applyAll(key, n) { for (const t of this.alive()) this.apply(t, key, n); }
  selfSt(key, n) { this.apply(this.p, key, n); this.emit('sfx', { s: 'buff' }); }
  cleanse(t) { for (const k of Object.keys(t.st)) if (DEBUFFS.has(k) || (k === 'str' && t.st.str < 0)) delete t.st[k]; }

  heal(n) {
    const p = this.p;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + n);
    if (p.hp > before) { this.emit('heal', { uid: 'p', n: p.hp - before }); this.emit('sfx', { s: 'heal' }); }
  }
  healEnemy(me, n) {
    const before = me.hp;
    me.hp = Math.min(me.maxHp, me.hp + n);
    if (me.hp > before) this.emit('heal', { uid: me.uid, n: me.hp - before });
  }
  gainMaxHp(n) { this.p.maxHp += n; this.p.hp += n; this.emit('heal', { uid: 'p', n }); }
  gainEnergy(n) { this.c.energy += n; this.emit('energy', { n }); }

  charge(n) {
    if (n <= 0) return;
    this.apply(this.p, 'charge', n);
    const th = this.p.st.thunderhead;
    if (th) this.hitAllRaw(th * n);
    this.emit('sfx', { s: 'charge' });
  }
  hitAllRaw(n) { for (const t of this.alive()) this.damage(t, n); }
  discharge() {
    const n = this.p.st.charge || 0;
    if (!this.p.st.supercond) delete this.p.st.charge;
    if (n && this.p.st.conductor) this.block(this.p.st.conductor * n, true);
    if (n) this.emit('sfx', { s: 'zap' });
    return n;
  }

  /* ---------------- piles ---------------- */
  newCard(id, up = 0) {
    this.run.uid = (this.run.uid || 1000) + 1;
    return { uid: 'c' + this.run.uid, id, up, temp: true };
  }
  addCard(id, pile = 'discard', n = 1) {
    for (let i = 0; i < n; i++) {
      const card = this.newCard(id);
      if (pile === 'draw') {
        const d = this.c.draw;
        d.splice(R.int(this.run.rng.combat, d.length + 1), 0, card);
      } else if (pile === 'hand' && this.c.hand.length < MAX_HAND) this.c.hand.push(card);
      else this.c.discard.push(card);
    }
    this.emit('addcard', { id, pile, n });
  }
  addCardToPlayer(id, pile, n = 1) { this.addCard(id, pile, n); }

  draw(n) {
    const c = this.c;
    let drew = 0;
    for (let i = 0; i < n; i++) {
      if (c.hand.length >= MAX_HAND) break;
      if (!c.draw.length) {
        if (!c.discard.length) break;
        c.draw = R.shuffle(this.run.rng.combat, c.discard);
        c.discard = [];
        this.emit('shuffle');
      }
      c.hand.push(c.draw.pop());
      drew++;
    }
    if (drew) this.emit('sfx', { s: 'draw' });
    return drew;
  }
  discardRandom(n) {
    const c = this.c;
    for (let i = 0; i < n && c.hand.length; i++) {
      const [card] = c.hand.splice(R.int(this.run.rng.combat, c.hand.length), 1);
      c.discard.push(card);
    }
  }

  /* ---------------- turn flow ---------------- */
  startTurn(first = false) {
    const c = this.c, p = this.p;
    c.turn++;
    c.phase = 'player';
    this.emit('turn', { n: c.turn });
    c.played = 0; c.attacks = 0; c.wristband = false;
    if (!p.st.unbreak) p.block = 0;
    const carry = this.has('heatSink') && !first ? c.energy : 0;
    let energy = 3 + carry;
    for (const r of this.run.relics) energy += RELICS[r.id].energy || 0;
    energy += (p.st.eternal || 0) + (p.st.nextEnergy || 0);
    if (this.has('hourglass') && c.turn % 3 === 0) energy += 1;
    delete p.st.nextEnergy;
    c.energy = energy;
    if (first) {
      for (const r of this.run.relics) { const h = RELICS[r.id].combatStart; if (h) h(this); }
      if (this.asc >= 4) for (const x of this.alive()) this.apply(x, 'str', 1);
    }
    // Burn on the player
    if (p.st.burn) {
      const b = p.st.burn;
      this.damage(p, b, { pierce: true, burn: true });
      p.st.burn = b - 1; if (!p.st.burn) delete p.st.burn;
      if (c.phase === 'lost') return;
    }
    if (p.st.blaze) this.applyAll('burn', p.st.blaze);
    if (p.st.dynamo) this.charge(p.st.dynamo);
    if (this.has('coil')) this.hitAllRaw(3);
    if (c.phase !== 'player') return;
    let n = 5 + (p.st.nextDraw || 0);
    delete p.st.nextDraw;
    if (this.has('sunShard')) n += 1;
    if (first && this.has('feather')) n += 2;
    if (first && this.has('bigPack')) n += 2;
    this.draw(n);
    c.firstPlay = first ? true : c.firstPlay;
  }

  play(handIdx, targetUid) {
    const c = this.c;
    const card = c.hand[handIdx];
    if (!card || !this.canPlay(card)) return false;
    const def = CARDS[card.id];
    let t = null;
    if (def.target === 'enemy') {
      t = targetUid ? this.byUid(targetUid) : null;
      if (!t || t.dead || t === this.p) return false;
    }
    c.energy -= this.costOf(card);
    c.hand.splice(handIdx, 1);
    c.played++;
    this.run.stats.cardsPlayed = (this.run.stats.cardsPlayed || 0) + 1;
    this.emit('sfx', { s: def.type === 'atk' ? 'swing' : (def.type === 'pow' ? 'power' : 'card') });

    let times = 1;
    if (c.firstPlay && this.has('prism')) { times++; }
    c.firstPlay = false;
    if (def.type === 'atk') {
      c.attacks++;
      if (this.p.st.echo) { times++; this.p.st.echo--; if (!this.p.st.echo) delete this.p.st.echo; }
      const tally = this.relic('tally');
      if (tally) { tally.n = (tally.n || 0) + 1; if (tally.n >= 10) { tally.n = 0; c.doubleDmg = true; } }
    }
    for (let i = 0; i < times; i++) {
      if (c.phase !== 'player') break;
      let tt = t;
      if (def.target === 'enemy' && (!tt || tt.dead)) { const a = this.alive(); if (!a.length) break; tt = a[0]; }
      def.play(this, this.values(card), tt, card);
    }
    c.doubleDmg = false;

    if (def.type === 'atk' && this.has('drum') && c.attacks % 3 === 0) this.selfSt('str', 1);
    if (this.has('wristband') && !c.wristband && c.played >= 5) { c.wristband = true; this.block(6, true); }

    if (def.type === 'pow') { /* powers leave play */ }
    else if (val(def.exhaust, card.up)) { c.exhaust.push(card); this.emit('exhaust', { uid: card.uid }); }
    else c.discard.push(card);
    this.checkEnd();
    return true;
  }

  usePotion(slot, targetUid) {
    const id = this.run.potions[slot];
    if (!id) return false;
    const def = POTIONS[id];
    let t = null;
    if (def.target === 'enemy') {
      if (!this.c || this.c.phase !== 'player') return false;
      t = this.byUid(targetUid);
      if (!t || t.dead) return false;
    } else if (!def.anytime && (!this.c || this.c.phase !== 'player')) return false;
    this.run.potions[slot] = null;
    def.use(this, t);
    this.emit('sfx', { s: 'potion' });
    if (this.c) this.checkEnd();
    return true;
  }

  endTurn() {
    const c = this.c, p = this.p;
    if (c.phase !== 'player') return false;
    // Hand: curses, ethereal, retain
    const keep = [];
    for (const card of c.hand) {
      const def = CARDS[card.id];
      if (card.id === 'doubt') this.apply(p, 'weak', 1);
      if (card.id === 'burden') this.loseHp(p, 2);
      if (def.ethereal) c.exhaust.push(card);
      else if (def.retain) keep.push(card);
      else c.discard.push(card);
    }
    c.hand = keep;
    if (c.phase === 'lost') return true;
    if (p.st.bulwark) this.block(p.st.bulwark, true);
    if (p.st.plated) this.block(p.st.plated, true);
    if (p.st.shell) this.block(p.st.shell + (p.st.charge || 0), true);
    if (p.st.tesla) {
      const shots = Math.floor((p.st.charge || 0) / 4);
      for (let i = 0; i < shots; i++) this.hitRandomRaw(p.st.tesla);
    }
    if (this.has('mortar') && p.block === 0) this.block(6, true);
    delete p.st.echo;
    if (c.phase !== 'player') return true; // tesla might win the fight
    c.phase = 'enemy';
    c.ei = 0;
    for (const e of this.alive()) if (!e.st.keepBlock) e.block = 0;
    return true;
  }
  hitRandomRaw(n) {
    const a = this.alive(); if (!a.length) return;
    this.damage(a[R.int(this.run.rng.combat, a.length)], n);
  }

  // One enemy acts. Returns true if more steps remain in the enemy phase.
  enemyStep() {
    const c = this.c;
    if (c.phase !== 'enemy') return false;
    while (c.ei < c.enemies.length && (c.enemies[c.ei].dead || c.enemies[c.ei].fresh)) c.ei++;
    if (c.ei >= c.enemies.length) { this.endRound(); return false; }
    const me = c.enemies[c.ei++];
    // Burn
    if (me.st.burn) {
      const b = me.st.burn;
      this.damage(me, b, { pierce: true, burn: true });
      me.st.burn = b - 1; if (!me.st.burn) delete me.st.burn;
      this.emit('sfx', { s: 'burn' });
      if (me.dead) { this.emit('acted', { uid: me.uid }); return c.phase === 'enemy'; }
    }
    const def = ENEMIES[me.id];
    const mv = def.moves[me.intent];
    this.emit('acted', { uid: me.uid, move: mv.name });
    if (mv.dmg) {
      const hits = mv.hits || 1;
      for (let i = 0; i < hits; i++) {
        if (me.dead || this.p.hp <= 0 || c.phase !== 'enemy') break;
        this.attack(me, this.p, this.scaleEnemyDmg(mv.dmg));
      }
    }
    if (c.phase !== 'enemy') return false;
    if (mv.block && !me.dead) this.enemyBlock(me, mv.block);
    if (mv.do && !me.dead) mv.do(this, me);
    me.hist.push(me.intent);
    this.checkEnd();
    return c.phase === 'enemy';
  }

  endRound() {
    const c = this.c, p = this.p;
    const acted = [];
    for (const me of this.alive()) {
      // Enemies summoned this round keep the intent they were summoned with.
      if (me.fresh) { me.fresh = false; continue; }
      if (me.st.rising) this.apply(me, 'str', me.st.rising);
      if (me.st.plated) this.enemyBlock(me, me.st.plated);
      me.turn++;
      acted.push(me);
    }
    for (const me of acted) this.rollIntent(me);
    for (const cr of [p, ...this.alive()]) {
      for (const k of DURATION) {
        if (!cr.st[k]) continue;
        if (cr.ja && cr.ja[k]) { delete cr.ja[k]; continue; }
        cr.st[k]--; if (cr.st[k] <= 0) delete cr.st[k];
      }
    }
    if (!(p.st.charge > 0)) delete p.st.charge;
    this.startTurn(false);
  }

  /* ---------------- intent display ---------------- */
  intentOf(me) {
    const mv = ENEMIES[me.id].moves[me.intent];
    if (!mv) return null;
    const out = { name: mv.name, icons: [] };
    if (mv.dmg) {
      out.dmg = this.attackDmg(me, this.p, this.scaleEnemyDmg(mv.dmg));
      out.hits = mv.hits || 1;
    }
    if (mv.block) out.icons.push('def');
    if (mv.i) out.icons.push(mv.i);
    return out;
  }
}
