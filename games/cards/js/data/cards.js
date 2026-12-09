// Card definitions. Values given as [base, upgraded] or a single value for both.
// type: atk | skl | pow | status | curse     target: 'enemy' needs a target.
// play(e, v, t, card): e = Engine, v = resolved {d,b,m}, t = target enemy.
// Text placeholders {d} {b} {m} are filled with live values.

export const val = (x, up) => (Array.isArray(x) ? x[up ? 1 : 0] : x);

const C = {};
const card = (id, def) => { C[id] = { id, ...def }; };

/* ---------------- Lamplighter: Burn, Block, Strength ---------------- */
// Starter
card('strike', { char: 'lamp', name: 'Strike', type: 'atk', rarity: 'starter', cost: 1, target: 'enemy', art: '🗡️', d: [6, 9],
  text: 'Deal {d} damage.', play: (e, v, t) => e.hit(t, v.d) });
card('guard', { char: 'lamp', name: 'Guard', type: 'skl', rarity: 'starter', cost: 1, art: '🛡️', b: [5, 8],
  text: 'Gain {b} Block.', play: (e, v) => e.block(v.b) });
card('kindle', { char: 'lamp', name: 'Kindle', type: 'atk', rarity: 'starter', cost: 1, target: 'enemy', art: '🔥', d: [5, 7], m: [3, 4],
  text: 'Deal {d} damage. Apply {m} Burn.', play: (e, v, t) => { e.hit(t, v.d); e.apply(t, 'burn', v.m); } });

// Common
card('emberLash', { char: 'lamp', name: 'Ember Lash', type: 'atk', rarity: 'common', cost: 1, target: 'enemy', art: '🪢', d: [8, 11],
  text: 'Deal {d} damage. If the target has Burn, draw 1 card.',
  play: (e, v, t) => { const had = (t.st.burn || 0) > 0; e.hit(t, v.d); if (had) e.draw(1); } });
card('twinSparks', { char: 'lamp', name: 'Twin Sparks', type: 'atk', rarity: 'common', cost: 1, target: 'enemy', art: '✨', d: [5, 7],
  text: 'Deal {d} damage twice.', play: (e, v, t) => { e.hit(t, v.d); e.hit(t, v.d); } });
card('wideArc', { char: 'lamp', name: 'Wide Arc', type: 'atk', rarity: 'common', cost: 1, art: '🌙', d: [8, 11],
  text: 'Deal {d} damage to ALL enemies.', play: (e, v) => e.hitAll(v.d) });
card('brace', { char: 'lamp', name: 'Brace', type: 'skl', rarity: 'common', cost: 1, art: '🧱', b: [8, 11],
  text: 'Gain {b} Block.', play: (e, v) => e.block(v.b) });
card('smokeVeil', { char: 'lamp', name: 'Smoke Veil', type: 'skl', rarity: 'common', cost: 1, art: '🌫️', b: [5, 8], m: 1,
  text: 'Gain {b} Block. Apply {m} Weak to ALL enemies.', play: (e, v) => { e.block(v.b); e.applyAll('weak', v.m); } });
card('cinderToss', { char: 'lamp', name: 'Cinder Toss', type: 'atk', rarity: 'common', cost: 0, target: 'enemy', art: '🌋', d: [3, 4], m: [2, 3],
  text: 'Deal {d} damage. Apply {m} Burn.', play: (e, v, t) => { e.hit(t, v.d); e.apply(t, 'burn', v.m); } });
card('rummage', { char: 'lamp', name: 'Rummage', type: 'skl', rarity: 'common', cost: 1, art: '🎒', m: [2, 3],
  text: 'Draw {m} cards.', play: (e, v) => e.draw(v.m) });
card('heavyBlow', { char: 'lamp', name: 'Heavy Blow', type: 'atk', rarity: 'common', cost: 2, target: 'enemy', art: '🔨', d: [14, 18], m: [2, 3],
  text: 'Deal {d} damage. Apply {m} Vulnerable.', play: (e, v, t) => { e.hit(t, v.d); e.apply(t, 'vuln', v.m); } });
