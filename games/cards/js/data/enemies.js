// Enemy definitions.
// move: { name, dmg, hits, block, i: extra intent icon ('buff'|'debuff'|'summon'|'sleep'|'unknown'), do(e, me) }
// ai(e, me) returns the next move key. me.turn counts this enemy's turns (0 = first).

const E = {};
const enemy = (id, def) => { E[id] = { id, ...def }; };

// Weighted pick that avoids using the same move more than `rep` times in a row.
function pickW(e, me, opts, rep = 2) {
  const last = me.hist.slice(-rep);
  let o = opts.filter(([m]) => !(last.length === rep && last.every((x) => x === m)));
  if (!o.length) o = opts;
  return e.weighted('ai', o);
}
const cycle = (me, seq, offset = 0) => seq[(me.turn + offset) % seq.length];
const last = (me) => me.hist[me.hist.length - 1];

/* ================= ACT 1: The Gloamwood ================= */
enemy('moth', { name: 'Gloom Moth', emoji: '🦋', hp: [11, 15],
  moves: {
    flutter: { name: 'Flutter', dmg: 6 },
    dust: { name: 'Pale Dust', i: 'debuff', do: (e) => e.apply(e.p, 'weak', 1) },
  },
  ai: (e, me) => me.turn === 0 ? 'flutter' : pickW(e, me, [['flutter', 60], ['dust', 40]], 1),
});
enemy('toad', { name: 'Mossback Toad', emoji: '🐸', hp: [20, 24],
  moves: {
    lick: { name: 'Lash Tongue', dmg: 7 },
    puff: { name: 'Puff Up', block: 6, i: 'buff', do: (e, me) => e.apply(me, 'str', 1) },
  },
  ai: (e, me) => pickW(e, me, [['lick', 60], ['puff', 40]]),
});
enemy('shroom', { name: 'Spore Cap', emoji: '🍄', hp: [24, 28],
  moves: {
    slam: { name: 'Cap Slam', dmg: 7 },
    spores: { name: 'Spores', i: 'debuff', do: (e) => { e.apply(e.p, 'frail', 2); e.apply(e.p, 'vuln', 1); } },
  },
  ai: (e, me) => me.turn === 0 ? 'spores' : pickW(e, me, [['slam', 65], ['spores', 35]], 1),
});
enemy('crow', { name: 'Carrion Crow', emoji: '🐦', hp: [14, 17],
  moves: {
    peck: { name: 'Peck', dmg: 2, hits: 3 },
    caw: { name: 'Caw', i: 'buff', do: (e, me) => e.apply(me, 'str', 2) },
  },
  ai: (e, me) => me.turn === 0 ? 'caw' : pickW(e, me, [['peck', 75], ['caw', 25]], 1),
});
enemy('spider', { name: 'Web Spider', emoji: '🕷️', hp: [16, 20],
  moves: {
    bite: { name: 'Bite', dmg: 7 },
    web: { name: 'Webshot', dmg: 3, i: 'debuff', do: (e) => e.apply(e.p, 'weak', 1) },
  },
  ai: (e, me) => pickW(e, me, [['bite', 55], ['web', 45]]),
});
enemy('rat', { name: 'Gutter Rat', emoji: '🐀', hp: [8, 10],
  moves: {
    gnaw: { name: 'Gnaw', dmg: 4 },
    scurry: { name: 'Scurry', block: 4 },
  },
  ai: (e, me) => pickW(e, me, [['gnaw', 70], ['scurry', 30]]),
});
enemy('wisp', { name: 'Lantern Wisp', emoji: '👻', hp: [22, 26],
  moves: {
    smolder: { name: 'Smolder', i: 'buff', do: (e, me) => e.apply(me, 'rising', 2) },
    sear: { name: 'Sear', dmg: 4, i: 'debuff', do: (e) => e.apply(e.p, 'burn', 2) },
  },
  ai: (e, me) => me.turn === 0 ? 'smolder' : 'sear',
});
enemy('golem', { name: 'Bramble Golem', emoji: '🪵', hp: [34, 38],
  init: (e, me) => e.apply(me, 'thorns', 2),
  moves: {
    crush: { name: 'Crush', dmg: 10 },
    harden: { name: 'Harden', block: 10 },
  },
  ai: (e, me) => pickW(e, me, [['crush', 55], ['harden', 45]], 1),
});
enemy('beetle', { name: 'Shell Beetle', emoji: '🪲', hp: [18, 21],
  init: (e, me) => e.apply(me, 'plated', 4),
  moves: {
    ram: { name: 'Ram', dmg: 7 },
    burrow: { name: 'Burrow', block: 6, dmg: 3 },
  },
  ai: (e, me) => pickW(e, me, [['ram', 60], ['burrow', 40]]),
});

