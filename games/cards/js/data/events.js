// "?" events. choices(api, vals) -> [{label, desc, disabled, go(api) -> outcome}]
// outcome: { text } | { text, pick: {mode, n, cost} } | { fight: [...enemyIds], text } | { cards: [ids], text }
// api is provided by run.js (gold, heal, hurt, maxHp, addCard, curse, relic, potion, upgradeRandom, rand ...)

export const EVENTS = [
  {
    id: 'blessing', title: 'The Lamp Keeper', art: '🧓', acts: [],
    text: 'At the foot of the Gloam, an old keeper trims the last lit lamp. "Few climb anymore. Take something for the road."',
    choices: (a) => [
      { label: 'Warm broth', desc: 'Gain 8 Max HP.', go: (a) => { a.maxHp(8); return { text: 'You feel sturdier.' }; } },
      { label: 'Lighten your pack', desc: 'Remove a card from your deck.', disabled: !a.canRemove(),
        go: () => ({ pick: { mode: 'remove' }, text: 'You leave it by the lamp.' }) },
      { label: 'A lucky trinket', desc: 'Gain a random common relic.', go: (a) => { const r = a.relic('common'); return { text: `The keeper hands you: ${r}.` }; } },
      { label: 'Coin purse', desc: 'Gain 100 gold.', go: (a) => { a.gold(100); return { text: '"Spend it well."' }; } },
      { label: 'Forbidden lore', desc: 'Lose 10% Max HP. Choose 1 of 3 rare cards.',
        go: (a) => { a.maxHp(-Math.ceil(a.run.p.maxHp * 0.1)); return { cards: a.randomCards('rare', 3), text: 'The keeper hesitates, then opens an old book.' }; } },
    ],
  },
  {
    id: 'well', title: 'Wishing Well', art: '⛲', acts: [1, 2, 3],
    text: 'An old stone well hums softly. Coins glitter far below, and something else glints among them.',
    choices: (a) => [
      { label: 'Toss in 35 gold', desc: '50%: gain a relic. Otherwise, nothing.', disabled: a.run.gold < 35,
        go: (a) => { a.gold(-35); if (a.rand() < 0.5) { const r = a.relic(); return { text: `Something rises on the water: ${r}.` }; } return { text: 'The coins sink. Nothing happens.' }; } },
      { label: 'Climb down', desc: 'Lose 9 HP. Gain 70 gold.',
        go: (a) => { a.hurt(9); a.gold(70); return { text: 'Bruised but richer, you climb back out.' }; } },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: 'You walk on.' }) },
    ],
  },
  {
    id: 'camp', title: 'Abandoned Camp', art: '🏕️', acts: [1, 2, 3],
    text: 'Embers still glow in a ring of stones. Packs lie scattered, as if their owners left in a hurry.',
    choices: (a) => [
      { label: 'Rest by the fire', desc: 'Heal 25% of your Max HP.',
        go: (a) => { a.heal(Math.floor(a.run.p.maxHp * 0.25)); return { text: 'You doze for a while. It helps.' }; } },
      { label: 'Search the packs', desc: 'Gain 50 gold and a random potion. Gain a Dread curse.',
        go: (a) => { a.gold(50); a.potion(); a.addCard('dread'); return { text: 'You find coins and a vial. You also feel watched.' }; } },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: 'You leave the camp as you found it.' }) },
    ],
  },
  {
    id: 'shrine', title: 'Shrine of Embers', art: '🛕', acts: [1, 2, 3],
    text: 'A small shrine holds a flame that never flickers. Two offerings are carved into the altar: a hand, and a drop of blood.',
    choices: (a) => [
      { label: 'Pray', desc: 'Upgrade a card.', disabled: !a.canUpgrade(),
        go: () => ({ pick: { mode: 'upgrade' }, text: 'The flame flares, and your card glows with it.' }) },
      { label: 'Offer blood', desc: 'Lose 7 HP. Remove a card from your deck.', disabled: !a.canRemove(),
        go: () => ({ pick: { mode: 'remove', cost: { hp: 7 } }, text: 'The flame takes what you offered, and something more.' }) },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: 'You bow and move on.' }) },
    ],
  },
  {
    id: 'trader', title: 'Hooded Trader', art: '🧥', acts: [1, 2, 3],
    text: '"Rare goods, rare prices," the trader croaks. "I don\'t take gold. I take years."',
    choices: (a) => [
      { label: 'Trade', desc: 'Lose 8 Max HP. Choose 1 of 3 rare cards.',
        go: (a) => { a.maxHp(-8); return { cards: a.randomCards('rare', 3), text: 'A cold hand presses something into yours.' }; } },
      { label: 'Buy vials', desc: 'Pay 40 gold. Gain 2 random potions.', disabled: a.run.gold < 40,
        go: (a) => { a.gold(-40); a.potion(); a.potion(); return { text: '"Good choice."' }; } },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: 'The trader fades into the fog.' }) },
    ],
  },
  {
    id: 'ring', title: 'Mushroom Ring', art: '🍄', acts: [1],
    text: 'A perfect circle of pale mushrooms. They smell sweet. Something underneath the soil is breathing.',
    choices: (a) => [
      { label: 'Eat one', desc: 'Heal 35% of your Max HP. Gain a Doubt curse.',
        go: (a) => { a.heal(Math.floor(a.run.p.maxHp * 0.35)); a.addCard('doubt'); return { text: 'Delicious. Your thoughts go fuzzy.' }; } },
      { label: 'Stomp the ring', desc: 'Fight what lives below. Win a relic.',
        go: () => ({ fight: ['shroom', 'shroom'], relic: true, text: 'The ground erupts!' }) },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: 'You step carefully around the ring.' }) },
    ],
  },
  {
    id: 'statue', title: 'Golden Statue', art: '🗿', acts: [1, 2],
    text: 'A statue of a forgotten king, eyes set with gold coins. A sign reads: TAKE NOTHING.',
    choices: (a) => [
      { label: 'Pry the coins', desc: 'Gain 100 gold. Gain a Greed curse (cannot be removed).',
        go: (a) => { a.gold(100); a.addCard('greed'); return { text: 'The statue seems to frown.' }; } },
      { label: 'Polish it', desc: 'Lose 4 HP. Upgrade a random card.',
        go: (a) => { a.hurt(4); const n = a.upgradeRandom(1); return { text: n ? `You cut your hand on it, but the king seems pleased. Upgraded: ${n}.` : 'Nothing happens.' }; } },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: 'Wise.' }) },
    ],
  },
  {
    id: 'fortune', title: 'Fortune Teller', art: '🔮', acts: [1, 2, 3],
    text: 'An old woman shuffles a deck of worn cards. "Pick one, dear. Fate always picks back."',
    choices: (a) => [
      { label: 'Draw a fortune', desc: 'Choose 1 of 3 uncommon cards.',
        go: (a) => ({ cards: a.randomCards('uncommon', 3), text: 'She smiles at your choice.' }) },
      { label: 'Cross her palm', desc: 'Pay 60 gold. Transform a card.', disabled: a.run.gold < 60 || !a.canRemove(),
        go: () => ({ pick: { mode: 'transform', cost: { gold: 60 } }, text: 'The card changes in your hand.' }) },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: '"Another time, then."' }) },
    ],
  },
  {
    id: 'training', title: 'Training Grounds', art: '🎯', acts: [1, 2, 3],
    text: 'Straw dummies and a weapons rack, untouched for years.',
    choices: (a) => [
      { label: 'Spar hard', desc: 'Lose 7 HP. Upgrade 2 random cards.',
        go: (a) => { a.hurt(7); const n = a.upgradeRandom(2); return { text: n ? `You push yourself. Upgraded: ${n}.` : 'There was nothing left to learn.' }; } },
      { label: 'Practice', desc: 'Upgrade a card.', disabled: !a.canUpgrade(),
        go: () => ({ pick: { mode: 'upgrade' }, text: 'Practice pays off.' }) },
    ],
  },
  {
    id: 'pool', title: 'Still Pool', art: '💧', acts: [1, 2, 3],
    text: 'The water is perfectly clear and perfectly cold.',
    choices: (a) => [
      { label: 'Wash away doubt', desc: 'Remove a card from your deck.', disabled: !a.canRemove(),
        go: () => ({ pick: { mode: 'remove' }, text: 'You feel lighter.' }) },
      { label: 'Drink', desc: 'Heal 15 HP.', go: (a) => { a.heal(15); return { text: 'Refreshing.' }; } },
    ],
  },
  {
    id: 'library', title: 'Forgotten Library', art: '📚', acts: [2, 3],
    text: 'Shelves of crumbling books, and one reading chair that looks very comfortable.',
    choices: (a) => [
      { label: 'Read', desc: 'Choose 1 of 4 cards.',
        go: (a) => ({ cards: a.randomCards(null, 4), text: 'You learn something useful.' }) },
      { label: 'Sleep', desc: 'Heal 40% of your Max HP.',
        go: (a) => { a.heal(Math.floor(a.run.p.maxHp * 0.4)); return { text: 'You wake up refreshed.' }; } },
    ],
  },
  {
    id: 'dice', title: 'Dice Goblin', art: '🎲', acts: [1, 2, 3],
    text: '"One roll! Double or nothing!" The goblin rattles a cup of bone dice.',
    choices: (a) => [
      { label: 'Bet 50 gold', desc: '50%: win 100 gold. 50%: lose it.', disabled: a.run.gold < 50,
        go: (a) => { if (a.rand() < 0.5) { a.gold(50); return { text: 'Sixes! The goblin grumbles and pays up.' }; } a.gold(-50); return { text: 'Snake eyes. The goblin cackles.' }; } },
      { label: 'Steal the dice', desc: 'Gain a random relic. Fight the goblin\'s friends.',
        go: () => ({ fight: null, relic: true, text: 'The goblin whistles. Its friends arrive.' }) },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: '"Coward!"' }) },
    ],
  },
  {
    id: 'smith', title: 'Wandering Smith', art: '⚒️', acts: [2, 3],
    text: 'A smith has set up an anvil by the road. "Fixing or forging?"',
    choices: (a) => [
      { label: 'Fix', desc: 'Pay 40 gold. Upgrade a card.', disabled: a.run.gold < 40 || !a.canUpgrade(),
        go: () => ({ pick: { mode: 'upgrade', cost: { gold: 40 } }, text: 'Good as new. Better, actually.' }) },
      { label: 'Forge', desc: 'Free. Upgrade 1 random card and add a Burden curse.',
        go: (a) => { const n = a.upgradeRandom(1); a.addCard('burden'); return { text: `Upgraded: ${n || 'nothing'}. The work is heavy.` }; } },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: 'The hammer keeps ringing behind you.' }) },
    ],
  },
  {
    id: 'chest', title: 'Chained Chest', art: '🧰', acts: [1, 2, 3],
    text: 'A chest bound in heavy chains. The lock is broken. Whatever kept it shut is gone.',
    choices: (a) => [
      { label: 'Open it', desc: 'Gain a relic. Gain a Burden curse.',
        go: (a) => { const r = a.relic(); a.addCard('burden'); return { text: `Inside: ${r}. The chains wrap around your ankle.` }; } },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: 'Some things stay locked for a reason.' }) },
    ],
  },
  {
    id: 'spirits', title: 'Restless Spirits', art: '👻', acts: [2, 3],
    text: 'Pale shapes drift between the trees. They offer their strength, if you carry their burden.',
    choices: (a) => [
      { label: 'Accept', desc: 'Upgrade all your starter cards. Lose 10% of your Max HP.',
        go: (a) => { a.maxHp(-Math.ceil(a.run.p.maxHp * 0.1)); const n = a.upgradeStarters(); return { text: `${n} cards glow with cold light.` }; } },
      { label: 'Refuse', desc: 'Nothing happens.', go: () => ({ text: 'They drift away.' }) },
    ],
  },
  {
    id: 'ambush', title: 'Ambush', art: '⚠️', acts: [1, 2, 3],
    text: 'You hear a twig snap behind you. Then another. You are surrounded.',
    choices: (a) => [
      { label: 'Fight', desc: 'A hard fight. Win a relic and extra gold.',
        go: () => ({ fight: 'elite', relic: true, text: 'Steel out!' }) },
      { label: 'Run', desc: 'Lose 12 HP.', go: (a) => { a.hurt(12); return { text: 'You escape, bleeding.' }; } },
    ],
  },
  {
    id: 'mirror', title: 'Mirror Lake', art: '🪞', acts: [2, 3],
    text: 'The lake is so still that your reflection keeps moving after you stop. It holds out a hand.',
    choices: (a) => [
      { label: 'Take its hand', desc: 'Duplicate a card in your deck.', go: () => ({ pick: { mode: 'duplicate' }, text: 'Your reflection hands you a perfect copy.' }) },
      { label: 'Break the surface', desc: 'Gain 2 random potions.', go: (a) => { a.potion(); a.potion(); return { text: 'Bottles bob up from the ripples.' }; } },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: 'Your reflection waves goodbye. A little late.' }) },
    ],
  },
  {
    id: 'beggar', title: 'Hooded Pilgrim', art: '🙏', acts: [1, 2, 3],
    text: 'A pilgrim sits by the path with an empty bowl. "Spare a coin, and I’ll carry one of your burdens."',
    choices: (a) => [
      { label: 'Give 50 gold', desc: 'Remove a card from your deck.', disabled: a.run.gold < 50 || !a.canRemove(),
        go: () => ({ pick: { mode: 'remove', cost: { gold: 50 } }, text: 'The pilgrim tucks the card into a sleeve and walks away.' }) },
      { label: 'Share a meal', desc: 'Heal 10 HP. The pilgrim gives you a random potion.', go: (a) => { a.heal(10); a.potion(); return { text: '"Thank you, climber."' }; } },
      { label: 'Ignore them', desc: 'Nothing happens.', go: () => ({ text: 'You walk past.' }) },
    ],
  },
  {
    id: 'altar', title: 'Altar of Stars', art: '✨', acts: [3],
    text: 'Near the peak, a black altar drinks the starlight. It hungers for something living.',
    choices: (a) => [
      { label: 'Offer your vigor', desc: 'Lose 8 Max HP. Gain a rare relic.',
        go: (a) => { a.maxHp(-8); const r = a.relic('rare'); return { text: `The altar gives back: ${r}.` }; } },
      { label: 'Pray for strength', desc: 'Heal to full. Gain a Doubt curse.',
        go: (a) => { a.heal(999); a.addCard('doubt'); return { text: 'You feel whole, and uneasy.' }; } },
      { label: 'Leave', desc: 'Nothing happens.', go: () => ({ text: 'The stars wheel on.' }) },
    ],
  },
  {
    id: 'cache', title: 'Smuggler’s Cache', art: '📦', acts: [2, 3],
    text: 'Under a loose flagstone: coins, vials, and fresh footprints leading away. The owners can’t be far.',
    choices: (a) => [
      { label: 'Take everything', desc: 'Gain 80 gold and a random potion. Then fight the smugglers.',
        go: (a) => { a.gold(80); a.potion(); return { fight: null, text: '"Thief!"' }; } },
      { label: 'Take a little', desc: 'Gain 35 gold.', go: (a) => { a.gold(35); return { text: 'Nobody will miss it.' }; } },
    ],
  },
  {
    id: 'post', title: 'Lantern Post', art: '🏮', acts: [1, 2, 3],
    text: 'An old lantern post, its flame long dead. There is still oil in the reservoir.',
    choices: (a) => [
      { label: 'Light it', desc: 'Heal 12 HP. Upgrade a random card.',
        go: (a) => { a.heal(12); const n = a.upgradeRandom(1); return { text: `The light steadies you.${n ? ' Upgraded: ' + n + '.' : ''}` }; } },
      { label: 'Drain the oil', desc: 'Gain an Ember Brew potion and 25 gold.',
        go: (a) => { a.gold(25); a.potionId('ember'); return { text: 'It will burn well.' }; } },
    ],
  },
];
