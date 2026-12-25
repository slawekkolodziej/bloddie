# 0003: Draw lists instead of animations, played by the rasterizer alone

Experiment, 2026-12-25. `blood/flat` turns a Lottie file into drawings with keyframed numbers when a page is built. What
plays them knows no layers, shapes or modifiers.

## Recommendation

- **Worth shipping, with our rasterizer** (`blood/tiny`), for every file that passes the check of the build. The others
  keep the engine. Where CSS alone is enough, that stays first.
- **Not on a 2D canvas** (`packages/tiny/src/draw.ts`). It starts 0.1 s sooner and is 19 to 48 KB smaller, but needs two and a
  half times the GPU time, looks different in each browser, and its logic is TypeScript.
- **What it gains is loading**, not playing: that costs the same as with the live engine.
- **Never two players on a page**: where one file needs the engine, all go to the engine.

## How it works

- The evaluator runs with `dlist.PLAIN` and gives lists with paths as they are in the file, transforms next to them,
  lines instead of outlines. `flat` samples them at least 60 times a second and puts keyframes back in, those of the file where they fit.
- `blood/tween` finds the keyframes, for `sheets` as well. What stands still has to do so in the file too: a value that creeps
  on unseen makes the player draw its area again for every frame, up to three times what the live engine does.
- **The check** (`precompile/check.blood`) draws the engine's lists and the written file with the same rasterizer, compares
  them as `pnpm visual` does at 100 moments, and samples again where they differ, up to three times. Each round looks at other
  moments. What still differs is refused, with the reason.
- **It all runs in `precompile.wasm`**, which grows from 692 to 1,120 KB; browsers never load it. What moments have in common is
  in memory once: 228 MB of wasm memory for the worst file, where the prototype took 2.7 GB. A file whose samples need more
  than 400 MB is refused.
- **The file is a tape of numbers** (`flat/write.blood` describes it) that the player walks along for every frame, without trees
  or types of its own. Whatever bytes are damaged, it draws something: 12,780 damaged files gave no trap.
- **The rasterizer comes in six builds**, without the parts that a page's files do not need. `packages/tiny/parts.ts` has the list and
  picks one. With its small build each file gets the same pixels as with the full one. The live engine pays nothing for this.

## Measurements

352 website files; the holdout was only counted. Sizes in KB gzip.

| | |
|---|---|
| Fit | 315 of 352, holdout 109 of 119 |
| Refused | 20 differ, 6 lack an image, 11 have what the format leaves out: effects on colors, layer styles, mattes by brightness, text in a font |
| Verdicts, refused files on the engine | rasterizer: the same as the engine for all that fit. 2D canvas: 5 worse in Chromium, 4 in Firefox, 9 in WebKit; 3 to 4 better, and in WebKit one file takes over 20 s |
| Player | rasterizer 2.2 and one of the builds below, 2D canvas 4.6 |
| Build time per file | p50 0.5 s, p90 2 s, slowest 16 s, with 6 at a time |

| Build | Shapes in solid colors | Shapes, images | Shapes, lines | Shapes, lines, gradients, layers | Those, images | Everything, with effects |
|---|---|---|---|---|---|---|
| KB | 21.0 | 24.8 | 27.2 | 33.4 | 37.0 | 50.3 |
| Files | 24 | 26 | 62 | 91 | 62 | 50 |

A build for each mix of parts would save 2.5 KB more on average. A page with several files needs the build that has the parts of all.

| Whole download | p25 | p50 | p75 | p90 |
|---|---|---|---|---|
| 2D canvas | 5.6 | 12.1 | 65.1 | 288.1 |
| Rasterizer | 34.2 | 43.8 | 103.4 | 331.2 |
| Live, core only | 74.4 | 92.2 | 175.8 | 463.8 |

CPU of the whole browser and GPU, ms per frame, geometric mean of 10 files, best of three rounds, each player with its own
clock. The live engine and the rasterizer are within what two runs differ by. The 2D canvas was measured in an earlier run,
with files in which more was moving.

| | CPU 400 px | GPU 400 px | CPU 1000 px | GPU 1000 px |
|---|---|---|---|---|
| Live engine | 0.74 | 0.86 | 1.19 | 1.36 |
| Rasterizer | 0.70 | 0.91 | 1.29 | 1.43 |
| 2D canvas | 1.37 | 2.21 | 1.33 | 4.02 |
| lottie-web svg | 1.16 | 1.10 | 1.48 | 1.64 |

From a cold cache, on a slow connection and device, `packages/vite/test/page-cost.ts`, in ms until it plays:

| | telesign, 2.7 KB | quore, 36 KB |
|---|---|---|
| Live engine | 919 | 1153 |
| Live engine with `priority` | 757 | 971 |
| Rasterizer | 655 | 710 |
| 2D canvas | 569 | 609 |

A canvas softens a clip's edge again with every drawing in it, which shows. Drawing such clips on a layer repairs that, and
made `sutd` cost 3.3 ms CPU and 16.5 ms GPU at 1000 px while it shows only two of five frames. The rasterizer needs 1.1 and 1.6.

## What it cannot do

Text and color slots, markers, themes, scripts that read the page, and hit testing are gone or were not built.

## Before it ships

- The plugin has to use it: pick the build, cache what is compiled, and send a page's files to the engine if one does not fit.
- `packages/tiny/src/draw.ts` should go, if the rasterizer it is.
- A build that takes 13 s and more for a file needs that cache.
