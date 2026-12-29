# 0003: Draw lists instead of animations, played by the rasterizer alone

Decided 2026-12-25. `blood/flat` turns a Lottie file into drawings with keyframed numbers when a page is built. What
plays them knows no layers, shapes or modifiers.

## Decision

- **Both ways to draw ship.** Our rasterizer (`blood/tiny`) is the default, for every file that passes the check of the build. The 2D
  canvas (`packages/tiny/src/draw.ts`) is an option for small animations where every kilobyte counts.
- **The order is CSS, compiled, engine**, for each page: where one file or script needs the engine, all that is not CSS goes there. Never
  two players on a page.
- **What it gains is loading**, not playing.
- **The page cannot tell the players apart.** They run the live player's own element, `Player`, worker loop, pacing and clock, bundled with
  other files in place of `engine.ts`. This costs more than the small, separate players that we had before: 34 instead of 23 KB for the smallest rasterizer, 19 instead of 5 for
  the canvas. In return, the behavior is the same because the code is the same: a test compares what scripts see in all three.

## How it works

- The evaluator runs with `dlist.PLAIN` and gives lists with paths as they are in the file, transforms next to them,
  lines instead of outlines. `flat` samples them at least 60 times a second and puts keyframes back in, those of the file where they fit.
- `blood/tween` finds the keyframes, for `sheets` as well. Something that stands still must also stand still in the file. If a value keeps changing by an amount that nobody can
  see, the player draws its area again for every frame, up to three times as much as the live engine.
- **The check** (`precompile/check.blood`) draws the engine's lists and the written file with the same rasterizer, compares
  them as `pnpm visual` does at 100 moments, and samples again where they differ, up to four times. Each round looks at other
  moments. What still differs is refused, with the reason.
- **It all runs in `precompile.wasm`**, which grows from 692 to 1,120 KB; browsers never load it. Data that several moments have in common is in memory only once: 228 MB of wasm
  memory for the worst file, where the prototype took 2.7 GB. A file whose samples need more
  than 400 MB is refused.
- **The file is a tape of numbers** (`flat/write.blood` describes it) that the player walks along for every frame, without trees
  or types of its own. Whatever bytes are damaged, it draws something: 12,780 damaged files gave no trap.
- **The rasterizer comes in six builds**, without the parts that a page's files do not need. `packages/tiny/parts.ts` has the list and
  picks one. With its small build each file gets the same pixels as with the full one. The live engine pays nothing for this.

- **The canvas has a guard** (`canvasProblem` in `packages/core/src/compiled.ts`), by what is in a file: blurs, shadows, blend modes, shapes cut
  out of others, more than 60 clips, 12 layers or 1,500 drawings, or five canvases of paint in a frame. 75 of 321 files have one of these and get
  the rasterizer.
- **No file holds up a build.** Files are compiled in up to four threads (`packages/core/src/apart.ts`) that are ended after ten minutes, with at most 2 GB of memory
  each. Before that, the compiler gives up by itself. Its limit is a number of points and keys, not a time, so a file has the same result on every machine. It first looks at a few
  moments, to see if all of them would be far too much: a score of 13,000 frames is refused in a second. What fails goes to the engine, and that is
  cached, too. After 10 seconds the build says which file it is working on (`packages/core/src/busy.ts`).
- **Compiled files are cached** in Vite's or Astro's `cacheDir`, or `node_modules/.cache/bloddie` for the others, by their content, that of their images, and the compiler.

## Measurements