// Elites
enemy('stag', { name: 'Gloam Stag', emoji: '🦌', hp: [74, 78], elite: true,
  moves: {
    bellow: { name: 'Bellow', block: 10, i: 'buff', do: (e, me) => e.apply(me, 'str', 3) },
    gore: { name: 'Gore', dmg: 6, hits: 2 },
    charge: { name: 'Antler Charge', dmg: 16 },
  },
  ai: (e, me) => me.turn === 0 ? 'bellow' : (me.turn % 4 === 0 ? 'bellow' : pickW(e, me, [['gore', 50], ['charge', 50]], 1)),
});
enemy('lantern', { name: 'Hollow Lantern', emoji: '🪔', hp: [32, 35], elite: true,
  moves: {
    flare: { name: 'Flare', dmg: 9 },
    kindle: { name: 'Kindle', i: 'debuff', dmg: 3, do: (e) => e.apply(e.p, 'burn', 3) },
    glow: { name: 'Glow', block: 8, i: 'buff', do: (e, me) => e.apply(me, 'str', 2) },
  },
  onAllyDeath: (e, me) => { e.apply(me, 'str', 4); e.healEnemy(me, 10); },
  ai: (e, me) => cycle(me, ['kindle', 'flare', 'glow', 'flare'], me.uid === 'e0' ? 0 : 1),
});
enemy('sentinel', { name: 'Rusted Sentinel', emoji: '🛡️', hp: [82, 86], elite: true,
  init: (e, me) => e.apply(me, 'plated', 6),
  moves: {
    bash: { name: 'Shield Bash', dmg: 13 },
    grind: { name: 'Grind', dmg: 5, hits: 2, i: 'debuff', do: (e) => e.apply(e.p, 'frail', 2) },
    brace: { name: 'Brace', block: 14, i: 'buff', do: (e, me) => e.apply(me, 'plated', 2) },
  },
  ai: (e, me) => cycle(me, ['bash', 'grind', 'brace']),
});

// Boss
enemy('matron', { name: 'The Moth Matron', emoji: '🦋', badge: '👑', hp: [140, 140], boss: true,
  moves: {
    swarm: { name: 'Call the Swarm', i: 'summon', do: (e, me) => { e.summon('moth'); e.summon('moth'); } },
    wingstorm: { name: 'Wingstorm', dmg: 5, hits: 3 },
    dust: { name: 'Choking Dust', i: 'debuff', do: (e) => { e.apply(e.p, 'weak', 2); e.apply(e.p, 'frail', 2); } },
    devour: { name: 'Devour', dmg: 18 },
    molt: { name: 'Molt', block: 20, i: 'buff', do: (e, me) => e.apply(me, 'str', 2) },
  },
  ai: (e, me) => {
    if (me.turn === 0) return 'swarm';
    const step = cycle(me, ['wingstorm', 'dust', 'devour', 'X'], -1);
    if (step !== 'X') return step;
    return e.alive().length < 2 ? 'swarm' : 'molt';
  },
});
enemy('shroomKing', { name: 'The Rot King', emoji: '🍄', badge: '👑', hp: [155, 155], boss: true,
  init: (e, me) => e.apply(me, 'plated', 2),
  moves: {
    sporeburst: { name: 'Spore Burst', i: 'debuff', do: (e) => { e.addCardToPlayer('mire', 'discard', 2); e.apply(e.p, 'vuln', 2); } },
    trample: { name: 'Trample', dmg: 14 },
    rot: { name: 'Rot', dmg: 5, hits: 2, i: 'debuff', do: (e) => e.apply(e.p, 'weak', 1) },
    regrow: { name: 'Regrow', block: 12, i: 'buff', do: (e, me) => { e.healEnemy(me, 8); e.apply(me, 'str', 2); } },
  },
  ai: (e, me) => cycle(me, ['sporeburst', 'trample', 'rot', 'regrow', 'trample']),
});

