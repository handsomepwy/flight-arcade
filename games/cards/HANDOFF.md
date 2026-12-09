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
  - `ui-stuck-repro.mjs`: was the repro for the (now fixed) issue below.

## Resolved 2026-12-10: portrait stuck bot
Cause: `#app` carried `data-act` (per-act tint), so `bindTap` matched the root on every tap and armed the 700ms
click de-dup, swallowing the bot's synthetic `el.click()` on enemies. Real touch taps worked. Renamed to `data-tint`;
`bindTap` now ignores the root. **Never put `data-act` on a container.** UI bot ran clean on 5 seeds (portrait + landscape).

## Nice-to-haves if time remains before freeze
- Balance tuning from the user's iPad feedback (act 2 bosses Hollow Crown / Bog Leviathan are the walls for the bot).