card('wardStep', { char: 'lamp', name: 'Ward Step', type: 'skl', rarity: 'common', cost: 1, art: '👣', b: [6, 9],
  text: 'Gain {b} Block. Draw 1 card.', play: (e, v) => { e.block(v.b); e.draw(1); } });
card('searingStrike', { char: 'lamp', name: 'Searing Strike', type: 'atk', rarity: 'common', cost: 1, target: 'enemy', art: '☄️', d: [7, 9], m: [1, 2],
  text: 'Deal {d} damage. Apply {m} Vulnerable.', play: (e, v, t) => { e.hit(t, v.d); e.apply(t, 'vuln', v.m); } });
card('oilFlask', { char: 'lamp', name: 'Oil Flask', type: 'skl', rarity: 'common', cost: 1, target: 'enemy', art: '🛢️', m: [5, 8],
  text: 'Apply {m} Burn.', play: (e, v, t) => e.apply(t, 'burn', v.m) });
card('emberWard', { char: 'lamp', name: 'Ember Ward', type: 'skl', rarity: 'common', cost: 1, art: '🏮', b: [6, 9], m: [1, 2],
  text: 'Gain {b} Block. Apply {m} Burn to ALL enemies.', play: (e, v) => { e.block(v.b); e.applyAll('burn', v.m); } });
card('recklessSwing', { char: 'lamp', name: 'Reckless Swing', type: 'atk', rarity: 'common', cost: 0, target: 'enemy', art: '🪓', d: [9, 12],
  text: 'Deal {d} damage. Add a Soot to your discard pile.', play: (e, v, t) => { e.hit(t, v.d); e.addCard('soot', 'discard'); } });
card('lanternJab', { char: 'lamp', name: 'Lantern Jab', type: 'atk', rarity: 'common', cost: 1, target: 'enemy', art: '🥊', d: [5, 7], b: [5, 7],
  text: 'Deal {d} damage. Gain {b} Block.', play: (e, v, t) => { e.hit(t, v.d); e.block(v.b); } });
card('flurry', { char: 'lamp', name: 'Flurry', type: 'atk', rarity: 'common', cost: 1, target: 'enemy', art: '💨', d: [3, 4], m: 3,
  text: 'Deal {d} damage {m} times.', play: (e, v, t) => { for (let i = 0; i < v.m; i++) e.hit(t, v.d); } });
card('deflect', { char: 'lamp', name: 'Deflect', type: 'skl', rarity: 'common', cost: 0, art: '🪞', b: [4, 7],
  text: 'Gain {b} Block.', play: (e, v) => e.block(v.b) });
card('kickUpAsh', { char: 'lamp', name: 'Kick Up Ash', type: 'skl', rarity: 'common', cost: 1, target: 'enemy', art: '🌪️', m: [2, 3],
  text: 'Apply {m} Weak. Draw 1 card.', play: (e, v, t) => { e.apply(t, 'weak', v.m); e.draw(1); } });
card('bulwarkSlam', { char: 'lamp', name: 'Bulwark Slam', type: 'atk', rarity: 'common', cost: [1, 0], target: 'enemy', art: '🏯',
  dyn: (e) => ({ d: e.p.block }),
  text: 'Deal damage equal to your Block[ ({d})].', play: (e, v, t) => e.hit(t, v.d) });

// Uncommon
card('fanFlames', { char: 'lamp', name: 'Fan the Flames', type: 'skl', rarity: 'uncommon', cost: 1, target: 'enemy', art: '🪭', exhaust: [true, false],
  text: 'Double the target\'s Burn.', play: (e, v, t) => { if (t.st.burn) e.apply(t, 'burn', t.st.burn, true); } });
card('steadyHands', { char: 'lamp', name: 'Steady Hands', type: 'pow', rarity: 'uncommon', cost: 1, art: '🤲', m: [2, 3],
  text: 'Gain {m} Dexterity.', play: (e, v) => e.selfSt('dex', v.m) });