352 website files, as of the decision; the holdout was only counted. Sizes in KB gzip. For all kinds of files see [below](#the-whole-corpus).

| | |
|---|---|
| Fit | 321 of 352, holdout 110 of 119 |
| Refused | 14 look different, 6 lack an image, 11 have what the format leaves out: effects on colors, layer styles, mattes by brightness, text in a font, a shadow with a blend mode |
| Verdicts, rasterizer | the same as the engine in Chromium, Firefox and WebKit |
| Verdicts, 2D canvas with its guard | worse for 1 file in Chromium and Firefox and 3 in WebKit, by antialiasing alone; 2 or 3 better |
| Not judged | two files of honeycomb.io, which take 17 s to compile, more than `pnpm visual` waits |
| Build time per file | p50 0.5 s, p90 2 s, slowest 17 s, with 10 at a time |

| | page.js | worker | wasm |
|---|---|---|---|
| Rasterizer | 4.3 | 6.1 | one of the builds below |
| 2D canvas | 4.3 | 9.1 | 5.9, the clock |

| Build | Shapes in solid colors | Shapes, images | Shapes, lines | Shapes, lines, gradients, layers | Those, images | Everything, with effects |
|---|---|---|---|---|---|---|
| KB | 24.6 | 29.1 | 30.8 | 37.8 | 42.0 | 55.6 |
| Files | 25 | 28 | 63 | 92 | 63 | 50 |

The last three keep what stands still as a finished picture, as the engine does. That costs 1 KB. It is worth it for 20 of their 200 files, but only for 1 in 110 of the others. A
page with several files needs the build that has the parts of all.

| Player and file | p25 | p50 | p75 | p90 |
|---|---|---|---|---|
| 2D canvas | 19.6 | 26.3 | 79.2 | 297.3 |
| Rasterizer | 45.3 | 55.6 | 115.8 | 342.3 |
| Live, core only | 74.4 | 92.2 | 175.8 | 463.8 |

CPU of the whole browser and GPU, ms per frame, geometric mean of 10 files, each player with its own clock:

| | CPU 400 px | GPU 400 px | CPU 1000 px | GPU 1000 px |
|---|---|---|---|---|
| Live engine | 0.74 | 0.76 | 1.14 | 1.42 |
| Rasterizer | 0.70 | 0.86 | 1.11 | 1.44 |
| 2D canvas | 1.38 | 2.16 | 1.40 | 3.88 |
| lottie-web svg | 1.12 | 1.04 | 1.42 | 1.69 |
| 2D canvas, the 8 files that its guard lets through | 1.07 | 1.69 | 1.16 | 2.92 |
| Rasterizer, the same 8 | 0.71 | 0.83 | 1.08 | 1.38 |

The live engine and the rasterizer are within what two runs differ by.

From a cold cache, on a slow connection and device, as the plugin builds the pages (`packages/vite/test/page-cost.ts`), median of 5. In ms until it plays;
in brackets KB for the whole page. The second half has a stylesheet, a script and a photo of its own, 172 KB, over HTTP/2.

| | telesign, 2.7 KB | quore, 36 KB | orbit, 0.7 KB | telesign, with a photo | quore, with a photo | orbit, with a photo |
|---|---|---|---|---|---|---|
| Live player | 917 (88) | 1144 (122) | 929 (86) | 1674 | 1875 | 1668 |
| Live, `priority` | 825 (90) | 1059 (126) | 807 (87) | 1428 | 1634 | 1420 |
| `raster` | 793 (43) | 833 (56) | 795 (50) | 1493 | 1561 | 1517 |
| `raster`, `priority` | 607 | 683 | 651 | 1177 | 1242 | 1214 |
| `canvas` | 710 (22) | 743 (27) | 689 (21) | 1389 | 1416 | 1367 |
| `canvas`, `priority` | 550 | 594 | 545 | 1057 | 1117 | 1062 |
| CSS | cannot be | 384 (7) | 347 (3) | cannot be | 503 | 479 |
| lottie-web light | 729 (49) | 914 (83) | 720 (47) | 1293 | 1519 | 1286 |

Without `priority`, lottie-web light starts sooner than the rasterizer for the two small files, because it is one script and we load page, worker and
wasm one after the other. No variant of ours blocked the page or moved its layout.

### Large canvases

The live player and the rasterizer may draw 8.3 megapixels since 2026-12-26, and draw fewer where a device is too slow. The browser's canvas keeps its 2,073,600: the worker is done
in a moment, and then the browser draws the paths in another process. No script can find out how long that takes. 12 website files, 8 of them with much
to paint and 4 light ones, as large as they fit on the screen, Chromium 149, 5 seconds each, means of all 12:

| | Limit of 2: frames per second | Steps unlike the one before | Memory of page and GPU processes | Limit of 8.3 | Steps | Memory |
|---|---|---|---|---|---|---|
| GPU, 3840x2160 | 56.1 | 11% | 1.0 GB | 50.2 | 25% | 2.1 GB |
| GPU, 1728x1117 at 2x | 57.7 | 6% | 0.8 GB | 51.7 | 22% | 1.7 GB |
| GPU, 3840x2160, processor 5 times slower | 27.0 | 75% | 1.1 GB | 24.8 | 82% | 2.4 GB |
| GPU, 1728x1117 at 2x, 5 times slower | 39.0 | 41% | 0.9 GB | 36.6 | 49% | 2.0 GB |
| No GPU, 3840x2160 | 34.4 | 41% | 0.3 GB | 27.8 | 42% | 0.3 GB |
| No GPU, 1728x1117 at 2x, 5 times slower | 13.9 | 70% | 0.3 GB | 7.2 | 71% | 0.3 GB |

At normal speed 7 of the 12 lose nothing at 3840x2160 with a GPU, but `sprig` gets 24 instead of 47, and so does everything else on its page, and `saic` and `elementor` take over 4 GB
with the slower processor. For a limit that depends on the device, the browser would have to say how long painting takes, and it doesn't. To find out by trying, we would already need the memory.

## The whole corpus

All 3,677 files, with the compiler of 2026-12-25; holdout files were only counted. 3,359 fit (91 %), of the holdout 636 of 678 (94 %).
None traps, hangs, or takes more than 20 s with 10 at a time: p50 0.4 s, p90 0.9 s, p99 4.9 s, slowest 19 s. The most memory is 1.2 GB, for CSS.

| Files | Fit | | Files | Fit | | Files | Fit |
|---|---|---|---|---|---|---|---|
| android | 402 of 437 | | loader | 144 of 150 | | dataviz | 83 of 90 |
| website | 329 of 352 | | status | 132 of 135 | | lottiefiles | 80 of 80 |
| suites | 213 of 251 | | exporters | 114 of 128 | | logo | 73 of 75 |
| illustration-app | 182 of 188 | | game | 114 of 120 | | text | 34 of 45 |
| illustration-web | 180 of 188 | | marketing | 111 of 120 | | images | 29 of 38 |
| skottie | 121 of 187 | | onboarding | 95 of 105 | | dotlottie | 23 of 35 |
| icon | 158 of 165 | | sticker | 102 of 105 | | web | 4 of 5 |

| Why not | Files |
|---|---|
| Text in a font, without its letters as paths | 83 |
| It looks different | 69 |
| Slots | 44 |
| An image that is not there | 43 |
| Effects on colors | 31 |
| Layer styles | 17 |
| Mattes by brightness | 12 |
| Effects that move pixels, blend modes, too many parts, an SVG as an image | 19 |

The player for a single file, page, worker and wasm together, and how many files take it: shapes 36.8 KB (793), shapes and images 41.4 (115), lines 43.2 (1,112), gradients
and layers 50.3 (973), those with images 54.6 (144), everything 68.6 (222). With the file, p50 is 46.3 KB and p90 74.5. The canvas is for 3,008 of them, with p50 21.9 KB.

**The check holds outside of websites.** For 201 files from all other categories, spread by chance, `pnpm visual` in Chromium gives the rasterizer the verdict of the engine every
time, and no score is further off than 0.5. The canvas has no worse verdict either, and one better; 19 of the 201 get the rasterizer instead.

## What fits since then

| After | Website files | Others | Holdout | All |
|---|---|---|---|---|
| All above | 329 of 352 | 2,394 of 2,647 | 636 of 678 | 3,359 of 3,677 |
| Text in fonts, slots with their values | 328 | 2,434 | 640 | 3,402 |
| The same with the free fonts that files ask for | 329 | 2,455 | 641 | 3,425 |
| Slots and themes that change colors, without those fonts | 328 | 2,434 | 640 | 3,402 |
| Effects on colors, without those fonts | 331 | 2,445 | 643 | 3,419 |
| The same with them | 332 | 2,466 | 644 | 3,442 |
| Mattes by brightness, without those fonts | 332 | 2,451 | 647 | 3,430 |
| The same with them | 333 | 2,472 | 648 | 3,453 |
| Layer styles, without those fonts | 336 | 2,460 | 649 | 3,445 |
| The same with them | 337 | 2,481 | 650 | 3,468 |
| What looked different, without those fonts | 342 | 2,491 | 663 | 3,496 |
| The same with them | 343 | 2,513 | 664 | 3,520 |
| The engine draws rare effects, without those fonts | 341 | 2,464 | 660 | 3,465 |
| The same with them | 343 | 2,486 | 661 | 3,490 |
| Images fetched for 11 more files, without those fonts | 342 | 2,471 | 663 | 3,476 |
| The same with them | 344 | 2,493 | 664 | 3,501 |

The lines about rare effects are lower because files with puppet pins, noise, glows or spheres only fitted as long as the engine left those effects out as well. Now it draws them,
and what they do to pixels
no small player knows. Echoes, Fast Blur and Box Blur are copies and blurs, so files with those still fit. The compiler leaves the others out, and the comparison finds out whether anybody
could see that: sharpening one color does nothing.

Five files of the first line had fitted by mistake: they have only some of their letters, and the others were left out without a word.

**Text in fonts.** The build reads the font (`blood/font`) and puts the outline of each word into the animation before anything else looks at it, so what comes after, the players included, knows
nothing of fonts. What counts is what browsers draw: kerning, ligatures and contextual forms are done, and what takes more (letters that join, stack or go to the left, marks, emoji) is refused.
Compared with HarfBuzz, 440 of 447 fonts of a Linux system give the same text; the rest are rare forms. Compared with the engine in Chromium with the same font, only the edges
of letters differ, less than between Chromium with and without hinting. 390,000 damaged fonts made nothing trap.

A font has to have the right name, or family, weight and slant. What stands in for a missing one in a browser is not the author's choice either, but it is the reader's own font, and a
build has no reader. So nothing stands in, and the engine plays the file. System fonts are only used if the option says so: a build must not depend on the machine without a word.

**Images.** A build puts images into the file that lie where the animation says, next to it. It downloads none: the report names the address, and that the image would be part of the file if it
were saved next to the animation. 41 files of the corpus lack images that are gone, or that only the scripts of a page or an app put there.

**Imports.** If a script imports animations, nobody knows which of them it changes. So the code of the whole app counts. If it mentions `setSlot` or theme anywhere, the shared
player can change colors. At worst, this is 0.5 KB too much. The build only knows this when it knows all modules, and a separate build for the server never knows it. But both
builds must use the same name for the file. So the file of an import always has the places of its colors, about 0.1 KB for the few files with slots. Only the player is chosen late.

**Letters in the file.** Instead of copying a font into a project, which many licenses forbid, a build offers to write the outlines of the letters that an animation shows into its `chars`
(`blood/precompile/letters.blood`). Other players know that list from After Effects. It has one width for each letter and no place for pairs, and 13 of 23 files with text in free fonts have
words with kerning, up to 6% of the size. So a letter can have a key of our own, `"bloddie:kern": [86, -7.4]`: the character that comes next, and how much further away it is, in
hundredths of the size. The compiler and the engine use it where they would have a word in one piece, so it looks as with the font. The specification of Lottie allows other data in
all objects, none of its schemas forbids it, and lottie-web, dotlottie-web and Skottie draw the same pixels with and without it. The engine has 0.2 KB more for it. A build only
offers it if the file it would write, compiled without any font, looks like the one with the font: 21 of the 23 do. One measures its own text with scripts, the other has two fonts of
one name. lottie-web draws nothing for a letter that is missing, so it is always all fonts of a file.

**Slots and themes.** A color that never changes is three numbers in a compiled file. For pages with `setSlot()` or themes the build compiles everything a second time, with other colors in
the slots: the two files may only differ in such numbers, and the second one has to look like the engine as well. So nothing has to know which steps of the compiler keep a color as it is; if one
does not, the file goes to the engine. The file then says where the colors of each slot are, and what every theme has for them. `raster-slots.js` or `canvas-slots.js` write them over
and read the file again. These workers have 0.4 KB more, the two rasterizers with `SLOTS` less than 0.1, and all other players are the same byte for byte. Of the 42 files with slots that fit, 40
have some for colors, and all of these can change, as can their themes but for those of one file: one of them moves a color, and that takes the engine. Everything but colors keeps its value.

**Text** with its letters in the file becomes paths: 239 of 267 such files fit, and what stops the others has nothing to do with text. 16 more have a font linked or inside.

**What looked different.** Most of it had few causes, and only trimmed lines needed the players to know more, for up to 21 bytes:

- Things that are there for less than a frame, or change twice within 1/100 of one. The compiler finds when exactly and takes the later of two keys that are as good as one. What
  changes in the last 1/64 of a frame changes a little earlier, as that is the picture that stays.
- Trimmed lines with very little at an end. Players drop up to an eighth of the width there, since numbers are rounded and a round end makes a dot of nothing. Where there really is
  so little, the file has a third number in the trim's `all`: how little may be dropped. It depends on how fast the line moves, because times are rounded as well. No other file changes.
- Small things that are shown large. Their position is now stored as exactly as that of something that moves, not in 16ths.
- A matte that has faded out left what it hides visible, and content outside of its composition came back when that was blurred.
- Edges that are cut twice, by a composition's frame or a mask and by the shape itself. The engine softens them twice. The compiler does it once, which looks better, and does
  as the engine only where a file is off nearly always because of it, or where nothing else has helped.

How often the engine's softer edges show was measured on the 352 website files, each compiled both ways and drawn 400 pixels large: 191 are the same file, 101 more look the same to within 16 of 255,
and in 29 some pixel is off by more than 48. At real size that is a paler hairline or edge. Two stand out: light seams between stacked images (sprig.com) and outlines around letters that
cover others of another color (saic.edu). So the engine stays as it is.

Each round of the comparison is more exact than the last where that helps, and it stops when four of them have made nothing better.

28 open website files still looked different when all 4,255 were counted. 22 of them fit now, and each cause was looked for in the smallest file that has it:

- **Stroke effects that reveal** were kept as the outline of the brush at every moment. Now they are a line with a trim, which cuts the layer. Of 25 open files with the effect 17
  got smaller, by up to 700 times:
  2,413 KB became 3.5, 1,822 became 3.0, and 956 became 129. The same players draw them: only one of them had to learn that a brush that has not begun hides everything.
- **Mattes** can play the same composition as the layer that they cut, but at another time. They were drawn at the time of that layer.
- **Blurs** that repeat the edge, or go one way, were blurs like all others. A layer is no larger than its mattes leave of it, as that is the edge which is repeated.
- **Trims**: one around another that leaves everything, one on a path that is flat, a closed path that is whole and has no ends, and a dot at the very end, which came at the start instead.
- **Paths** that swing back before they move, and corners so close to each other that they were one. For those the last rounds are 16 times as exact.
- **The first frame** showed what begins in its first 1/128.
- **Hairlines** thinner than a float can tell were wrong in the engine, not in the file: a curve was cut off by a straight line.

These six stay with the engine:

| File | Why | Seen? | What it would take |
|---|---|---|---|
| wardandgray.com, logo | Its colors change after a brush has revealed it, and here before | Barely, at the edges | An effect on colors in the player |
| quantinuum.com, animation 3 | A turned image is blurred and repeats its edge, for which the engine divides by a second blur | Soft edges, if the image has any | The same in the player |
| balanzaselectronicasprecisur.com | Images of 4 rows for a place of 3, and what stands in for images in the comparison has 12 | No | Nothing: images are not known here |
| rifflecm.com, background lines | 57 trimmed lines are one stroke there, and here one each: where they meet, edges are drawn twice | No | A trim for each contour of a path |
| globesecret.com, pictogram | The same, for lines that are 2 pixels long just then | No | The same |
| virgio.com, confetti 3 | Pieces of 1 or 2 pixels are off by a part of one for 0.1 s | No | Nothing that is worth it |

### Blend modes in a layer

Does a fill or a group with a blend mode reach what is below its layer? The engine lets it, as lottie-web and Skottie do, unless the layer is translucent. The compiler first mixes
it only with the rest of the layer. If that looks different, it does the same as the engine. This also works for a layer that fades in: while it is translucent, it is mixed as a
picture of its own, and afterwards it is not. The players needed no change for this.

After Effects wins over other players, but what it does there is not proven, so the engine stays as it is (2026-12-26):

- `corpus/lottiefiles/shape-style/fill-blend-darken` comes with a picture from After Effects. A fill that darkens reaches the fill of another group in the same layer: a blend mode does
  leave its group. There is only one layer, so the picture says nothing about what is below that.
- Adobe's help says that the mode of a fill or stroke "determines how it interacts with other paint operations in the same group". The picture shows that this is not to be taken literally,
  so it cannot settle the question for layers either.
- 45 files of the corpus have such a blend mode, but only the four where the two ways differ could tell, and none of those has a picture or a project of After Effects in its repository. Nor
  have the bug reports about blend modes of lottie-web and lottie-android. 256 animated Noto emoji, of which there are other renderings, have no such mode.

That After Effects finishes each layer before it mixes it with those below makes it likely that the compiler is right. To be sure takes one picture: a yellow ellipse in one shape layer, and
above it a second shape layer, blue, whose fill is set to Darken while the layer stays Normal. If the overlap is blue, blend modes stay in their layer. In the engine it is the last condition of
`layer` in `blood/eval/layer.blood`, plus a way to tell whether something in the layer blends, since a layer of its own for every shape layer would cost too much. The core has 11 bytes left.

## What websites get by default

Counted on 2026-12-26 with all 4,255 website files of the corpus, from 2,355 sites: `vite build` for a page with nothing but `<bloddie-player src="..." autoplay loop>`, and what was
in its output. The tables above say which files *can* be compiled. This one says what a build makes of them, CSS first. Holdout files were only counted.
The product page quotes a [newer count of the whole corpus](../corpus.md#what-a-build-makes-of-it).

| Files | All | CSS | Compiled | Engine | Without the engine |
|---|---|---|---|---|---|
| Website | 4,255 | 1,124 | 3,028 | 103 | 4,152 (97.6%) |
| Of these, open | 3,191 | 840 | 2,280 | 71 | 3,120 (97.8%) |
| Of these, holdout | 1,064 | 284 | 748 | 32 | 1,032 (97.0%) |
| The 352 of the tables above | 352 | 73 | 268 | 11 | 341 (96.9%) |

A build gave up on a file after 60 s then (now ten minutes), so on a busy machine a few more need the engine: one holdout file here, with the compiler of before as well. The 352 have the same 73 and 341
that the page quoted before. Of the files that came later more are CSS, 27% instead of 21%: most are from small sites, and simpler. All files can be read and show something, so
none is left out.
None came near the limits of a build either: with 12 builds at a time p50 is 0.5 s, p90 2.2 s and the slowest 45 s, and the most memory for a whole process 2.3 GB.

| Why the open ones need the engine | Files |
|---|---|
| It looks different | 6 |
| An image that is not there | 19 |
| Text in a font that the build does not have | 19 |
| An image on another server, which builds do not download | 9 |
| A rare effect | 6 |
| Too large to compare all frames | 3 |
| Too many parts | 2 |
| One each: a layer style, an effect that moves pixels, one that turns colors into transparency, one that keeps changing the colors of an image, a large image in several colors, an SVG as an image, an image that cannot be read | 7 |

What looks different is [listed above](#what-fits-since-then).

## What it cannot do

Changes to slots that are not for colors, another `src` set by a script, `info.warnings`, and players that scripts make themselves. The build finds these in the scripts of the page
and takes the engine. It looks at each module by itself: at those that mention the animation, and at what of the project they import or are imported by, since elements get handed on.
Before, all code of a page counted as soon as anything mentioned a player. On our own page, lottie-web is loaded on demand for a comparison. The build saw the `.src =` of its
images, and took the engine. So packages now only count if they look for the animation by a selector, because lottie-web says `'type'`, which was a class on our page. A `src` that
clearly belongs to an image doesn't count at all. A
module that gets an element some other way, such as through a store, is missed.
What it cannot see gives an error once, with what to write instead. The worker says it, so the page's script is no larger for it.

## Imports

`?bloddie&render=raster` (or `canvas`) loads the player too. With `?bloddie` alone, the build compiles the file if nothing in the app needs the engine (`packages/core/src/auto.ts`).

- **One player for all chunks.** The build knows all imports before it names its files, and takes the smallest rasterizer that has the parts of all, tags on the same pages included. Vite gets
  the names in `renderChunk`, before it hashes the chunks; Rspack and webpack build the module that starts the player once more in `finishMake`. Astro's finished
  pages come after its scripts, so all imports of its pages count.
- **One script for tags and imports.** Vite and Astro make a chunk of what starts the player, and tags use that. Rspack and webpack cannot add a chunk that entries share
  once their modules are known, so there it is loaded twice, 4.5 KB.
- **Two players stop the build**: each entry and page is followed through all its imports, also those that load later, for the engine and for compiled files.
- **`?bloddie` alone** used the engine at first, because nobody can know what scripts do with an import. But both players can do almost everything, and the code shows the rest: an import of
  the player, a tag that a script creates, a state machine, a new `src`, a slot or theme that changes more than colors, and the URL of another `.json` or `.lottie` file. If one of these is
  anywhere in the app, all such imports use the engine. The same happens if a file can't be compiled, or if a tag on the same page needs the engine. The report gives the reason. A wrong
  guess only costs bytes: the URL may be for something else.
- **`src` is always the original file.** The build of a server can't know what the build for browsers decides. This way both write the same HTML, and lottie-web or `fetch()` get the file they
  expect. The player for compiled files gets a table from original to compiled files (`packages/tiny/src/known.ts`). It costs 0.15 KB, only in such apps. Both files are in the output, and
  browsers load one of them.
- **When the build decides.** In Vite, the module that starts the player waits until all other modules are read. So no other module may wait for this one. Rspack and webpack build it a second
  time. Astro makes its pages last, so there the scripts bring no player, and each finished page gets the one it needs. With an adapter, some pages are unknown, so islands use the engine.
  Development also uses the engine, because it doesn't wait for the compiler. If one import asks for a compiled file, development compiles the others too.
- **esbuild and Bun** tell a plugin nothing about the modules of an app before they load them. So the plugin reads the app once by itself first, and decides then. The server of Bun
  never knows the whole app. It uses the engine for all imports. esbuild has no development mode, so there every build decides, and the console names a URL that the player doesn't know.
- **`bloddie/optimized`** plays everything that `optimize()` gives, so the app has the engine at hand. The build still compiles imports then, and this player looks them up in the same table. The engine
  only loads if an animation needs it.
- **What a compiled file can't do says so.** `stateMachineSetInput()` and `stateMachineFireEvent()` tell the console once that this player has no state machines. `set({ sound: true })` says nothing,
  because the file no longer knows if it had sounds. The report of the build does.
- **What the build can't see** is a URL that only exists at run time, for example from a CMS. For that, the app needs `import 'bloddie/element'`. Without it, the animation doesn't play in a
  build. Development uses the engine, which plays any URL, so there the console says what to add (`packages/core/src/strays.ts`). In Vite, it also says so for a URL that the build would find in
  the code.
- **Development compares pages, not modules.** Pages share modules, and one page can bring the engine while another one asks for compiled files. So the HTML of a page says if it has the engine, and
  the imports follow that.
- **`.riv` files are not part of this choice.** They are always compiled, for a player of their own that works next to both others. A `.riv` file without a state machine could also play as a compiled
  Lottie file, and save that player. Tags do this, imports don't: the player would have to be chosen for all imports at once, for a case that is rare.
- **CSS for imports always comes with a control** (`packages/tiny/src/sheet.ts`, next section). At first the build never chose CSS for an import, because it can't know whether a component gets a
  handler, a ref or another speed later. Now all of these work, so the build doesn't have to know. It chooses CSS if CSS can show all imports of the app, and nothing else in it needs a player. The
  build of a server writes the same as for the other players. If an import asks for CSS with `render=css`, it gets CSS without the control. If CSS can't play that file, the build stops.
- **Pages that a server puts together** can only be checked in the browser. If such a page has two players, the animations of the second one show an error in the console and stay a
  picture. This check doesn't find `new Player()` from `bloddie`, because that player knows nothing about compiled files.

## Controlled CSS

`sheet.ts` is one more `Player`, with the same methods and events, for an animation that CSS moves. The element is the one of the player package. The file `css.js` has 4.3 KB zipped, with all of
that in it. The page needs no worker and no wasm. An app with one simple import loads 7.9 KB instead of 55.0, and a tag that plays once 6.7 KB instead of 53.6.

- **Everything that moves takes its timing from one element**, the stage: duration, count, direction, delay and state are inherited. So a command writes a few properties in one place, not
  `play()` on each animation. After every change of place, all parts start over together with a negative delay. This keeps them in step. A change of the duration alone would move them.
- **Imports bring their elements in a table**, as text in the script, from the URL of the original file. They go into the shadow root of the element. Tags have theirs in the page already, with the
  numbers that the control needs in `data-css`. An empty `data-css` means that nothing controls it.
- **What plays once waits until somebody sees it.** The build writes such a tag paused, and the control starts it. Without the script, visitors see the first frame, as with the other players.
  Before, such tags were compiled.
- **It's CSS for all or for none.** If one animation of a page needs a player, that player plays all that CSS can't play without a control. A page never loads both scripts.
- **`frame` events** only cost something while somebody listens. Then the control asks the browser for the time in each frame.
- **What CSS can't do** is a segment, a frame rate, `fit=fill`, markers, a theme set by a script, and state machines. If a script mentions one of these, the build doesn't choose CSS. If it happens
  anyway, the console says so.
- **Slots that are plain colors are variables**, `--bloddie-` and their name. The build writes them for every file with such slots, because it can't see all stylesheets.
- **Nothing depends on names that the page could set.** The stage has its own value for each variable that is read there. A test sets all of them on `:root` and on `*`.
- **Files with an inverted mask are not CSS.** The mask has a filter in it, and WebKit doesn't draw what is behind some of them. This was one file of 840.
- **The pictures are the same as without the control.** We compared 210 frames of 30 files in three browsers with CSS as it was before, and both with the player. Both have the same distance to the player,
  0.6% of the pixels at the median. That is how browsers soften edges. Where the old and the new CSS differ at all, it is in at most 0.04% of the pixels. The old one differs from itself in the
  same way, depending on how one stops it.

In the browser's canvas, every drawing inside a clip softens the edge of the clip once more, and one can see that. Drawing such clips on a separate layer repairs it.
But then `sutd` costs 16.5 ms GPU at 1000 px, and the rasterizer needs 1.6. So the guard keeps this file away from the canvas.

**Effects on colors.** Tints, fills, levels, hue and the like (`blood/precompile/colors.blood`) become the colors that they make: each fill, each stop of a gradient and each shadow before
the effect gets its new color at every moment, before anything else looks at them. A gradient gets five more stops where the effect bends it, at the places that matter if it has an edge.
Where translucent shapes of one layer overlap, the engine changes the mixed color and a player mixes changed ones: that is only the same if the effect is linear, and the comparison refuses
the rest. An image gets a copy with other pixels, made from the original by the encoder of the build with the same formulas, or is a matte over one color if that is what the effect
leaves. A copy next to the original costs its bytes twice, so with more than 40 KB of that, or colors that move, the engine plays it. The same goes for effects that turn colors
into transparency. Of 31 files that had such an effect as their reason, 17 fit.

**Images of another shape.** The engine crops an image whose file has another shape than the animation says. Compiled files squeezed it in, which nobody had noticed, as the comparison has no
pixels of images. Now the build reads the size in each file and puts a clip around the images that need it (`crop.blood`, 8 files of the corpus, at most 40 bytes each). The
comparison uses a placeholder for each image. It now has the shape of the image file, and on the engine's side it is cropped as the player does it.

**Mattes by brightness.** What is in such a matte becomes as opaque as it is bright, in white (`blood/precompile/bright.blood`), so it is a matte by opacity. A color that is drawn
over another one first reduces what is below by its own opacity, and then adds its own part. The result is exactly the brightness that the engine would have there. A layer with a
gradient over it, the usual way to a soft
matte, keeps its shape and gets the brightness of the gradient. What casts a shadow, has a blend mode or is an image stays with the engine, unless all of it is white. 11 of 12 files fit; the other
has a line that is a dot for a moment.

**Layer styles.** They are drawn with what players have already (`blood/precompile/styles.blood`). A line around a layer is a line along each of its paths, twice as wide and below them; where
something cuts the layer, the cut moves out by as much. What shades a layer from within is the layer in one color, less its own shadow, on top. A shadow that multiplies is a layer of its
own below. A choked edge is a line taken away. Of 19 files 14 fit. Satin, spread shadows, lines around images and around some combinations of masks stay with the engine.
