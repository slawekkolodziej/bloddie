# 0002: Compile animations at build time, next to the live player

Experiment, 2026-12-24. Steps A (the format) and the measurements are done; the plugin, the still first
picture, more work at build time and SVG layers are not.

## Decision

A build step turns a Lottie file into a `.blo` file that the same engine and worker draw. It replaces the
parser (14.8 KB gzip) with a reader (7.6 KB) and the JSON with something smaller. Evaluation, rasterizing
and every resolution-dependent choice stay at run time, so a compiled animation is as responsive as a live one.

- **`blood/binary`** reads, **`blood/compile`** writes, **`blood/precompile`** is both plus the parser as wasm for
  Node, with `packages/vite/src/compile.ts` around it. No native binary, no install script.
- **The format** is a walk of `model.Comp` without loss. Integers are sorted by meaning into 89 lanes, which
  deflate well; numbers are multiples of a decimal grid where that gives back the same `f32`, and raw bits
  otherwise. Repeated properties, shape lists, transforms and easings are written once. Names go unless there
  are expressions, which can ask for them. Files are deflated by us, so a host needs no setting for the type.
- **A file only fits its version**: magic, version and a checksum of the content. Anything else is an error
  with a message. Indices are valid by construction, sizes and depth are bounded, and every loop is paid for in
  bytes of the file.
- **Two cores from one build**: `engine.wasm` has the parser merged in; `lean.wasm` is for pages with only
  compiled animations. Modules fit both.
- **Files with slots stay Lottie**: a slot value is Lottie JSON and takes the parser.

## Challenged, and dropped

| Idea | Why not |
|---|---|
| An engine tree-shaken for each animation | The user measured it before this started: not worth it |
| A range coder | Smaller alone, but slower to read and no smaller once compared with deflated lanes |
| Rounding coordinates to a tolerance | Saves about nothing over exact grids, and would show at large sizes |
| The parser as its own file on live pages | 80 to 90 ms slower on a throttled network: it competed with the animation |

## Measurements

352 website files, the holdout excluded. Sizes in KB, quantiles of each column on its own.

| | p25 | p50 | p75 | p90 | sum |
|---|---|---|---|---|---|
| Lottie, gzip | 2.6 | 22.7 | 112.1 | 436.1 | 52.78 MB |
| Lottie, brotli | 2.2 | 20.4 | 101.3 | 432.6 | 49.68 MB |
| Compiled, as sent | 1.5 | 12.1 | 66.9 | 303.4 | 44.57 MB |
| Whole page live, gzip | 90.4 | 125.3 | 222.0 | 538.2 | 86.28 MB |
| Whole page compiled, gzip | 79.4 | 108.6 | 171.6 | 413.2 | 75.37 MB |
| Whole page live, brotli | 79.8 | 109.2 | 194.5 | 522.1 | 79.21 MB |
| Whole page compiled, brotli | 70.1 | 97.4 | 153.7 | 393.6 | 69.92 MB |

The page is JavaScript, wasm with the modules the file needs, and data. 207 files need only the core.

First animated frame in Chromium at 4x CPU, 1.6 Mbps and 150 ms, the best of 9 runs taking turns. `main` is the
player without this work:

| File | main | live | compiled | page live | page compiled |
|---|---|---|---|---|---|
| p25 | 637 ms | 639 | 598 | 82.2 KB | 74.8 |
| p50, needs `expr` | 809 | 808 | 777 | 118.5 | 110.9 |
| p75 | 993 | 1013 | 872 | 107.2 | 86.3 |
| p90 | 1505 | 1507 | 1018 | 206.4 | 151.3 |
| one large image | 1876 | 1902 | 1631 | 227.8 | 218.3 |
| several modules | 976 | 968 | 821 | 133.8 | 116.0 |

Main-thread time is 31 to 56 ms in all of them, without a pattern: the work was in the worker already.
Compiled pages make up to one request more, for the reader.

Correctness: live and compiled pixels are equal in all 2,939 files of the corpus that compile, of 2,980, at six
canvas sizes from 100 to 1600 pixels wide and four frames. The other 41 have slots. 339,065 damaged files
with a repaired checksum were drawn without a trap.

## Where it does not help

- **Small files**: the core is most of the page. Half the pages shrink by 9% or less.
- **Files with images** (104 of 352): images are compressed already. Against brotli they come to 37.1 MB
  instead of 36.5 MB, and only recompressing the images could change that.
- **Main-thread time**, as above.
- 14 files are larger than their brotli JSON, 1 is larger than its gzip JSON.

The live player pays 0.5 KB in the core and 0.3 KB in the worker for both kinds sharing them.

## Next

The core is the floor of about 70 KB that this format cannot go below. What gets under it is a first picture
that needs no engine, and SVG layers for simple files. Before that, expressions turned into keyframes save
the most of any build step: `expr` is 34 KB for files that often only loop.