card('kindling', { char: 'lamp', name: 'Kindling', type: 'pow', rarity: 'uncommon', cost: [1, 0], art: '🪵', m: 1,
  text: 'Whenever you apply Burn, apply {m} more.', play: (e, v) => e.selfSt('kindling', v.m) });
card('overcharge', { char: 'lamp', name: 'Overcharge', type: 'skl', rarity: 'uncommon', cost: 0, art: '⚡', m: [2, 3], exhaust: true,
  text: 'Gain {m} Energy.', play: (e, v) => e.gainEnergy(v.m) });
card('inferno', { char: 'lamp', name: 'Inferno', type: 'atk', rarity: 'uncommon', cost: 2, art: '🔥', d: [6, 9], m: [4, 5],
  text: 'Deal {d} damage to ALL enemies. Apply {m} Burn to ALL enemies.', play: (e, v) => { e.hitAll(v.d); e.applyAll('burn', v.m); } });
card('innerFire', { char: 'lamp', name: 'Inner Fire', type: 'pow', rarity: 'uncommon', cost: 1, art: '💪', m: [2, 3],
  text: 'Gain {m} Strength.', play: (e, v) => e.selfSt('str', v.m) });
card('stoneCoat', { char: 'lamp', name: 'Stone Coat', type: 'skl', rarity: 'uncommon', cost: 2, art: '🪨', b: [15, 20],
  text: 'Gain {b} Block.', play: (e, v) => e.block(v.b) });
card('heatShield', { char: 'lamp', name: 'Heat Shield', type: 'skl', rarity: 'uncommon', cost: 1, art: '♨️', b: [5, 7], m: [3, 4],
  text: 'Gain {b} Block, plus {m} for each enemy with Burn.',
  play: (e, v) => e.block(v.b + v.m * e.alive().filter((x) => x.st.burn > 0).length) });
card('combust', { char: 'lamp', name: 'Combust', type: 'atk', rarity: 'uncommon', cost: 1, target: 'enemy', art: '💥', d: [5, 7], m: [2, 3],
  text: 'Deal {d} damage, plus {m} for each Burn on the target.', play: (e, v, t) => e.hit(t, v.d + v.m * (t.st.burn || 0)) });
card('lanternWard', { char: 'lamp', name: 'Lantern Ward', type: 'pow', rarity: 'uncommon', cost: 2, art: '🕯️', m: [4, 6],
  text: 'At the end of your turn, gain {m} Block.', play: (e, v) => e.selfSt('bulwark', v.m) });
card('thornmail', { char: 'lamp', name: 'Thornmail', type: 'pow', rarity: 'uncommon', cost: 1, art: '🌵', m: [3, 5],
  text: 'Gain {m} Thorns.', play: (e, v) => e.selfSt('thorns', v.m) });
card('scatterShot', { char: 'lamp', name: 'Scatter Shot', type: 'atk', rarity: 'uncommon', cost: 1, art: '🎇', d: 4, m: [3, 4],
  text: 'Deal {d} damage to a random enemy {m} times.', play: (e, v) => { for (let i = 0; i < v.m; i++) e.hitRandom(v.d); } });
card('stoke', { char: 'lamp', name: 'Stoke', type: 'atk', rarity: 'uncommon', cost: 1, target: 'enemy', art: '🔱', d: [7, 9], m: [3, 4],
  text: 'Deal {d} damage. This card deals {m} more damage this combat.',
  play: (e, v, t, c) => { e.hit(t, v.d); c.bonus = (c.bonus || 0) + v.m; } });
card('burnBright', { char: 'lamp', name: 'Burn Bright', type: 'skl', rarity: 'uncommon', cost: 0, art: '🩸', m: [2, 3],
  text: 'Lose 3 HP. Gain {m} Energy.', play: (e, v) => { e.loseHp(e.p, 3); e.gainEnergy(v.m); } });
