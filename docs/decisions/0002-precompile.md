# 0002: What a build step does: first pictures and CSS, no format of our own

Decided 2026-12-24. `packages/vite` is a Vite plugin that needs no change to the player: `engine.wasm`, its modules and
all of the player's JavaScript are the same bytes with and without it.

## Decision

For each animation the plugin does one of two things:

- **CSS**, where the file only moves, turns, scales and fades things and that is cheap: still `<svg>` elements that CSS
  moves. No script, no wasm.
- **The engine** otherwise, with the original file under a hashed name, and where it fits a picture of the first frame.
  `priority` on the element adds a script to the head that starts the downloads.

`blood/still` writes a frame as SVG, `blood/sheets` finds what moves as one piece, and `blood/precompile` is both with the
parser and the evaluator as wasm for Node. There is one interpretation of a Lottie file: that of the engine. Two switches
in the evaluator are for this. `dlist.PENS` keeps lines as lines. `dlist.BEYOND` keeps paths that reach out of the picture whole, instead of removing the parts that nobody can see.
Both are off in the engine, and leave no trace there.

## What a page gets

`packages/vite/test/page-cost.ts`: a page with 28 KB of its own code and a 70 KB photo above the animation, 4x CPU,
1.6 Mbps, 150 ms, medians of 7, in ms. "Prioritized" is an HTTP/2 host that sends what is urgent first, "even" shares
the line. KB are those over the page without an animation.

| 1.5 KB file | paint, prioritized | moves | paint, even | moves | main thread, playing | KB | requests |
|---|---|---|---|---|---|---|---|
| no animation | 780 | | 788 | | | | |
| live | 832 | 1309 | 844 | 1228 | 0 ms/s | 83 | 3 |
| live, picture | 492 | 1377 | 656 | 1283 | 0 | 85 | 3 |
| live, picture, `priority` | 496 | 1014 | 824 | 1400 | 0 | 85 | 3 |
| CSS | 792 | 514 | 824 | 643 | 0 | 1.7 | 0 |
| lottie-web | 1188 | 1130 | 1196 | 1482 | 20 | 76 | 1 |
| lottie-web light | 1048 | 924 | 1052 | 1172 | 17 | 47 | 1 |

| 24 KB file with an image | paint, prioritized | moves | paint, even | moves | main thread, playing | KB | requests |
|---|---|---|---|---|---|---|---|
| live | 824 | 1760 | 820 | 1564 | 0 ms/s | 137 | 6 |
| live, picture | 944 | 1955 | 896 | 1707 | 0 | 154 | 7 |
| live, picture, `priority` | 1592 | 1350 | 1612 | 1805 | 0 | 154 | 7 |
| CSS | 864 | 525 | 900 | 725 | 0 | 17 | 1 |
| lottie-web | 1308 | 1303 | 1200 | 1655 | 19 | 99 | 1 |
| lottie-web light | 1152 | 1134 | 1044 | 1318 | 14 | 70 | 1 |

"Paint" is the largest contentful paint. Layout shift is 0 except for 0.002 with lottie-web. In the first table the
picture itself is the largest paint, which is why it is so early.

Where it does not help:

- A picture makes the animation move 55 to 195 ms later than without one: it is on the page first, and with images in it
  the image travels twice. What it gives is something to see at the first paint.
- `priority` is for hosts that send what is urgent first. On the others it makes both numbers worse.

The player used to wait for the page to be idle when there was a picture. Since it asks for its files last anyway, that
gained 40 ms of paint and cost 320 ms of motion and one request, so it is gone.

## The first picture

An `<img>` in the element, and not inline `<svg>`: `object-fit` and `object-position` are exactly the player's `fit` and
`align`, it is one node, its ids cannot clash, and it counts for the largest paint, which a canvas does not.

- **264 of 352** website files can have one; the median is 1.0 KB gzip, p75 4.7, p90 15.0. The others have images above
  30,000 bytes (74), images elsewhere (8), an effect SVG lacks (5) or text in a font (1). Two are above 40,000 bytes,
  which is the limit. Up to 4,096 bytes it is part of the HTML, above that a file.