/* ================= ACT 2: The Sunken Road ================= */
enemy('brigand', { name: 'Road Brigand', emoji: '🗡️', hp: [36, 40],
  moves: {
    stab: { name: 'Stab', dmg: 11 },
    feint: { name: 'Feint', dmg: 7, i: 'debuff', do: (e) => e.apply(e.p, 'weak', 2) },
    guard: { name: 'Sidestep', block: 9, dmg: 5 },
  },
  ai: (e, me) => pickW(e, me, [['stab', 45], ['feint', 30], ['guard', 25]], 1),
});
enemy('boar', { name: 'Thornback Boar', emoji: '🐗', hp: [40, 44],
  init: (e, me) => e.apply(me, 'thorns', 2),
  moves: {
    charge: { name: 'Charge', dmg: 13 },
    root: { name: 'Root Around', block: 10, i: 'buff', do: (e, me) => e.apply(me, 'str', 2) },
  },
  ai: (e, me) => pickW(e, me, [['charge', 60], ['root', 40]], 1),
});
enemy('hag', { name: 'Bog Witch', emoji: '🧙', hp: [34, 38],
  moves: {
    hex: { name: 'Hex', i: 'debuff', do: (e) => { e.addCardToPlayer('soot', 'discard', 2); e.apply(e.p, 'weak', 1); } },
    bolt: { name: 'Curse Bolt', dmg: 10 },
    brew: { name: 'Brew', i: 'buff', do: (e) => { for (const x of e.alive()) e.apply(x, 'str', 2); } },
  },
  ai: (e, me) => me.turn === 0 ? 'hex' : pickW(e, me, [['bolt', 55], ['hex', 25], ['brew', 20]], 1),
});
enemy('leech', { name: 'Mire Leech', emoji: '🪱', hp: [28, 32],
  moves: {
    drain: { name: 'Drain', dmg: 7, i: 'buff', do: (e, me) => e.healEnemy(me, 5) },
    latch: { name: 'Latch', dmg: 4, i: 'debuff', do: (e) => e.apply(e.p, 'vuln', 2) },
  },
  ai: (e, me) => pickW(e, me, [['drain', 60], ['latch', 40]], 1),
});
enemy('rattler', { name: 'Bone Rattler', emoji: '💀', hp: [24, 28],
  moves: {
    rattle: { name: 'Rattle', block: 6, i: 'buff', do: (e) => { for (const x of e.alive()) e.apply(x, 'str', 1); } },
    strike: { name: 'Bone Strike', dmg: 9 },
  },
  ai: (e, me) => pickW(e, me, [['strike', 65], ['rattle', 35]], 1),
});
enemy('asp', { name: 'Ember Asp', emoji: '🐍', hp: [24, 28],
  moves: {
    spit: { name: 'Fire Spit', dmg: 5, i: 'debuff', do: (e) => e.apply(e.p, 'burn', 3) },
    coil: { name: 'Coil', block: 8, i: 'buff', do: (e, me) => e.apply(me, 'str', 1) },
    fang: { name: 'Fang', dmg: 9 },
  },
  ai: (e, me) => pickW(e, me, [['spit', 40], ['fang', 40], ['coil', 20]], 1),
});
enemy('bat', { name: 'Dusk Bat', emoji: '🦇', hp: [16, 19],
  moves: {
    swoop: { name: 'Swoop', dmg: 4, hits: 2 },
    screech: { name: 'Screech', i: 'debuff', do: (e) => e.apply(e.p, 'frail', 1) },
  },
  ai: (e, me) => pickW(e, me, [['swoop', 75], ['screech', 25]], 1),
});
enemy('crab', { name: 'Iron Crab', emoji: '🦀', hp: [36, 40],
  init: (e, me) => e.apply(me, 'plated', 4),
  moves: {
    pinch: { name: 'Pinch', dmg: 6, hits: 2 },
    shell: { name: 'Shell Up', block: 14 },
  },
  ai: (e, me) => pickW(e, me, [['pinch', 60], ['shell', 40]], 1),
});