card('dullBlade', { char: 'lamp', name: 'Dull Blade', type: 'skl', rarity: 'uncommon', cost: 1, target: 'enemy', art: '🔧', m: [2, 3], exhaust: true,
  text: 'Target enemy loses {m} Strength.', play: (e, v, t) => e.apply(t, 'str', -v.m) });
card('digIn', { char: 'lamp', name: 'Dig In', type: 'skl', rarity: 'uncommon', cost: 1, art: '⛏️', b: [8, 11],
  text: 'Gain {b} Block. Next turn, draw 1 more card.', play: (e, v) => { e.block(v.b); e.selfSt('nextDraw', 1); } });
card('fortify', { char: 'lamp', name: 'Fortify', type: 'skl', rarity: 'uncommon', cost: [2, 1], art: '🏰',
  text: 'Double your Block.', play: (e) => e.block(e.p.block, true) });
card('flashpoint', { char: 'lamp', name: 'Flashpoint', type: 'skl', rarity: 'uncommon', cost: 1, art: '🌟', exhaust: [true, false],
  text: 'ALL enemies lose HP equal to their Burn.',
  play: (e) => { for (const x of e.alive()) if (x.st.burn) e.loseHp(x, x.st.burn, 'burn'); } });
card('backdraft', { char: 'lamp', name: 'Backdraft', type: 'atk', rarity: 'uncommon', cost: 2, target: 'enemy', art: '🌊', d: [11, 14],
  text: 'Deal {d} damage. If you have Block, deal it again.',
  play: (e, v, t) => { e.hit(t, v.d); if (e.p.block > 0) e.hit(t, v.d); } });

// Rare
card('blazeForm', { char: 'lamp', name: 'Blaze Form', type: 'pow', rarity: 'rare', cost: [3, 2], art: '☀️', m: 3,
  text: 'At the start of your turn, apply {m} Burn to ALL enemies.', play: (e, v) => e.selfSt('blaze', v.m) });
card('unbreakable', { char: 'lamp', name: 'Unbreakable', type: 'pow', rarity: 'rare', cost: [2, 1], art: '🗿',
  text: 'Block no longer expires at the start of your turn.', play: (e) => e.selfSt('unbreak', 1) });
card('cataclysm', { char: 'lamp', name: 'Cataclysm', type: 'atk', rarity: 'rare', cost: 2, art: '🌋', d: [18, 24],
  text: 'Deal {d} damage to ALL enemies. Add a Soot to your discard pile.',
  play: (e, v) => { e.hitAll(v.d); e.addCard('soot', 'discard'); } });
card('eternalFlame', { char: 'lamp', name: 'Eternal Flame', type: 'pow', rarity: 'rare', cost: [3, 2], art: '♾️', m: 1,
  text: 'At the start of your turn, gain {m} Energy.', play: (e, v) => e.selfSt('eternal', v.m) });
card('executioner', { char: 'lamp', name: 'Executioner', type: 'atk', rarity: 'rare', cost: 2, target: 'enemy', art: '⚔️', d: [20, 25], m: [3, 4], exhaust: true,
  text: 'Deal {d} damage. If this kills, gain {m} Max HP.',
  play: (e, v, t) => { e.hit(t, v.d); if (t.dead && !e.c.minionKill) e.gainMaxHp(v.m); } });
card('pyre', { char: 'lamp', name: 'Pyre', type: 'skl', rarity: 'rare', cost: 2, target: 'enemy', art: '🪔', m: [10, 14], exhaust: true,
  text: 'Apply {m} Burn.', play: (e, v, t) => e.apply(t, 'burn', v.m) });
card('echo', { char: 'lamp', name: 'Echo', type: 'skl', rarity: 'rare', cost: [1, 0], art: '🔁',
  text: 'This turn, your next Attack is played twice.', play: (e) => e.selfSt('echo', 1) });
card('rebirth', { char: 'lamp', name: 'Rebirth', type: 'skl', rarity: 'rare', cost: 1, art: '🐦‍🔥', m: [10, 15], exhaust: true,
  text: 'Heal {m} HP.', play: (e, v) => e.heal(v.m) });