- **It matches**: at 500 px the mean difference to the engine is 0.18 of 255 at the median and 0.74 at p95. That is
  antialiasing.
- **The swap** is in `packages/core/src/element.ts` (0.6 KB on top of the player's own element) and only uses what the player offers everybody. The canvas
  lies over the picture. The player goes to the same frame and plays at a hundredth of its speed; the first `frame` event says
  that it has drawn, two animation frames later the picture is hidden, and then the speed is what it should be. Until that moment the canvas has opacity 0. Otherwise a shadow
  would be visible twice, on a busy page for as long as it is busy. The canvas still gets its frames. In 364 recordings of the screen, there is always exactly one of the two, never
  neither or both, in Chromium, Firefox and WebKit on Linux, on free and on busy pages.
  If the animation did not stand still, it would jump by 50 ms, and by 270 ms on a busy page.

- **Less motion.** Who asks for that sees the picture and nothing else is downloaded: no engine, no worker, no file, also
  not with `priority`. The first script that uses the player starts it, and so does turning the setting off. An element
  without a picture loads as before.

## CSS

`blood/sheets` compares the display lists of all frames, two for each. It finds the parts whose look never changes, apart from their position, rotation, scale and opacity. Each
such part is a `<div>` with a still `<svg>` in it, moved by `translate`, `rotate`, `scale` and `opacity`
with as few keyframes and curves as stay within a quarter pixel at 1000. How the file makes things move does not
matter, so parents, nested compositions and expressions are covered. Movement behind a clip, a mask or a matte that is a
rectangle or an ellipse, with round corners or turned, still or moving, is in a box with `overflow: hidden` and
`border-radius`. Blend modes are `mix-blend-mode`.

**Which files.** 90 of 352 website files can be CSS, and 73 are by default. The others: a shape changes (67), a
line is drawn or changes (59), effects (35), movement behind a shape that no box has (25), color (16), masks that change
their shape (15), grow from almost nothing (9) or come and go (17), missing images (9), too many elements (8), other (2).
Of 4,255 website files on 2026-12-26 it is 1,124 by default: see [0003](0003-flat-files.md#what-websites-get-by-default).
The 17 that could be and are not are beyond a limit:

| Limit | Why |
|---|---|
| 10 KB gzip for one, 30 KB for a page | It is in the HTML, so everything else on the page waits for it. Nothing waits for the 80 KB of the engine |
| 25 elements | Up to 22 elements CSS took less CPU than the engine in all 6 files measured, from 23 on in some (Chromium, no GPU) |
| 8 times the area of the picture | Each element is a layer in memory; a canvas is one |

The median of the 73 adds 1.4 KB to the page and has 5 elements; p90 is 6.7 KB and 15.

**Match.** All 90 compared with the engine at 150 and 700 px in Chromium, Firefox and WebKit: none is visibly off. Small
ones are a bit softer. For every `fit` and `align` it is within half a pixel of the player, and in grids, flex rows and boxes
of any size it takes the same room.

**What runs where.** Recorded from the screen while the main thread was blocked for 2 s:

| goes on while blocked | `<div>` around `<svg>` | `<svg>` itself | `<g>` in one `<svg>` |
|---|---|---|---|
| Chromium: `translate`, `rotate`, `scale` | yes | **no** | **no** |
| Chromium: `transform`, `opacity` | yes | yes | yes |
| Firefox: all of them | yes | yes | yes |

That is why everything is a `<div>`. WebKit on Linux stops everything, also a plain `<div>`, so it says nothing about Safari:
`packages/vite/example/safari.html` is one file to open there. On an iPhone (iOS version not noted) all of it went on while
blocked, and later the round boxes and blend modes as well, which also looked right. Not tried: Safari on a Mac.

The same for things that move behind something:

| goes on while blocked | Chromium | Firefox |
|---|---|---|
| in `overflow: hidden` with `border-radius`, still, moving or turned | yes | yes |
| `mix-blend-mode`, also in groups | yes | yes |
| behind `mask-image`, or `clip-path` of any kind | yes | **no**, only `opacity` does |

So there are no masks: with them 100 files could be CSS instead of 90. Five of the new ones took 36 to 92% of the
engine's CPU in Chromium and 21 to 39% in Firefox. On Linux, WebKit without a GPU needs a whole core for any CSS animation, so its
numbers say nothing.

**Playing.** `loop`, counted loops, `speed`, `direction`, `bounce`, a `segment` in frames, `fit`, `align` and what a
`.lottie` file says about itself are the same as in the player. Who wants less motion sees the frame that the player would
show. The rest takes the engine, and the plugin says so: starting without `autoplay`, scripts that reach for the element,
`on...` attributes, themes, slots, `fit="fill"`, a segment by the name of a marker, and a frame rate of its own.

**Out of sight.**

- Chrome 115 and Safari 26 pause it where it is, with a view timeline. Under a parent with `overflow: hidden` or in a
  sideways scroller that timeline does not run, and the next line applies.
- Elsewhere, Firefox included, nothing is drawn but the time goes on. So an animation that plays only once would be over before anybody scrolls to it. It stays with the engine,
  unless `priority` says that it is visible at once.
- In a hidden tab the time goes on as well.
- Scripts from other hosts, and those that find the element by anything but its name, id or class, go unnoticed.

If a page has CSS animations and others that need the engine, `<bloddie-player>` is defined for all of them. The element of a CSS animation then gets no shadow root. In Chromium, a
shadow root alone starts all animations in the element again, no matter how soon a slot follows.

Three surprises worth keeping: WebKit takes percentages in `translate` from a box rounded to whole pixels, so moves are
in `cqw`; Firefox wants a space before a minus sign in `viewBox`; and a `<div>` with `contain-intrinsic-size` cannot get
narrower than that in a grid, where a canvas can, so an empty `<svg>` gives the size.

## Dropped

### A format of our own

A compiled file, `.blo`, that the same engine drew with a small reader in place of the parser. It worked, and is under
the tag **`experiment/binary-format`** with its code, tests and measurements: pixels equal to live in all 2,939 corpus files
that compiled, and 339,065 damaged files without a trap. It is not here because the gain on a typical page does
not pay for a second core, a reader, a writer and a version to keep:

| 352 website files, KB | p25 | p50 | p75 | p90 |
|---|---|---|---|---|
| Lottie, gzip | 2.6 | 22.7 | 112.1 | 436.1 |
| Compiled | 1.5 | 12.1 | 66.9 | 303.4 |
| Whole page live, gzip | 90.4 | 125.3 | 222.0 | 538.2 |
| Whole page compiled | 79.4 | 108.6 | 171.6 | 413.2 |

| First frame at 4x CPU, 1.6 Mbps, 150 ms | live | compiled |
|---|---|---|
| p25 file | 639 ms | 598 |
| p50 | 808 | 777 |
| p75 | 1013 | 872 |
| p90 | 1507 | 1018 |

Half the pages shrank by 9% or less, main-thread time did not change, and files with images gained nothing against
brotli. It cost the live player 0.5 KB in the core and 0.3 KB in the worker. Large files without images are where it
was good, so those are what to look at if it ever comes back.

### Others

| Idea | Why not |
|---|---|
| Minifying the JSON | Whitespace is gone already in the median file. Dropping names and defaults saves 6% of gzip there, 0.4 KB, and expressions and scripts can ask for names |
| An engine tree-shaken for each animation | Measured before this started: not worth it |
| Expressions turned into keyframes at build time | Only made sense with a format of our own |
| A player built once more for pages with pictures | The public API of the usual one is enough |
| Something against `worker.js` being downloaded twice with `priority` in WebKit | Seen in Playwright's sessions without a disk cache; with a normal profile it is downloaded once. It is 6 KB. A cure needs a change of the player |
| `<link rel="preload" as="fetch">` for `priority` | Safari does not give those to `fetch()` and downloads the files again |
