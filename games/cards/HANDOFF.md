# Lanternfall — handoff notes (written 2026-12-09, night)

The roguelike deckbuilder in `games/cards/` is **live, playable start to finish, and pushed**
(last feature commit `5a9a9eb`). Feature freeze: **Thu 2026-12-10, 8pm Pacific**. After that, bug fixes only.
Read `CLAUDE.md` and `docs/brief-cards.md` first. Only edit `games/cards/`.

## What exists
- 2 climbers: **Lamplighter** (Burn + Block), **Stormcaller** (Charge / Discharge).
- 3 acts × 15 floors, branching map (fight, elite, rest, shop, event, treasure, boss), 2 bosses per act.
- ~85 cards, ~30 enemies, 9 elites, 6 bosses, 38 relics, 11 potions, 22 events (incl. start-of-run blessing).
- Saves after every action (`fa.cards.run`, `fa.cards.profile`), resumes mid enemy turn.
- Gloom levels 0–5 per climber (unlocked by winning), stats screen, settings (sound, fast anim, confirm end turn).
- Juice: card fly/draw, damage floats, shake, turn banner, synthesized SFX (`js/audio.js`).

## Code map
- `js/engine.js` combat (all state inside the run JSON) · `js/run.js` map/rewards/shop/events/acts
- `js/data/` cards, enemies + ACTS encounter pools, relics + potions, events
- `js/ui.js` HTML builders · `js/main.js` input, fx, overlays, save/load · `style.css`
- **Never rename card/enemy/relic ids** — saved runs reference them.
- Buttons use custom pointer tap detection (`bindTap` in main.js), with `click` as a deduped fallback.
  Don't re-render synchronously inside `pointerup` (it swallowed the next tap in Chrome).

## Testing tools (`games/cards/tools/`)
- `node games/cards/tools/sim.mjs 300 lamp [gloom]` — headless greedy bot. Baseline at gloom 0:
  ~3–4% wins, most deaths in act 2–3. Humans should do much better. Use for crash checks + balance.
- `node tools/serve.mjs 8081` then `node games/cards/tools/cdp.mjs <script.mjs>` — drives headless Chrome
  over DevTools (touch taps, screenshots into %TEMP%). Page exposes `window.__lf` (run, ui, render, save, Run, Engine).
  - `ui-run.mjs` (env `W H CH SEED`): plays a whole run through the real UI using `uibot.js`.
  - `ui-stuck-repro.mjs`: reproduces the open issue below.

## OPEN ISSUE (was mid-investigation)
In **portrait (820×1180), seed 21, lamp**, the UI bot gets stuck on floor 2 (2× Gutter Rat), turn 2:
`ui.sel = 0` (Strike selected), both rats `.targetable`, energy 4, phase `player`, busy false, no overlay —
yet the bot's `el.click()` on `.cr.enemy` never plays the card; it loops forever (earlier "page navigated/crash"
symptoms were this loop hitting timeouts; memory is fine: ~2 MB heap, 134 DOM nodes).

Not yet known if it's real or a bot artifact. Evidence for artifact: real CDP touch taps (card, then enemy)
against 2 rats worked in landscape. Suspects to check:
1. `bindTap` click fallback being suppressed (`lastFire` / `suppressClickUntil`) for the bot's synthetic clicks.
2. `handlers.enemy` → `playCard` → `eng.canPlay` / `ui.busy` path; log inside `handlers.enemy`.
3. Bot's synthetic `tapSlot` pointer events (pointerId 7) leaving `drag` in a weird state.
Quickest proof: on the iPad, portrait, fight with 2 enemies, tap Strike then tap an enemy — does it play?
If a real finger can hit it, it's a must-fix (you couldn't attack).

## Nice-to-haves if time remains before freeze
- Balance tuning from the user's iPad feedback (act 2 bosses Hollow Crown / Bog Leviathan are the walls for the bot).
- More portrait UI-bot runs on other seeds once the issue above is resolved.