card('bastion', { char: 'lamp', name: 'Bastion', type: 'skl', rarity: 'rare', cost: 2, art: '🏛️', b: [28, 38], exhaust: true,
  text: 'Gain {b} Block.', play: (e, v) => e.block(v.b) });
card('wildfire', { char: 'lamp', name: 'Wildfire', type: 'pow', rarity: 'rare', cost: [2, 1], art: '🌲',
  text: 'Whenever an enemy dies, apply its Burn to ALL other enemies.', play: (e) => e.selfSt('wildfire', 1) });

/* ---------------- Stormcaller: Charge, Discharge ---------------- */
// Charge is a stacking resource. Discharge cards spend it all for big effects.
card('zap', { char: 'storm', name: 'Zap', type: 'atk', rarity: 'starter', cost: 1, target: 'enemy', art: '⚡', d: [6, 9],
  text: 'Deal {d} damage.', play: (e, v, t) => e.hit(t, v.d) });
card('insulate', { char: 'storm', name: 'Insulate', type: 'skl', rarity: 'starter', cost: 1, art: '🧥', b: [5, 8],
  text: 'Gain {b} Block.', play: (e, v) => e.block(v.b) });
card('gather', { char: 'storm', name: 'Gather Static', type: 'skl', rarity: 'starter', cost: 1, art: '🌀', b: [3, 5], m: [2, 3],
  text: 'Gain {b} Block. Gain {m} Charge.', play: (e, v) => { e.block(v.b); e.charge(v.m); } });
card('arcBolt', { char: 'storm', name: 'Arc Bolt', type: 'atk', rarity: 'starter', cost: 1, target: 'enemy', art: '🌩️', d: [5, 7], m: [3, 4],
  text: 'Discharge: deal {d} damage, plus {m} for each Charge spent.',
  play: (e, v, t) => { const n = e.discharge(); e.hit(t, v.d + v.m * n); } });

card('jolt', { char: 'storm', name: 'Jolt', type: 'atk', rarity: 'common', cost: 0, target: 'enemy', art: '🔌', d: [3, 5], m: 1,
  text: 'Deal {d} damage. Gain {m} Charge.', play: (e, v, t) => { e.hit(t, v.d); e.charge(v.m); } });
card('chainSpark', { char: 'storm', name: 'Chain Spark', type: 'atk', rarity: 'common', cost: 1, art: '⛓️', d: [5, 7], m: 1,
  text: 'Deal {d} damage to ALL enemies. Gain {m} Charge.', play: (e, v) => { e.hitAll(v.d); e.charge(v.m); } });
card('capacitor', { char: 'storm', name: 'Capacitor', type: 'skl', rarity: 'common', cost: 1, art: '🔋', m: [4, 6],
  text: 'Gain {m} Charge.', play: (e, v) => e.charge(v.m) });
card('groundWire', { char: 'storm', name: 'Ground Wire', type: 'skl', rarity: 'common', cost: 1, art: '🪫', b: [7, 10], m: 1,
  text: 'Gain {b} Block. Gain {m} Charge.', play: (e, v) => { e.block(v.b); e.charge(v.m); } });
card('staticField', { char: 'storm', name: 'Static Field', type: 'skl', rarity: 'common', cost: 1, art: '🧲', b: 3, m: [2, 3],
  text: 'Discharge: gain {b} Block, plus {m} for each Charge spent.',
  play: (e, v) => { const n = e.discharge(); e.block(v.b + v.m * n); } });
card('thunderclap', { char: 'storm', name: 'Thunderclap', type: 'atk', rarity: 'common', cost: 1, art: '👏', d: [4, 7], m: 1,
  text: 'Deal {d} damage to ALL enemies. Apply {m} Vulnerable to ALL enemies.', play: (e, v) => { e.hitAll(v.d); e.applyAll('vuln', v.m); } });
card('crackle', { char: 'storm', name: 'Crackle', type: 'atk', rarity: 'common', cost: 1, target: 'enemy', art: '🎆', d: [3, 4], m: 3,
  text: 'Deal {d} damage {m} times.', play: (e, v, t) => { for (let i = 0; i < v.m; i++) e.hit(t, v.d); } });