// Elites
enemy('wyvern', { name: 'Dusk Wyvern', emoji: '🐉', hp: [100, 106], elite: true,
  moves: {
    breath: { name: 'Fire Breath', dmg: 8, i: 'debuff', do: (e) => e.apply(e.p, 'burn', 5) },
    claw: { name: 'Rake', dmg: 6, hits: 3 },
    roar: { name: 'Roar', block: 15, i: 'buff', do: (e, me) => e.apply(me, 'str', 3) },
  },
  ai: (e, me) => cycle(me, ['breath', 'claw', 'roar', 'claw']),
});
enemy('automaton', { name: 'Brass Automaton', emoji: '🤖', hp: [110, 116], elite: true,
  init: (e, me) => e.apply(me, 'plated', 4),
  moves: {
    gear: { name: 'Gear Grind', dmg: 9 },
    charge: { name: 'Building Pressure', block: 12, i: 'unknown' },
    blast: { name: 'Steam Blast', dmg: 28 },
  },
  ai: (e, me) => cycle(me, ['gear', 'charge', 'blast']),
});
enemy('matriarch', { name: 'Witch Matriarch', emoji: '🧙‍♀️', hp: [80, 86], elite: true,
  moves: {
    summon: { name: 'Call Bats', i: 'summon', do: (e) => { e.summon('bat'); e.summon('bat'); } },
    curse: { name: 'Withering Curse', i: 'debuff', do: (e) => { e.apply(e.p, 'weak', 2); e.apply(e.p, 'vuln', 2); e.addCardToPlayer('soot', 'draw', 1); } },
    bolt: { name: 'Hex Bolt', dmg: 14 },
  },
  ai: (e, me) => {
    if (me.turn === 0) return 'summon';
    if (e.alive().length === 1 && last(me) !== 'summon') return 'summon';
    return pickW(e, me, [['bolt', 60], ['curse', 40]], 1);
  },
});

enemy('courtier', { name: 'Hollow Courtier', emoji: '🎭', hp: [16, 19],
  moves: {
    flourish: { name: 'Flourish', dmg: 6 },
    bow: { name: 'Bow', block: 6, i: 'buff', do: (e, me) => e.apply(me, 'str', 1) },
  },
  ai: (e, me) => pickW(e, me, [['flourish', 65], ['bow', 35]], 1),
});

// Bosses
enemy('hollowCrown', { name: 'The Hollow Crown', emoji: '👑', hp: [200, 200], boss: true,
  moves: {
    decree: { name: 'Decree', i: 'debuff', do: (e) => { e.apply(e.p, 'vuln', 2); e.apply(e.p, 'weak', 2); } },
    scepter: { name: 'Scepter Strikes', dmg: 8, hits: 2 },
    court: { name: 'Summon Court', i: 'summon', do: (e) => { e.summon('courtier'); e.summon('courtier'); } },
    regalia: { name: 'Regalia', block: 20, i: 'buff', do: (e, me) => e.apply(me, 'str', 2) },
    execute: { name: 'Execution', dmg: 26 },
  },
  ai: (e, me) => {
    if (me.turn === 0) return 'court';
    const s = cycle(me, ['decree', 'scepter', 'execute', 'regalia', 'scepter', 'X'], -1);
    if (s !== 'X') return s;
    return e.alive().length < 2 ? 'court' : 'execute';
  },
});
enemy('leviathan', { name: 'Bog Leviathan', emoji: '🐊', hp: [215, 215], boss: true,
  init: (e, me) => e.apply(me, 'thorns', 2),
  moves: {
    thrash: { name: 'Thrash', dmg: 5, hits: 3 },
    submerge: { name: 'Submerge', block: 30, i: 'buff', do: (e, me) => e.apply(me, 'str', 2) },
    mire: { name: 'Drag Down', dmg: 10, i: 'debuff', do: (e) => { e.addCardToPlayer('mire', 'draw', 2); e.apply(e.p, 'frail', 2); } },
    jaws: { name: 'Jaws', dmg: 22 },
  },
  ai: (e, me) => cycle(me, ['mire', 'thrash', 'jaws', 'submerge', 'thrash']),
});

