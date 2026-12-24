# 0002: Compile animations at build time, next to the live player

Experiment, 2026-12-24. The format, the first picture and the Vite plugin are done; more work at build time and
SVG layers are not.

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

## The first picture

`blood/still` writes the display list of one frame as SVG, and the plugin puts it into the page as an `<img>` in the
element. An `<img>` and not inline `<svg>`: `object-fit` and `object-position` are exactly the player's `fit` and `align`,
it is one node, its ids cannot clash, and it counts for LCP, which a canvas and inline SVG do not.

- **264 of 352** website files get one; the median is 1.0 KB gzip, p75 4.7, p90 15.0. The others have images above
  30,000 bytes (74), images elsewhere (8), an effect SVG lacks (5) or text in a font (1). Two are above 40,000 bytes,
  which is the limit. Up to 4,096 bytes it is part of the HTML, above that a file.
- **It matches**: at 500 px the mean difference to the engine is 0.18 of 255 at the median and 0.74 at p95. That is
  antialiasing. Over all 2,600 pictures of the corpus no file is visibly off in Chromium.
- **The swap**: the canvas lies over the picture and draws the same frame, standing still. The worker says when that
  frame is presented, two animation frames later the picture is hidden, and only then the animation plays. Without
  the two frames 8 of 80 runs flickered; with them none of 80.
- **Less motion**: with a picture there, nothing is downloaded until `play()`.

The runtime for this is the player built once more with `COMPILED` set (`packages/vite/dist/runtime`), and the plugin
makes it the only player of the page. So all animations share one worker and one core: `lean.wasm` if everything
near the viewport is compiled when the worker starts, which gets the parser as a module if something else comes later,
and `engine.wasm` otherwise.

## What it does to a page

`packages/vite/test/page-cost.ts`: a page with 28 KB of its own code and a 70 KB photo above the animation, 4x CPU,
1.6 Mbps, 150 ms, medians of 5 to 7. "Prioritized" is an HTTP/2 host that sends what is urgent first, "even" shares the line.

| p25 file (2 KB) | LCP, prioritized | moves | LCP, even | moves | main thread |
|---|---|---|---|---|---|
| no animation | 772 ms | | 796 | | 16 ms |
| live | 1192 | 1430 | 820 | 1207 | 43 |
| compiled | 812 | 1382 | 828 | 1193 | 39 |
| compiled, picture | 772 | 1718 | 792 | 1593 | 54 |
| picture, `priority` | 848 | 1285 | 1236 | 1356 | 52 |
| lottie-web | 1192 | 1076 | 1192 | 1485 | 92 |
| lottie-web light | 1040 | 905 | 1044 | 1177 | 76 |

- The picture is there with the first paint of the page, 470 to 630 ms. The animation then starts later than without
  one, because it waits for the page to be idle.
- 310 ms of LCP on prioritized hosts come from one word: the player asks for its files with `priority: 'low'`. The live
  player does the same since then, and has an LCP of 812 and moves at 1282.
- Lighthouse (mobile) gives all of them 100 on this page, and 98 to lottie-web when the slowness is real. The score
  does not tell these apart; LCP and the main thread do.
- Layout shift is 0 everywhere.

`priority` starts the downloads with an inline script instead of preload links, and the page hands the responses to
the worker. Safari does not give `as=fetch` preloads to `fetch()`: with links, WebKit made 14 requests instead of 7.
`worker.js` is among them because browsers ask for worker scripts last: without it the p25 file moves 390 ms later.

## Without an engine: elements that CSS moves

A prototype for files in which things only move, turn, grow and fade. `blood/sheets` compares the display lists of all
frames, two for each, and finds what keeps its look under a map and an opacity. Each such thing is a `<div>` with a
still `<svg>` in it, moved by `translate`, `rotate`, `scale` and `opacity` with as few keyframes and curves as stay
within a quarter pixel at 1000. How the file makes things move does not matter, so parents, nested compositions and
expressions are covered. `compile(file, { elements: 'name' })` returns `html` and `css`; the plugin does not use it yet.

- **80 of 352** website files qualify (23%): 55 without images and 25 with. The others: a shape changes (55), a line is
  drawn or changes (53), movement behind a matte (49) or a mask (47), effects (33), color (12), missing images (9), blend
  modes (6), too many elements (6), other (2).
- **Size**, HTML and CSS of the 55, gzip: 1.1 KB at p25, 1.9 at the median, 10.2 at p90, at most about 28. The JSON is
  often larger, but 21 of 55 are not smaller than it. There is nothing else to load.
- **Match**: compared at 150, 500 and 1300 px in Chromium, and at 150 and 500 in Firefox and WebKit, no file is visibly
  off. Small pictures are a bit softer, since browsers scale what they have drawn once.
- **Responsive** by CSS alone. Lengths are parts of the box, `contain` and `cover` are one `min()` or `max()` of container
  units, and both are within 0.2 px in all three browsers for containers from 120 to 1400 px.

| slow page as above, photo and own code, prioritized | LCP | moves | bytes over the empty page |
|---|---|---|---|
| 1.5 KB file: elements | 772 ms | 481 ms | 1.4 KB |
| compiled, picture, `priority` | 508 | 1281 | 78 |
| live | 812 | 1277 | 84 |
| lottie-web light | 1024 | 901 | 47 |
| 46 KB file: elements | 792 | 512 | 21 |
| compiled, picture, `priority` | 492 | 1382 | 99 |
| live | 812 | 1588 | 128 |
| lottie-web light | 1368 | 1387 | 92 |

**What runs where.** Recorded from the screen while the main thread was blocked for 2 s:

| goes on while blocked | `<div>` around `<svg>` | `<svg>` itself | `<g>` in one `<svg>` |
|---|---|---|---|
| Chromium: `translate`, `rotate`, `scale` | yes | **no** | **no** |
| Chromium: `transform`, `opacity` | yes | yes | yes |
| Firefox: all of them | yes | yes | yes |

Linux WebKit stops everything, also a plain `<div>`, so it says nothing about Safari. Safari documents all of these as
accelerated for boxes, and for parts of an SVG only with its new SVG engine. That is why everything is a `<div>`. It has
to be tried on a real Safari.

**Cost of playing**, 400 px at 2x, CPU of all Chromium processes in ms per second, without a GPU, so that drawing the
layers counts as well: elements 16 to 52 for seven files and the engine 44 to 94; with 57 elements 118 against 98. The
main thread takes below 1 for both and 19 to 40 with lottie-web. Layers take 4.5 to 9.5 MB, a canvas 0.7 to 3.

What it cannot do: no `play()`, `seek()`, events, markers or themes, only what CSS has. Files that play once would need
`forwards`, and starting when scrolled into view needs a script or `animation-timeline`. The HTML grows with it, so a file of
20 KB delays the first paint of everything by 40 ms.

Two surprises worth keeping: WebKit takes percentages in `translate` from a box rounded to whole pixels, so moves are
in `cqw`; and Firefox wants a space before a minus sign in `viewBox`.