card('surge', { char: 'storm', name: 'Surge', type: 'skl', rarity: 'common', cost: 1, art: '📶', m: [2, 3],
  text: 'Draw {m} cards. Gain 1 Charge.', play: (e, v) => { e.draw(v.m); e.charge(1); } });
card('flicker', { char: 'storm', name: 'Flicker', type: 'skl', rarity: 'common', cost: 0, art: '💡', b: [4, 6],
  text: 'Gain {b} Block. If you have 5+ Charge, draw 1 card.', play: (e, v) => { e.block(v.b); if ((e.p.st.charge || 0) >= 5) e.draw(1); } });
card('shortCircuit', { char: 'storm', name: 'Short Circuit', type: 'atk', rarity: 'common', cost: 1, target: 'enemy', art: '🔥', d: [9, 12], m: [1, 2],
  text: 'Deal {d} damage. Apply {m} Weak.', play: (e, v, t) => { e.hit(t, v.d); e.apply(t, 'weak', v.m); } });
card('ionShield', { char: 'storm', name: 'Ion Shield', type: 'skl', rarity: 'common', cost: 2, art: '🫧', b: [12, 16], m: 2,
  text: 'Gain {b} Block. Gain {m} Charge.', play: (e, v) => { e.block(v.b); e.charge(v.m); } });
card('lightningRod', { char: 'storm', name: 'Lightning Rod', type: 'atk', rarity: 'common', cost: 2, target: 'enemy', art: '🦯', d: [13, 17], m: 2,
  text: 'Deal {d} damage. Gain {m} Charge.', play: (e, v, t) => { e.hit(t, v.d); e.charge(v.m); } });
card('crosswind', { char: 'storm', name: 'Crosswind', type: 'skl', rarity: 'common', cost: 1, art: '🌬️', b: [6, 9], m: 1,
  text: 'Gain {b} Block. Apply {m} Weak to ALL enemies.', play: (e, v) => { e.block(v.b); e.applyAll('weak', v.m); } });

card('ballLightning', { char: 'storm', name: 'Ball Lightning', type: 'atk', rarity: 'uncommon', cost: 2, target: 'enemy', art: '🔮', d: 6, m: [4, 5],
  text: 'Discharge: deal {d} damage, plus {m} for each Charge spent.',
  play: (e, v, t) => { const n = e.discharge(); e.hit(t, v.d + v.m * n); } });
card('stormFront', { char: 'storm', name: 'Storm Front', type: 'atk', rarity: 'uncommon', cost: 2, art: '⛈️', d: 4, m: [2, 3],
  text: 'Discharge: deal {d} damage to ALL enemies, plus {m} for each Charge spent.',
  play: (e, v) => { const n = e.discharge(); e.hitAll(v.d + v.m * n); } });
card('dynamo', { char: 'storm', name: 'Dynamo', type: 'pow', rarity: 'uncommon', cost: 1, art: '⚙️', m: [2, 3],
  text: 'At the start of your turn, gain {m} Charge.', play: (e, v) => e.selfSt('dynamo', v.m) });
card('conductor', { char: 'storm', name: 'Conductor', type: 'pow', rarity: 'uncommon', cost: 1, art: '🎼', m: [2, 3],
  text: 'Whenever you Discharge, gain {m} Block for each Charge spent.', play: (e, v) => e.selfSt('conductor', v.m) });
card('overload', { char: 'storm', name: 'Overload', type: 'skl', rarity: 'uncommon', cost: 1, art: '🧨', exhaust: [true, false],
  text: 'Double your Charge.', play: (e) => e.charge(e.p.st.charge || 0) });
card('feedback', { char: 'storm', name: 'Feedback', type: 'skl', rarity: 'uncommon', cost: 0, art: '🔄', m: [2, 3],
  text: 'Discharge: gain 1 Energy for every 3 Charge spent. Draw {m} cards.',
  play: (e, v) => { const n = e.discharge(); e.gainEnergy(Math.floor(n / 3)); e.draw(v.m); } });