/* ================= ACT 3: The Starless Peak ================= */
enemy('eye', { name: 'Watcher Eye', emoji: '👁️', hp: [42, 46],
  moves: {
    gaze: { name: 'Piercing Gaze', i: 'debuff', do: (e) => { e.apply(e.p, 'vuln', 2); e.apply(e.p, 'frail', 2); } },
    beam: { name: 'Beam', dmg: 16 },
  },
  ai: (e, me) => me.turn === 0 ? 'gaze' : pickW(e, me, [['beam', 70], ['gaze', 30]], 1),
});
enemy('hound', { name: 'Eclipse Hound', emoji: '🐺', hp: [50, 55],
  moves: {
    bite: { name: 'Savage Bite', dmg: 9, hits: 2 },
    howl: { name: 'Howl', i: 'buff', do: (e) => { for (const x of e.alive()) e.apply(x, 'str', 3); } },
  },
  ai: (e, me) => pickW(e, me, [['bite', 70], ['howl', 30]], 1),
});
enemy('shard', { name: 'Shard Wraith', emoji: '💠', hp: [48, 52],
  init: (e, me) => e.apply(me, 'plated', 6),
  moves: {
    rain: { name: 'Shard Rain', dmg: 6, hits: 3 },
    refract: { name: 'Refract', block: 16, i: 'buff', do: (e, me) => e.apply(me, 'thorns', 2) },
  },
  ai: (e, me) => pickW(e, me, [['rain', 65], ['refract', 35]], 1),
});
enemy('imp', { name: 'Comet Imp', emoji: '☄️', hp: [30, 34],
  moves: {
    fizz: { name: 'Fizzing', i: 'unknown' },
    burst: { name: 'Burst', dmg: 28, do: (e, me) => e.killEnemy(me, true) },
    zip: { name: 'Zip', dmg: 6 },
  },
  ai: (e, me) => me.turn < 2 ? (me.turn === 0 ? 'zip' : 'fizz') : 'burst',
});
enemy('void', { name: 'Star Eater', emoji: '🌑', hp: [62, 66],
  moves: {
    devour: { name: 'Devour Light', dmg: 18 },
    smother: { name: 'Smother', dmg: 8, i: 'debuff', do: (e) => e.addCardToPlayer('soot', 'draw', 2) },
  },
  ai: (e, me) => pickW(e, me, [['devour', 55], ['smother', 45]], 1),
});
enemy('jelly', { name: 'Drift Jelly', emoji: '🪼', hp: [30, 34],
  moves: {
    sting: { name: 'Sting', dmg: 7, i: 'debuff', do: (e) => e.apply(e.p, 'weak', 1) },
    pulse: { name: 'Glow Pulse', block: 10, i: 'buff', do: (e) => { for (const x of e.alive()) e.apply(x, 'str', 1); } },
  },
  ai: (e, me) => pickW(e, me, [['sting', 65], ['pulse', 35]], 1),
});
enemy('mimic', { name: 'Hungry Chest', emoji: '📦', hp: [58, 62],
  moves: {
    lure: { name: 'Lure', i: 'sleep' },
    chomp: { name: 'Chomp', dmg: 22 },
    lick: { name: 'Lick', dmg: 6, hits: 2 },
  },
  ai: (e, me) => me.turn === 0 ? 'lure' : pickW(e, me, [['chomp', 50], ['lick', 50]], 1),
});

// Elites
enemy('horror', { name: 'Deep Horror', emoji: '🐙', hp: [170, 176], elite: true,
  moves: {
    tentacles: { name: 'Tentacles', dmg: 6, hits: 4 },
    crush: { name: 'Crush', dmg: 28 },
    ink: { name: 'Ink Cloud', block: 15, i: 'debuff', do: (e) => { e.apply(e.p, 'weak', 2); e.apply(e.p, 'frail', 2); } },
  },
  ai: (e, me) => cycle(me, ['ink', 'tentacles', 'crush', 'tentacles']),
});
enemy('titan', { name: 'Clockwork Titan', emoji: '⚙️', hp: [185, 190], elite: true,
  init: (e, me) => e.apply(me, 'plated', 8),
  moves: {
    gears: { name: 'Gearstorm', dmg: 12, hits: 2 },
    overclock: { name: 'Overclock', i: 'buff', do: (e, me) => { e.apply(me, 'str', 4); e.apply(me, 'plated', 2); } },
    hammer: { name: 'Piston Hammer', dmg: 20, i: 'debuff', do: (e) => e.apply(e.p, 'vuln', 2) },
  },
  ai: (e, me) => cycle(me, ['overclock', 'gears', 'hammer']),
});
enemy('twinStar', { name: 'Twin Star', emoji: '🌟', hp: [88, 92], elite: true,
  moves: {
    flare: { name: 'Solar Flare', dmg: 14 },
    orbit: { name: 'Orbit', block: 12, i: 'buff', do: (e) => { for (const x of e.alive()) e.apply(x, 'str', 2); } },
    scorch: { name: 'Scorch', dmg: 6, i: 'debuff', do: (e) => e.apply(e.p, 'burn', 4) },
  },
  onAllyDeath: (e, me) => { e.apply(me, 'str', 5); },
  ai: (e, me) => cycle(me, ['scorch', 'flare', 'orbit'], me.uid === 'e0' ? 0 : 1),
});

