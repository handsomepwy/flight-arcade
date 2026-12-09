// Relics: passive items. Hooks receive the Engine (combat) or the run (map).
// tier: starter | common | uncommon | rare | boss | shop
const R = {};
const relic = (id, def) => { R[id] = { id, ...def }; };

relic('pilotFlame', { name: 'Pilot Flame', emoji: '🕯️', tier: 'starter', text: 'At the end of each combat, heal 6 HP.',
  combatEnd: (run, heal) => heal(6) });
relic('stormJar', { name: 'Storm Jar', emoji: '🫙', tier: 'starter', text: 'Start each combat with 4 Charge. At the end of combat, heal 5 HP.',
  combatStart: (e) => e.charge(4), combatEnd: (run, heal) => heal(5) });

relic('flint', { name: 'Flint', emoji: '🪨', tier: 'common', text: 'Start each combat with 1 Strength.',
  combatStart: (e) => e.selfSt('str', 1) });
relic('acorn', { name: 'Acorn Charm', emoji: '🌰', tier: 'common', text: 'Start each combat with 1 Dexterity.',
  combatStart: (e) => e.selfSt('dex', 1) });
relic('anchor', { name: 'Sea Anchor', emoji: '⚓', tier: 'common', text: 'Start each combat with 10 Block.',
  combatStart: (e) => e.block(10, true) });
relic('lens', { name: 'Glare Lens', emoji: '🔍', tier: 'common', text: 'At the start of each combat, apply 1 Vulnerable to ALL enemies.',
  combatStart: (e) => e.applyAll('vuln', 1) });
relic('oil', { name: 'Lamp Oil', emoji: '🛢️', tier: 'common', text: 'At the start of each combat, apply 3 Burn to ALL enemies.',
  combatStart: (e) => e.applyAll('burn', 3) });
relic('feather', { name: 'Quick Feather', emoji: '🪶', tier: 'common', text: 'Draw 2 extra cards on your first turn of each combat.' });
relic('heartfruit', { name: 'Heartfruit', emoji: '🍓', tier: 'common', text: 'Gain 7 Max HP.',
  pickup: (run) => { run.p.maxHp += 7; run.p.hp += 7; } });
relic('coin', { name: 'Lucky Coin', emoji: '🪙', tier: 'common', text: 'Gain 50% more gold from combat.' });
relic('bedroll', { name: 'Bedroll', emoji: '🛏️', tier: 'common', text: 'Resting heals an additional 15 HP.' });
relic('wristband', { name: 'Leather Wristband', emoji: '🧤', tier: 'common', text: 'Whenever you play 5 cards in a turn, gain 6 Block (once per turn).' });
relic('satchel', { name: 'Potion Satchel', emoji: '👜', tier: 'common', text: 'Gain 1 potion slot.',
  pickup: (run) => { run.potions.push(null); } });

relic('collar', { name: 'Spiked Collar', emoji: '🦔', tier: 'uncommon', text: 'Start each combat with 3 Thorns.',
  combatStart: (e) => e.selfSt('thorns', 3) });
relic('emberStone', { name: 'Ember Stone', emoji: '🔥', tier: 'uncommon', text: 'Whenever you apply Burn, apply 1 additional Burn.' });
relic('mortar', { name: 'Mortar Heart', emoji: '🧱', tier: 'uncommon', text: 'If you end your turn without Block, gain 6 Block.' });
relic('hourglass', { name: 'Hourglass', emoji: '⏳', tier: 'uncommon', text: 'Every third turn, gain 1 Energy.' });
relic('coil', { name: 'Static Coil', emoji: '🌀', tier: 'uncommon', text: 'At the start of your turn, deal 3 damage to ALL enemies.' });
relic('drum', { name: 'Rhythm Drum', emoji: '🥁', tier: 'uncommon', text: 'Every third Attack you play in a turn grants 1 Strength.' });
relic('tally', { name: 'Tally Stick', emoji: '🥢', tier: 'uncommon', text: 'Every 10th Attack you play deals double damage.', counter: true });
relic('pear', { name: 'Golden Pear', emoji: '🍐', tier: 'uncommon', text: 'Gain 12 Max HP.',
  pickup: (run) => { run.p.maxHp += 12; run.p.hp += 12; } });
relic('compass', { name: 'Brass Compass', emoji: '🧭', tier: 'uncommon', text: 'Card rewards offer 4 cards instead of 3.' });
relic('kettle', { name: 'Tea Kettle', emoji: '🫖', tier: 'uncommon', text: 'Whenever you enter a Rest site, heal 8 HP.' });

