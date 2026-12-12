# The Cartographer's Descent

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/davidfrancis-bit/makefun-maze-game-entry/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/davidfrancis-bit/makefun-maze-game-entry/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

An original maze-crawling atlas game, built for the make.fun bounty
[Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200).
Six drowned vaults hold the pages of a lost atlas. Chart each procedurally
generated maze by lantern-light, steal its brass keys, dodge the ink wisps,
and escape through the magenta EXIT portal — every run timed, step-counted,
and mapped as you go. After the sixth vault, the endless Deep Charts unroll
forever.

![Cover: Level 3 mid-run — lantern-lit maze, unsealed EXIT portal, atlas half charted](screenshots/1-cover.jpg)

## How to play

Serve the `game/` folder with any static file server and open `index.html`
in a desktop browser. No build step, no network requests, no assets — all
art and sound are generated in code.

- **Move** — WASD / arrow keys (smooth gliding), or click a corridor and
  the cartographer pathfinds there (BFS). Touch swipe also works.
- **Sprint** — hold Shift; stamina drains and refills.
- **Goal** — collect every brass key to unseal the EXIT portal, then reach
  it. The portal is always marked in magenta on the atlas, with an edge
  beacon when it is off-screen.
- **Danger** — ink wisps patrol and chase; being caught sends you back to
  START (keys and gems kept). Red snare traps stun you briefly.
- **Atlas** — the map at right fills in as you explore; charted percentage,
  timer, steps, gems and keys are always on the HUD.
- **Keys** — P/Esc pause, R restart level, M mute, Enter confirm.

Each level ends with a star rating judged against par steps and par time,
plus a score from gems, charting, speed and deaths.

## Features

- Seeded procedural mazes (recursive backtracker + braiding for escape
  loops), six named vaults of growing size, then endless scaling levels
- Fog-of-war lantern radius with explored-memory dimming, breadcrumb trail
- Minimap/atlas that visibly fills in, with player, key, gem and EXIT marks
- Chasing sentries, snare traps, locked exit, sprint stamina, particles,
  screen shake, floating score text, synthesized WebAudio sound effects
- Title, pause, level-complete and victory screens; deterministic
  screenshot modes via `?shot=play|map|win|title&seed=N`

## Layout

- `main.ts` — make.fun hand-in program: copies `game/` + `screenshots/` to
  the output directory and writes `dossier.json` via the vendored library
- `vendor/makefun-game.ts` — kit library, copied unchanged
- `game/index.html`, `game/src/` — the game (`maze.js` generation/BFS,
  `world.js` levels/scoring, `render.js` canvas art, `main.js` state/input,
  `audio.js` synthesized sound)
- `screenshots/` — four real captures (first is the cover); `shots.json`
  lists how each was staged, `tools/screenshot.mjs` retakes them
- `tests/` — `node --test "tests/*.test.mjs"` logic tests (connectivity,
  solvability, fog/atlas, scoring)

## License

MIT — see [LICENSE](LICENSE).