card('stormShell', { char: 'storm', name: 'Storm Shell', type: 'pow', rarity: 'uncommon', cost: 2, art: '🐚', m: [3, 4],
  text: 'At the end of your turn, gain Block equal to {m} + your Charge.', play: (e, v) => e.selfSt('shell', v.m) });
card('magnetize', { char: 'storm', name: 'Magnetize', type: 'skl', rarity: 'uncommon', cost: 1, target: 'enemy', art: '🧲', m: [2, 3],
  text: 'Apply {m} Vulnerable and {m} Weak.', play: (e, v, t) => { e.apply(t, 'vuln', v.m); e.apply(t, 'weak', v.m); } });
card('staticCling', { char: 'storm', name: 'Static Cling', type: 'atk', rarity: 'uncommon', cost: [1, 0], target: 'enemy', art: '🎈',
  dyn: (e) => ({ d: (e.p.st.charge || 0) * 2 }),
  text: 'Deal damage equal to twice your Charge[ ({d})]. Keep your Charge.', play: (e, v, t) => e.hit(t, v.d) });
card('tesla', { char: 'storm', name: 'Tesla Coil', type: 'pow', rarity: 'uncommon', cost: [2, 1], art: '🗼', m: 3,
  text: 'At the end of your turn, deal {m} damage to a random enemy for each 4 Charge you have.', play: (e, v) => e.selfSt('tesla', v.m) });
card('recharge', { char: 'storm', name: 'Recharge', type: 'skl', rarity: 'uncommon', cost: 1, art: '♻️', m: [3, 4],
  text: 'Draw {m} cards, then discard 1 card at random.',
  play: (e, v) => { e.draw(v.m); e.discardRandom(1); } });
card('pulse', { char: 'storm', name: 'Pulse', type: 'atk', rarity: 'uncommon', cost: 1, target: 'enemy', art: '💓', d: [8, 11],
  text: 'Deal {d} damage. If you have 6+ Charge, gain 1 Energy.', play: (e, v, t) => { e.hit(t, v.d); if ((e.p.st.charge || 0) >= 6) e.gainEnergy(1); } });
card('arcWeld', { char: 'storm', name: 'Arc Weld', type: 'skl', rarity: 'uncommon', cost: 1, art: '🔩', b: [9, 12],
  text: 'Gain {b} Block. Gain 2 Charge.', play: (e, v) => { e.block(v.b); e.charge(2); } });

card('thunderGod', { char: 'storm', name: 'Thunderhead', type: 'pow', rarity: 'rare', cost: [3, 2], art: '🌪️', m: 1,
  text: 'Whenever you gain Charge, deal {m} damage to ALL enemies for each Charge gained.', play: (e, v) => e.selfSt('thunderhead', v.m) });
card('superconduct', { char: 'storm', name: 'Superconductor', type: 'pow', rarity: 'rare', cost: [2, 1], art: '🧊',
  text: 'Discharge no longer spends your Charge.', play: (e) => e.selfSt('supercond', 1) });
card('cascade', { char: 'storm', name: 'Cascade', type: 'atk', rarity: 'rare', cost: 2, art: '🌊', d: [3, 4],
  text: 'Discharge: deal {d} damage to a random enemy once for each Charge spent.',
  play: (e, v) => { const n = e.discharge(); for (let i = 0; i < n; i++) e.hitRandom(v.d); } });
card('eyeOfStorm', { char: 'storm', name: 'Eye of the Storm', type: 'skl', rarity: 'rare', cost: 1, art: '👁️', m: [8, 12], exhaust: true,
  text: 'Gain {m} Charge.', play: (e, v) => e.charge(v.m) });
card('skyfall', { char: 'storm', name: 'Skyfall', type: 'atk', rarity: 'rare', cost: 3, target: 'enemy', art: '🌠', d: [30, 40], exhaust: [true, false],
  text: 'Deal {d} damage.', play: (e, v, t) => e.hit(t, v.d) });