// Final bosses
enemy('heart', { name: 'The Gloam Heart', emoji: '🖤', hp: [330, 330], boss: true,
  moves: {
    shadow: { name: 'Shadow Bloom', i: 'debuff', do: (e) => { e.apply(e.p, 'vuln', 2); e.apply(e.p, 'weak', 2); e.apply(e.p, 'frail', 2); e.addCardToPlayer('soot', 'draw', 2); } },
    pulse: { name: 'Pulse', dmg: 2, hits: 10 },
    beat: { name: 'Heartbeat', dmg: 36 },
    grow: { name: 'Grow', block: 20, i: 'buff', do: (e, me) => { e.apply(me, 'str', 3); e.cleanse(me); } },
  },
  ai: (e, me) => cycle(me, ['shadow', 'pulse', 'beat', 'grow', 'pulse', 'beat']),
});
enemy('starWyrm', { name: 'The Star Wyrm', emoji: '🐲', hp: [350, 350], boss: true,
  init: (e, me) => e.apply(me, 'plated', 6),
  moves: {
    comet: { name: 'Comet Fall', dmg: 9, hits: 3 },
    nova: { name: 'Nova', dmg: 15, i: 'debuff', do: (e) => e.apply(e.p, 'burn', 6) },
    coil: { name: 'Starcoil', block: 25, i: 'buff', do: (e, me) => { e.apply(me, 'str', 3); e.apply(me, 'plated', 2); } },
    summon: { name: 'Call Comets', i: 'summon', do: (e) => { e.summon('imp'); e.summon('imp'); } },
  },
  ai: (e, me) => {
    if (me.turn === 0) return 'coil';
    const s = cycle(me, ['comet', 'nova', 'X', 'comet', 'coil'], -1);
    if (s !== 'X') return s;
    return e.alive().length < 2 ? 'summon' : 'nova';
  },
});

export const ENEMIES = E;

export const ACTS = {
  1: {
    name: 'The Gloamwood',
    easy: [['moth', 'moth'], ['toad'], ['crow'], ['spider'], ['rat', 'rat']],
    hard: [['shroom', 'moth'], ['golem'], ['wisp', 'crow'], ['rat', 'rat', 'rat'], ['spider', 'spider'], ['toad', 'moth'], ['beetle', 'rat'], ['wisp', 'spider'], ['beetle', 'moth']],
    elite: [['stag'], ['lantern', 'lantern'], ['sentinel']],
    boss: [['matron'], ['shroomKing']],
  },
  2: {
    name: 'The Sunken Road',
    easy: [['bat', 'bat'], ['asp'], ['leech'], ['brigand']],
    hard: [['brigand', 'asp'], ['boar'], ['hag', 'bat'], ['leech', 'leech'], ['rattler', 'rattler'], ['asp', 'bat', 'bat'], ['boar', 'rattler'], ['crab', 'asp'], ['crab', 'hag']],
    elite: [['wyvern'], ['automaton'], ['matriarch']],
    boss: [['hollowCrown'], ['leviathan']],
  },
  3: {
    name: 'The Starless Peak',
    easy: [['eye'], ['jelly', 'jelly'], ['hound']],
    hard: [['eye', 'hound'], ['shard'], ['imp', 'imp', 'eye'], ['void'], ['hound', 'hound'], ['jelly', 'jelly', 'jelly'], ['mimic', 'imp'], ['shard', 'jelly'], ['void', 'imp']],
    elite: [['horror'], ['titan'], ['twinStar', 'twinStar']],
    boss: [['heart'], ['starWyrm']],
  },
};
