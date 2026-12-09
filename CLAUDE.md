# Flight Arcade

Offline HTML5 games for an iPad Air 5 (M1, iPadOS 18) to play on a 12-hour flight.
Installed from GitHub Pages as a Home Screen web app; a service worker precaches every file.

- Live site: https://handsomepwy.github.io/flight-arcade/
- **Hard deadline: Thursday 2026-12-10, 8pm Pacific = feature freeze.** The user tests on the iPad in
  airplane mode that night. The flight is Friday 2026-12-11 at 11am Pacific. Ship playable over ambitious.

## Several agents work on this repo at once

Each agent owns exactly one folder. **Only edit files inside your folder.**

| Owner | Folder |
|---|---|
| main session | everything outside `games/cards/`, including `games/orbitune/`, `games/nonogram/`, `index.html`, `sw.js`, `shared/`, `tools/` |
| deckbuilder agent | `games/cards/` (brief: `docs/brief-cards.md`) |

If you need a change outside your folder, ask the user to pass the request to the owner.
Git: commit only your own paths (`git add games/cards`), then `git pull --rebase && git push`.
Every push to `main` deploys automatically (GitHub Actions, about 1 minute).

## How a game plugs in

- Folder `games/<id>/` with `index.html` (the entry point) and `meta.json`:
  `{ "title", "tagline", "accent": "#hex", "order": n, "wip": true|false }`. The menu is generated from these.
- Every file in the repo is precached automatically by `tools/build.mjs`. There's no list to maintain.
- The menu link is `../../index.html`. Add `<a class="back-link" href="../../index.html">‹</a>`, or your own equivalent.

## Hard rules (offline iPad)

- **No network at runtime.** No CDNs, web fonts, analytics or remote images. Copy any library into your folder.
- **Relative paths only.** The site is served under `/flight-arcade/`, so `/foo.js` breaks it.
- Touch-first. Tap targets ≥ 44px. No hover-only UI. Must work in landscape **and** portrait
  (1180×820 / 820×1180 CSS px) and respect `env(safe-area-inset-*)`.
- Persist progress in `localStorage` (or IndexedDB) and **save often**. iPadOS may kill the app in the
  background, so a run in progress must survive a reload. Namespace your keys: `fa.<id>.*`.
- Audio: create or resume the `AudioContext` inside a touch handler. iOS blocks audio before that.
- Keep it light enough for 60fps. Battery matters on a 12h flight, so don't render continuously when idle.
- `shared/base.css` has dark-theme tokens and resets; using it is optional.

## Local dev

`node tools/serve.mjs [port]` serves the repo with no caching. Use a different port per agent
(main 8765, deckbuilder 8081; 8080 is taken by another app on this PC). The service worker only registers over HTTPS or localhost,
so test offline behaviour on the real Pages site.
