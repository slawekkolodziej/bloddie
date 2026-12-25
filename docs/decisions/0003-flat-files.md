# 0003: Draw lists instead of animations, played by the rasterizer alone

Experiment, 2026-12-25. `blood/flat` turns a Lottie file into drawings with keyframed numbers when a page is built. What
plays them knows no layers, shapes or modifiers.

## Recommendation

- **Worth shipping, with our rasterizer** (`blood/tiny`), for every file that passes the check of the build. The others
  keep the engine. Where CSS alone is enough, that stays first.
- **Not on a 2D canvas** (`packages/tiny/src/draw.ts`). It starts 140 ms sooner and is 38 KB smaller, but needs three to four
  times the GPU time, looks different in each browser, and its logic is TypeScript.
- **Never two players on a page**: where one file needs the engine, all go to the engine.

## How it works

- The evaluator runs with `dlist.PLAIN` and gives lists with paths as they are in the file, transforms next to them,
  lines instead of outlines. `flat` samples them at least 60 times a second and puts keyframes back in, those of the file where they fit.
- **The check** (`flatcli/check.blood`) draws the engine's lists and the written file with the same rasterizer, compares
  them as `pnpm visual` does at 100 moments, and samples again where they differ, up to three times. Each round looks at other
  moments. What still differs is refused, with the reason.

## Measurements

352 website files; the holdout was only counted. Sizes in KB gzip.

| | |
|---|---|
| Fit | 313 of 352, holdout 109 of 119 |
| Refused | 25 differ, 14 have what the format leaves out: effects on colors, layer styles, mattes by brightness, text in a font, too large |
| Verdicts, refused files on the engine | rasterizer: the same as the engine for all 352. 2D canvas: 5 worse in Chromium, 4 in Firefox, 11 in WebKit; 3 to 4 better |
| Player | rasterizer 42.8 (with images 44.3, with effects 55.8), 2D canvas 4.6 |

| Whole download | p25 | p50 | p75 | p90 |
|---|---|---|---|---|
| 2D canvas | 5.5 | 12.1 | 64.0 | 287.7 |
| Rasterizer | 43.8 | 51.5 | 106.9 | 332.4 |
| Live, core only | 74.4 | 92.2 | 175.8 | 463.8 |

CPU of the whole browser and GPU, ms per frame, geometric mean of 10 files, second of two runs. Single files vary by 0.2, up to 0.5.

| | CPU 400 px | GPU 400 px | CPU 1000 px | GPU 1000 px |
|---|---|---|---|---|
| Live engine | 1.07 | 0.42 | 1.57 | 0.69 |
| Rasterizer | 1.02 | 0.32 | 1.41 | 0.72 |
| 2D canvas | 1.61 | 1.27 | 1.77 | 3.01 |
| lottie-web svg | 1.19 | 0.43 | 1.52 | 0.93 |

A canvas softens a clip's edge again with every drawing in it, which shows. Drawing such clips on a layer repairs that, and
made `sutd` cost 8.6 ms CPU and 37 ms GPU at 1000 px, where the rasterizer needs 1.3 and 0.9.

## What it cannot do

Text and color slots, markers, themes, scripts that read the page, and hit testing are gone or were not built.

## Before it ships

- `flatcli` is a native program. The build must run it as wasm, as it does `precompile`, and it keeps all samples in
  memory: up to 1.7 GB for files that fit. It has to work in pieces first.
- `sheets/tween.blood` and `flat/tween.blood` do the same thing and should be one. `draw.ts` should go.
