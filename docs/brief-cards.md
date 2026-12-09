# Brief: roguelike deckbuilder (`games/cards/`)

Read `CLAUDE.md` first. It has the shared rules, the deadline and the folder ownership.

## What to build

An **original** single-player roguelike deckbuilder for touch: climb a branching map, fight turn-based
card battles, and grow your deck, relics and HP over a run. It's a well-known genre (Slay the Spire,
Monster Train and so on), but use **your own** setting, card names, enemies, relics and look. Don't reuse
any specific game's content.

The user wants something deep enough to replay for hours on a flight.
They dislike idle/incremental games. They like real decisions.

## Scope (MVP first, then grow)

**MVP (aim: playable end to end by Wednesday night Pacific)**
- 1 character, starter deck of ~10 cards, 3 energy per turn, draw 5.
- Core mechanics: damage, block (expires each turn), enemy intents shown in advance, a few statuses
  (e.g. vulnerable, weak, strength, poison or burn).
- Map: 1 act, about 12–15 floors, branching paths. Node types: fight, elite, rest (heal or upgrade a card),
  shop, event, treasure, boss.
- After a fight: pick 1 of 3 cards (or skip) and gain gold.
- About 30 cards, about 8 normal enemies, 2 elites, 1 boss, about 10 relics.
- Save the run after every action, then resume on reload. Win and lose screens, and a new run.

**Then, in roughly this order of value**
- 3 acts with harder enemy pools and a boss each. Card upgrades. More cards (~60), relics (~25), events.
- A second character with a different mechanic.
- Difficulty levels unlocked by winning. A stats screen.
- Juice: card fly and draw animations, damage numbers, screen shake, simple Web Audio sound effects (synthesized, no files needed).

## Constraints

- Plain HTML/CSS/JS (ES modules are fine), with no build step or framework. Or vendor a small library into the folder.
- No image assets required. CSS, SVG and emoji (Apple emoji render well on iPad) are enough for a clean, readable look.
  Readability at arm's length on a 10.9" screen matters more than ornament.
- Input: tap a card to select it, then tap a target (or drag a card onto the target). Long-press or tap a card or enemy to see full details.
- Seeded RNG so a run can be saved and restored exactly.
- Test at 1180×820 and 820×1180 in a desktop browser (device toolbar). Touch events plus pointer events.

## Workflow

- Work in your own clone (e.g. `E:\varpro\flight-arcade-cards`), not the main session's folder.
- Serve locally with `node tools/serve.mjs 8081`.
- Commit and push early and often (`git add games/cards && git commit && git pull --rebase && git push`).
  The user checks progress on the live site.
- Set `"wip": false` in `games/cards/meta.json` once the MVP is playable end to end. Rename the
  title and tagline to your game's name.
- Feature freeze Thursday 8pm Pacific. After that, bug fixes only.