relic('phoenix', { name: 'Phoenix Plume', emoji: '🪽', tier: 'rare', text: 'The first time you would die, heal to 50% of your Max HP instead.', counter: true });
relic('trimmer', { name: 'Wick Trimmer', emoji: '✂️', tier: 'rare', text: 'Whenever an enemy dies, gain 1 Energy and draw 1 card.' });
relic('heatSink', { name: 'Heat Sink', emoji: '🧊', tier: 'rare', text: 'Unspent Energy carries over to your next turn.' });
relic('chainmail', { name: 'Chain Mail', emoji: '⛓️', tier: 'rare', text: 'Start each combat with 4 Plated (gain 4 Block at the end of each turn).',
  combatStart: (e) => e.selfSt('plated', 4) });
relic('prism', { name: 'Prism', emoji: '🔮', tier: 'rare', text: 'The first card you play each combat is played twice.' });
relic('idol', { name: 'Jade Idol', emoji: '🗿', tier: 'rare', text: 'At the start of each combat, gain 1 Strength and 1 Dexterity.',
  combatStart: (e) => { e.selfSt('str', 1); e.selfSt('dex', 1); } });

relic('twinWick', { name: 'Twin Wick', emoji: '🎇', tier: 'boss', text: 'Gain 1 Energy each turn. You can no longer heal at Rest sites.', energy: 1 });
relic('crackedLens', { name: 'Cracked Monocle', emoji: '🧐', tier: 'boss', text: 'Gain 1 Energy each turn. Enemies start each combat with 1 Strength.', energy: 1,
  combatStart: (e) => { for (const x of e.alive()) e.apply(x, 'str', 1); } });
relic('heavyCrown', { name: 'Heavy Crown', emoji: '🎩', tier: 'boss', text: 'Gain 1 Energy each turn. Card rewards offer 1 fewer card.', energy: 1 });
relic('sunShard', { name: 'Sun Shard', emoji: '☀️', tier: 'boss', text: 'Draw 1 extra card each turn. Lose 8 Max HP.',
  pickup: (run) => { run.p.maxHp = Math.max(1, run.p.maxHp - 8); run.p.hp = Math.min(run.p.hp, run.p.maxHp); } });
relic('urn', { name: 'Ashen Urn', emoji: '⚱️', tier: 'boss', text: 'Gain 1 Energy each turn. Start each combat with 2 Soot in your draw pile.', energy: 1,
  combatStart: (e) => e.addCardToPlayer('soot', 'draw', 2) });
relic('bigPack', { name: 'Traveler\'s Pack', emoji: '🧳', tier: 'boss', text: 'Draw 2 extra cards on your first turn. Gain 2 potion slots and fill them.',
  pickup: (run, api) => { run.potions.push(null, null); api && api.fillPotions(); } });

export const RELICS = R;

/* ---------------- Potions ---------------- */
export const POTIONS = {
  blast: { name: 'Blast Vial', emoji: '💥', target: 'enemy', text: 'Deal 20 damage.', use: (e, t) => e.damage(t, 20) },
  iron: { name: 'Iron Draught', emoji: '🛡️', text: 'Gain 12 Block.', use: (e) => e.block(12, true) },
  ember: { name: 'Ember Brew', emoji: '🔥', text: 'Apply 6 Burn to ALL enemies.', use: (e) => e.applyAll('burn', 6) },
  swift: { name: 'Swift Tonic', emoji: '⚡', text: 'Gain 2 Energy.', use: (e) => e.gainEnergy(2) },
  clarity: { name: 'Clarity', emoji: '🧠', text: 'Draw 3 cards.', use: (e) => e.draw(3) },
  might: { name: 'Might Elixir', emoji: '💪', text: 'Gain 3 Strength.', use: (e) => e.selfSt('str', 3) },
  mist: { name: 'Weakening Mist', emoji: '🌫️', text: 'Apply 3 Weak to ALL enemies.', use: (e) => e.applyAll('weak', 3) },
  fear: { name: 'Fear Draught', emoji: '💔', target: 'enemy', text: 'Apply 3 Vulnerable.', use: (e, t) => e.apply(t, 'vuln', 3) },
  red: { name: 'Red Tonic', emoji: '❤️', anytime: true, text: 'Heal 25% of your Max HP. Can be used outside combat.',
    use: (e) => e.heal(Math.floor(e.p.maxHp * 0.25)) },
  nimble: { name: 'Nimble Oil', emoji: '🤸', text: 'Gain 2 Dexterity.', use: (e) => e.selfSt('dex', 2) },
  spark: { name: 'Bottled Storm', emoji: '🌩️', text: 'Gain 6 Charge.', use: (e) => e.charge(6) },
};