card('livingStorm', { char: 'storm', name: 'Living Storm', type: 'pow', rarity: 'rare', cost: 3, art: '🐲', m: [1, 2],
  text: 'At the start of your turn, gain 1 Energy and {m} Charge.', play: (e, v) => { e.selfSt('eternal', 1); e.selfSt('dynamo', v.m); } });
card('lightningWall', { char: 'storm', name: 'Lightning Wall', type: 'skl', rarity: 'rare', cost: 2, art: '🧱', b: [10, 14], m: 3,
  text: 'Gain {b} Block. Gain {m} Thorns.', play: (e, v) => { e.block(v.b); e.selfSt('thorns', v.m); } });

/* ---------------- Statuses and curses ---------------- */
card('soot', { name: 'Soot', type: 'status', rarity: 'special', cost: null, art: '🌑', text: 'Unplayable.', play: () => {} });
card('mire', { name: 'Mire', type: 'status', rarity: 'special', cost: 1, art: '🟤', exhaust: true, text: 'Does nothing.', play: () => {} });
card('dread', { name: 'Dread', type: 'curse', rarity: 'special', cost: null, art: '😱', text: 'Unplayable.', play: () => {} });
card('doubt', { name: 'Doubt', type: 'curse', rarity: 'special', cost: null, art: '🌀',
  text: 'Unplayable. At the end of your turn, if this is in your hand, gain 1 Weak.', play: () => {} });
card('burden', { name: 'Burden', type: 'curse', rarity: 'special', cost: null, art: '⛓️',
  text: 'Unplayable. At the end of your turn, if this is in your hand, lose 2 HP.', play: () => {} });
card('greed', { name: 'Greed', type: 'curse', rarity: 'special', cost: null, art: '💰', text: 'Unplayable. Cannot be removed.', fixed: true, play: () => {} });

export const CARDS = C;

export const CHARS = {
  lamp: {
    id: 'lamp', name: 'The Lamplighter', emoji: '🏮', hp: 80, accent: '#ff9a3c',
    blurb: 'Sturdy and patient. Sets enemies alight with Burn, then outlasts them behind thick Block.',
    deck: ['strike', 'strike', 'strike', 'strike', 'strike', 'guard', 'guard', 'guard', 'guard', 'kindle'],
    relic: 'pilotFlame',
  },
  storm: {
    id: 'storm', name: 'The Stormcaller', emoji: '🌩️', hp: 76, accent: '#7cc4ff',
    blurb: 'Builds Charge, then Discharges it all at once. Big turns, careful setup.',
    deck: ['zap', 'zap', 'zap', 'zap', 'insulate', 'insulate', 'insulate', 'insulate', 'gather', 'gather', 'arcBolt'],
    relic: 'stormJar',
  },
};

export function cardPool(char, rarity) {
  return Object.values(C).filter((c) => c.char === char && c.rarity === rarity).map((c) => c.id);
}

export const KEYWORDS = {
  Block: 'Prevents damage. Expires at the start of your next turn.',
  Burn: 'At the start of its turn, takes damage equal to Burn (ignores Block), then Burn goes down by 1.',
  Vulnerable: 'Takes 50% more damage from attacks.',
  Weak: 'Deals 25% less damage with attacks.',
  Frail: 'Gains 25% less Block from cards.',
  Strength: 'Adds to damage dealt by attacks.',
  Dexterity: 'Adds to Block gained from cards.',
  Thorns: 'When attacked, deals this much damage back.',
  Exhaust: 'Removed from play until the end of combat.',
  Ethereal: 'Exhausted if it is still in your hand at the end of your turn.',
  Retain: 'Stays in your hand at the end of your turn.',
  Unplayable: 'Cannot be played.',
  Charge: 'A resource that stays between turns. Lost at the end of combat.',
  Discharge: 'Spends ALL your Charge. The effect grows with each Charge spent.',
  Soot: 'An unplayable status card that clogs your hand.',
  Energy: 'Spent to play cards. Refills each turn.',
};
