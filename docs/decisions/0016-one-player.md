# 0016: One player with on-demand modules

Decided 2026-12-31.

## Why we changed course

Over several steps ([0003](0003-flat-files.md), [0008](0008-rive.md), [0012](0012-patches.md), [0015](0015-one-core.md)), Bloddie grew three separate player families and dozens of pre-baked builds:

- The unified WebAssembly rasterizer (`engine.wasm` with `wasm-split` modules).
- A separate 2D canvas backend (`render="canvas"` with `clock.wasm`, `canvas*.js`, `page*.js`, `films*.js`, `reel-sheet.wasm`, and `acts-sheet.wasm`).
- A separate live Rive player (`bloddie/riv`, `riv.js`, `riv-worker.js`, and `riv-score.js`).

That shape was a wrong turn. It duplicated workers, page entry points, bundler rules, and documentation. It pushed the npm package to 5.76 MB packed (12.25 MB unpacked) and asked users to choose between incompatible player imports and render backends.

## Decision

Bloddie ships **one player** and **pure CSS**:

1. **One unified player with on-demand modules.** Compiled Lottie files, original Lottie files, compiled Rive programs, and raw `.riv` files all run in one shared worker on one `engine.wasm` base. The worker fetches only the `wasm-split` and JS modules that the animations on the page need.
2. **Live `.riv` moves into the unified player.** Remove `bloddie/riv`, `riv.js`, `riv-worker.js`, and `riv-score.js`. When `<bloddie-player>` or `Player` opens a raw `.riv` file, the worker loads `translate.js` and `riv.wasm` (plus on-demand `riv-*.wasm` modules), translates the file into a program, and runs it on the same `engine.wasm` + `reel.wasm`/`acts.wasm` pipeline. Pages without raw `.riv` files download none of the translator.
3. **Remove the 2D canvas backend (`render="canvas"`) for now.** Delete `clock.wasm`, `canvas*.js`, `page*.js`, `films*.js`, `reel-sheet.wasm`, `acts-sheet.wasm`, and the `render="canvas"` option from the plugins and docs.

## Why remove the 2D canvas backend

Its only advantage is download size. A minimal 2D canvas player is about 16–20 KB gzipped, compared with ~44–48 KB for `lottie-web light` and ~45 KB for Bloddie's compiled rasterizer. A 2D canvas "light" player would beat `lottie-web light` on download size as well.

In practice, that gain does not pay for its cost:

- **Higher CPU and GPU cost.** Measurements in [0003](0003-flat-files.md) show +50% CPU (`1.07` vs `0.71 ms`) and 2× GPU (`1.69` vs `0.83 ms` at 400 px; `2.92` vs `1.38 ms` at 1000 px) even on the files its guard accepts.
- **Incomplete coverage and visual drift.** The 2D canvas backend skips blurs, shadows, blend modes, and complex layers (about 25% of compiled files), caps canvases at 2 megapixels, and renders edges differently across browsers.
- **Small perceived benefit.** The build plugin already puts the first frame SVG inline in HTML, so visitors see the animation with the page text immediately. Saving ~25 KB on a background worker script rarely changes perceived load time.
- **User and maintenance complexity.** Explaining when `render="canvas"` helps, when it falls back to `raster`, and keeping a second renderer working across every bundler complicates the tool for everyone.

## If we revisit 2D canvas later

If a future use case justifies a 2D canvas light player, do not rebuild it as a matrix of pre-baked player variants (`page-sound.js`, `canvas-images-slots.js`, `reel-sheet.wasm`, and so on).

Build it with the same modular architecture as the unified rasterizer: one base player plus on-demand modules, sharing the same Blood playback and evaluation packages underneath, exposed through one clear opt-in entry point. Warn at build time if a page loads both renderers together.

## Impact

- Adding lazy raw `.riv` dispatch to `worker.js` costs about 280 B gzip (`10.28 KB` gzip total); `translate.js` is `1.98 KB` gzip and loads only when a raw `.riv` file is opened.
- Removing the 2D canvas variants and the separate Rive player drops the packed npm package from 5.76 MB (12.25 MB unpacked) to **3.24 MB (6.52 MB unpacked, 136 files)**.
