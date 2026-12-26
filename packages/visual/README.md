# Visual and performance comparison

Development only. Tells file by file how faithful the engine is, and what a frame costs next to other
players. Nothing here ships, and the players it compares with are dev dependencies.

```sh
pnpm visual                          # the everyday set, 945 files; builds the engine first
pnpm visual --quick                  # 210 files in real use, about a minute
pnpm visual shape:trim               # a feature, or part of a path
pnpm visual --category website       # all of a category; also --kind, --pick and --all
pnpm visual --holdout                # hold-out files, totals only
pnpm visual --baseline               # exit 1 if a file got worse than baseline.json says
pnpm visual --update-baseline        # accept the current results
pnpm visual --oracles                # compare the oracles only
pnpm bench                           # 400 px; --size 1000 or --large, --file NAME, --players A,B, --mode xvfb, --only-frames
```

Results land in `dist/`: `report/index.html` (pictures side by side), `results.json`, `bench-MODE-SIZE.html`.
Needs `pnpm exec playwright install chromium`; the benchmark's `--mode xvfb` also needs `Xvfb`.

## Files

The everyday set is the older corpus folders plus the `--quick` files: 40 from websites, 20 from other players'
test suites and 10 from every other category of `scripts/corpus.tsv`, always the ones with the lowest hashes. Files that
came later (`batch` 2 and up) only take part with `--batch N`.
`--all`, `--kind`, `--category`, `--pick` and filters starting with `real/` or `suites/` search the whole list.
`docs/corpus.md` explains the columns.

### Animations of our own

`made/` has 26 small animations with modern expressions: counters, charts, themes, springs, text styles. Real files with those
are rare, so these stand in for them. They belong to the everyday set and are under the license of the repository; the
letters in them come from Lato (SIL Open Font License). `node packages/visual/made/make.ts` writes them from the sources next to them, and needs Lato installed.

- The expressions are typed as into After Effects. `made/bodymovin.ts` rewrites them the way bodymovin's panel does,
  written after reading its source. Nobody has exported them from After Effects.
- 19 are judged by lottie-web, which runs the same expressions.
- 7 use what lottie-web cannot do, above all text styles. For them the oracles draw `NAME.expected.json` instead: the same
  animation with keyframes in the place of expressions. Those values are computed in `texts.ts` from what After
  Effects' documentation says. If we read that wrong, we did so twice.

Hold-out files only run with `--holdout`, which prints totals per category and writes no names, no pictures into
the report and no baseline entries.

`.lottie`, `.zip` and `.tgs` files are unpacked in memory for the oracles, with the engine's size limits and its
choice of animation. The engine gets the archive itself. Themes and state machines are not applied.

Most files are downloads from strangers. Archive sizes are bounded, image paths cannot leave the corpus, and
every page has a content security policy that keeps expressions from reaching anything but the harness's server.
Chromium's own sandbox is off, because this machine does not allow the namespaces it needs.

## Oracles

| Name | What |
|---|---|
| `lottie-svg`, `lottie-canvas` | lottie-web's two renderers in headless Chromium |
| `skottie` | Skia's player, from the full build of `canvaskit-wasm`, on its CPU backend in Node. Files with motion blur are drawn by 0.39.1, the last version that has it, and nobody else judges them, as lottie-web never had any |
| `after-effects` | the reference PNGs of `corpus/lottiefiles`, at their native 80 px |

Renderings are cached in `corpus/.refs`, or in `$BLODDIE_REFS` to share them between copies of the
repository. The key is oracle version, size, and a hash of the file and its images. Crashes and timeouts
are cached too; `--retry` tries them again. A Skia that has run out of memory is no result: that file gets a second try
in a new process, and if that fails too, the run ends with an error instead of a score. Network access is off. Fonts come from `corpus/android/fonts`,
else from what fontconfig substitutes on this machine, the same file for both oracles, so results for
files without embedded glyphs differ between machines.

Each file is drawn at five frames, nine if motion is what it tests. The longest side is 300 to 400 px: the
largest length at which the other side is a whole number too. With a fraction left over, the engine stretches
the picture over it while the oracles leave a faint border, and every thin line lands on other pixels.

Earlier versions of an oracle leave the cache on the next run, all but the last one.

### Two pictures of each

Both oracles rasterize with Skia, so they are not independent on antialiasing. Skia draws slanted lines up to
1.5 px wide about 15% too faint: of 84.3 px of exact coverage, a 1 px line gets 70.0 from CanvasKit and from
Chromium's canvas, and 84.3 from the engine. Files full of hairlines used to fail or be disputed for that alone.

So every oracle also draws at 4 times the size, which is averaged down (`skottie exact` in the report). The average is
over premultiplied sRGB, the space in which browsers and After Effects blend. A frame matches an oracle if it
matches one of its two pictures, all of it; pixels from both do not add up to a match. Oracles are compared with each
other plain with plain and exact with exact.

The exact picture does not replace the plain one. Where edges of stacked shapes coincide, whoever covers pixels in part,
the engine and every player among them, lets the color underneath shine through. At 4 times the size that fringe is gone.
With exact pictures alone, 10 of 313 files that match would fail, and one more would pass.

What it changed, over the 2,999 files that are not held out:

| | Before | Now |
|---|---|---|
| pass | 2,732 | 2,768 |
| fail | 115 | 105 |
| disputed | 123 | 97 |
| unjudged | 29 | 29 |

36 files went to `pass`, 14 of them from `fail`: mostly thin lines and small text. Five went from `disputed`
to `fail`, since the oracles now agree there, and one the other way. No pass was lost, and none can be, as a second picture can only bring
an oracle closer. Of the 678 held out, 645 pass (638 before), 22 fail (24) and 5 are disputed (10).

That makes it more lenient, so 400 frames that pass were damaged on purpose. How many were noticed:

| Fault | Plain only | Both |
|---|---|---|
| moved by 0.5 px | 92 | 88 |
| moved by 1 px along one side | 12 | 6 |
| moved by 2 px | 393 | 393 |
| 1% larger | 390 | 390 |
| opacity 85% | 396 | 396 |
| red off by 10% | 316 | 314 |
| edges 1 px thicker | 259 | 218 |
| blurred by 1 px | 143 | 139 |

Is the large picture the same picture? Of the 2,735 to 2,972 files each oracle draws, 95% differ from
their own plain picture in less than 1% of the content, and 33 to 44 files in more than 5%. Those we looked at have
random numbers in them (a new picture every time), the fringes above, or noise finer than a pixel. Blurs, strokes and
dashes are in the file's units and grow along: Skottie draws on a larger surface, lottie-web in a page with a
`deviceScaleFactor` of 4.

## Score

`blood/score` compares two frames as they look on white and on black. A pixel's error is how far its color
lies outside the range the other image spans in the 3x3 pixels around it, so antialiasing and edges up to
a pixel off are free, and a lost hairline is not. More than 32 of 255 is *clearly wrong*.

Two renderings match if in every frame, for an oracle [in one of its two pictures](#two-pictures-of-each),

- at most 1% of the pixels with content are clearly wrong (flat background doesn't count),
- at most 60 clearly wrong pixels fall in any 32x32 window, which catches a lost word in a busy picture,
- the mean error is at most 2.5%.

The limits come from looking at pairs of oracle pictures around them. `score` is the worst of the three
as a multiple of its limit: up to 1 is a match.

## Verdict

| Verdict | Means |
|---|---|
| `pass` | matches at least one judge |
| `fail` | matches none, or the engine drew nothing |
| `disputed` | matches none, but in every frame it gets wrong, lottie-web and Skottie don't match each other either |
| `unjudged` | no oracle is usable, or it matches none and throws dice |

An oracle doesn't judge a file if it threw while drawing, showed nothing where another one shows something,
missed the After Effects reference where there is one, or is known not to support it: Skottie with the
0..255 colors of Bodymovin before 4.1.9, with expressions, and with files saved after lottie-web prepared them
(`"completed": true`).

Files whose expressions use `random`, `gaussRandom`, `seedRandom` or `wiggle` can pass, but not fail: lottie-web starts
from new random numbers each time it opens one, so another copy of its pictures gives another score. About one file in 200.

**A pass is not proof.** lottie-web ignores many effects, and an engine that ignores them too matches it.
Passes where the oracles disagree are marked `contested` and counted under the tables.

## Benchmark

The 25 website files in `bench/files.json`: the ones with the lowest hashes that have more than one frame, not
picked by how well anyone draws them. Every player gets the same plain JSON, pictures inlined, at the same size, in a
page of its own. A `*` marks a player whose picture of a middle frame is more than 5% wrong, against the closest oracle
that is not the player itself: its time is for a different animation. Every mean is over the same files, those that all
players draw right.

The machine is rarely idle, and other work only ever adds time. So players take turns, every figure is the best
of three rounds (seven for page loads), and the report says how high the load was and
where the best two rounds disagree.

Nothing can hang it: a player gets 30 s per file and round, then the browser is killed and a new one started, and
the cell says `failed`. After `--minutes` (60) the remaining files are left out, which the report says too. Results
are saved after every file, and Ctrl-C prints what there is.

- **CPU of the whole browser** is the number to compare. It adds up the scheduler's run time of every
  Chromium process while one frame is drawn per `requestAnimationFrame`, in five stretches of 15 frames spread
  over the file, less an idle page. Playing comes first until it no longer gets cheaper, because a sequence of
  pictures, for one, is decoded the first time around. Players that
  hand work to the raster threads or the GPU process pay for it here. Not a display server's own time.
- **GPU** is how long the browser kept the GPU busy, as the kernel's driver counts it, on top of that. Without it a
  player that leaves its drawing to the GPU looks cheaper than it is. It depends on the GPU's clock, which is low
  when there is little to do, so compare players, not milliseconds with the CPU's.
- **Script** is the time of the draw call alone, with nothing presented in between. It flatters lottie-web
  and WebGL, whose real work comes after it.
- **The engine alone** is `cli time` for the native build, and the wasm in Node.
- **Page load** is a fresh browser context, for the file of median size. Sizes are gzip level 9. First frame, main
  thread and blocking time run until the first frame is drawn. Files come from loopback, so download time is
  not in there: judge that by the kilobytes. 4x is Chrome's CPU throttling, which slows the main thread
  but not workers, so it favors players that use one.

`bloddie` is the shipped player with its worker. It plays by its own clock, one frame of the file per refresh like the
others, and the page only starts and stops each stretch: telling it every frame would wake up the page as well, 0.1 to
0.2 ms. Its script time is the message of a `seek`, so `bloddie page` runs the same engine on the page's main thread,
where drawing can be timed. The report says if the worker skipped frames, and how many showed something new. `bloddie element` in the page-load table is the shipped element.

### What the frames are shown on

Presenting is a large part of every player's cost, and it depends on what is behind the browser. `--mode` chooses:

- `headless` (the default) composites on the GPU without a display. This is what to judge by, because it costs what a
  desktop costs. Checked by showing the same pages under a GNOME compositor of its own on the same GPU, 1000x1000 px,
  CPU ms per frame: a repainted `div` 0.5 in both, a full `putImageData` 1.3 and 1.4, a WebGL texture 1.2 and 1.2.
  Eleven of the benchmark's files, played both ways: Bloddie 1.98 there and 2.18 here, lottie-web svg 1.74 and 2.07, its
  canvas 1.39 and 1.42. Under Xvfb they are 3.77, 3.86 and 4.59, another order.
- `xvfb` is an X server without a GPU. The browser draws on the GPU, then reads the changed rectangle back and copies it
  on the CPU: 5 ms for that `div`. Every player pays it, so differences between them drown. No real desktop does it.
- `software` has no GPU at all.

The benchmark reads `chrome://gpu`, prints it, and stops unless canvas, compositing, rasterization and WebGL are all
hardware accelerated. Look at compositing above all: with the flags usually given for headless Chromium on Linux
(`--use-angle=vulkan --disable-vulkan-surface`) everything else is accelerated, but the CPU composites.

Caveats:

- The development machine has a fast desktop CPU (Ryzen 9 9955HX). Ratios between players carry over to
  phones better than milliseconds do, and neither carries over exactly. See [below](#on-a-phone).
- The best of a few rounds removes most noise, not all of it: caches and clock speed still suffer under load.
  Rerun when a difference is small.

## On a desktop

At 2 megapixels frames cost up to 10 times as much as at 400 px. That was the most a canvas could have until 2026-12-26, when it
became 8.3 (4K), since at 2 what is larger than 1440x1440 is plainly blurred next to lottie-web. A desktop with Chrome 159 and 75 Hz on
2026-12-25, animations about 2 megapixels large, before frames were drawn row by row and ahead of time:

| File | Bloddie: frames per second | Worker, ms per frame | lottie-web svg: frames per second | lottie-web canvas |
|---|---|---|---|---|
| `templafy` | 75.0 | 2.27 | 71 to 75 | 72 to 75 |
| `arc` | 75.0 | 1.93 | 71 to 75 | 72 to 75 |
| `elementor` | 74.5 | 3.17 | 71 to 75 | 72 to 75 |
| `truemeds` | 63.6 | 5.34 | 71 to 75 | 72 to 75 |
| `media6degrees` | 26.0 | 26.67 | 71 to 75 | 17.3 |
| `quickbooks` | 25.0 | 21.26 | 71 to 75 | 72 to 75 |

`pnpm bench --large` measures those and six files with blurs or shadows that nobody picked (the lowest hashes) at that size, in
`bench/large.json`.

CPU of the whole browser and GPU, ms per frame on the development machine, with the changes below. A `*` is a wrong picture:

| File | Bloddie | lottie-web svg | lottie-web canvas | Skottie WebGL |
|---|---|---|---|---|
| `airbnb.jp-cb064759` | 8.18 + 1.73 | 6.97 + 11.8 | 2.14* + 4.88* | 5.68 + 7.00 |
| `arc` | 3.36 + 3.20 | 3.12 + 2.86 | 2.32 + 4.38 | 2.36 + 2.99 |
| `downloadhelper` | 0.88 + 0.21 | 2.86 + 1.30 | 6.42 + 5.73 | 4.28 + 6.47 |
| `elementor` | 3.52 + 3.31 | 2.88 + 3.53 | 2.93 + 4.97 | 2.89 + 3.14 |
| `harness.io` | 7.83 + 3.55 | 5.10 + 7.89 | 3.83* + 6.15* | 4.20 + 5.91 |
| `media6degrees` | 11.0 + 1.40 | 7.25 + 11.4 | 42.4* + 21.8* | 3.44 + 8.20 |
| `narvar` | 2.34 + 1.86 | 2.04 + 3.67 | 0.69* + 0.68* | 3.31 + 4.57 |
| `public.com` | 2.65 + 1.91 | 3.15 + 2.09 | 3.05 + 3.52 | 3.25 + 3.53 |
| `qonto` | 2.27 + 2.38 | 2.88 + 3.12 | 1.47* + 0.92* | 3.04 + 5.52 |
| `quickbooks` | 7.04 + 2.06 | 12.8 + 13.8 | 6.95 + 13.0 | 5.26 + 6.53 |
| `templafy` | 1.86 + 2.92 | 2.73 + 2.81 | 2.49 + 7.86 | 2.61 + 3.03 |
| `truemeds` | 5.48 + 3.15 | 2.29 + 3.99 | 2.10 + 3.60 | 2.59 + 3.79 |

- Bloddie's CPU is the highest where most of a large canvas changes, and its GPU time is low, since the GPU only shows what
  the worker drew.
- What takes longer than a refresh is drawn less often, so the CPU of `media6degrees` and `quickbooks` is for 83 to 91% of the
  frames.
- The two best rounds of 17 of these 48 cells were more than 15% apart: other work ran on the machine.

What blurs, shadows, mattes and images cost was cut since, all of 352 website files at that size by 10.9%, those with blurs by
19.9%, with mattes by 16.0% and with images by 13.7%. On the development machine one of the 352 then takes longer than a refresh at
60 Hz on average, and seven in their dearest frames.

What is still too much gets fewer pixels for as long as it is ([why and how](../../docs/architecture.md)). Files at 2
megapixels, 12 seconds in headless Chromium at 60 Hz on the development machine, frames per second without and with that:
`quickbooks.com-Prospects` 43 and 54, `media6degrees` 31 and 37, where 0.7 of each side is not enough and it goes on sharp
at half the rate. `pnpm bench` always draws all pixels.

### 8 megapixels

A Mac with Chrome 159, 75 Hz, 1x, canvases 2250 pixels wide, `8d1ba6e`, 5 seconds after 6 of warming up. That build could get down
to 0.7 of each side only, whatever the size:

| File | Limit of 2: frames per second | Even | Worker, ms per frame | Drawn at | Limit of 8 | Even | Worker | Drawn at |
|---|---|---|---|---|---|---|---|---|
| `templafy` | 74.5 | 100% | 2.28 | 1440x1440 | 74.6 | 100% | 2.49 | 2250x2250 |
| `arc` | 74.9 | 100% | 1.97 | 1741x1191 | 74.9 | 100% | 2.00 | 2250x1540 |
| `elementor` | 74.1 | 99% | 2.79 | 2029x1022 | 74.2 | 99% | 2.83 | 2250x1133 |
| `truemeds` | 73.5 | 99% | 4.70 | 1809x1146 | 73.4 | 99% | 4.51 | 2250x1425 |
| `media6degrees` | 37.6 | 98% | 18.81 | 1383x1098 | 25.0 | 93% | 33.60 | 1930x1532 |
| `quickbooks` | 69.4 | 99% | 4.26 | 1352x765 | 62.8 | 89% | 6.48 | 2250x1273 |

- For most files the pixels are nearly free. `media6degrees` is why a large canvas now gets down to as few as a small one.
- `quickbooks` stands still twice in those seconds, for 11 and 18 refreshes. Nothing changes in the file then.
- After 1.5 seconds instead of 6 `media6degrees` was only 47% even: its frames cost four times as much from the third second on, and
  what they cost was learned too slowly.

Since then what frames cost is learned 1.5 times as fast where it rises, and twice where it falls, a large canvas gets down to 1 megapixel, begins with 2, and is drawn less
often only after a second look. That was tried on a simulated display with the worker's own code, fed with what each frame of 57
website files costs, times factors for slower machines, and then on 49 files that had not been looked at. Those 49 at 2 megapixels
and 60 Hz: frames per second, and in brackets how many of them stood longer or shorter than the one before:

| 90% of the frames take up to | 0.6 of a refresh | 1 | 1.5 | 2.2 | 3.5 | 6 |
|---|---|---|---|---|---|---|
| before | 60 (0.3%) | 59 (2.5%) | 50 (6.4%) | 39 (9.1%) | 30 (20.3%) | 24 (31.3%) |
| now | 60 (0.3%) | 59 (2.5%) | 53 (4.4%) | 40 (8.6%) | 31 (12.7%) | 24 (25.9%) |

With a canvas of 8.3 megapixels, against the old limit of 2, these machines get 86 to 98% of the frames per second. Those that need
no more than a fifth of a refresh at 2 megapixels have all pixels after 0.5 to 0.7 seconds.

Several at once in Chrome, each on a canvas of 4K, against `6ce8a4c` with its limit of 2 megapixels. Averages of 4 runs of each on a
shared machine, whose load made single runs differ by a half and more, so only large differences mean something:

| Scene | Frames per second, before | now | Uneven, before | now | Engine memory, before | now |
|---|---|---|---|---|---|---|
| 2 | 50 | 56 | 18% | 3% | 32 MB | 58 MB |
| 4 | 38 | 40 | 33% | 27% | 158 MB | 153 MB |
| 8 | 11 | 19 | 76% | 72% | 269 MB | 302 MB |
| 1 next to 30 small ones (that one) | 47 | 55 | 9% | 7% | 27 MB | 27 MB |
| 1, processor 5 times slower | 25 | 25 | 40% | 27% | 18 MB | 43 MB |
| 2, 5 times slower | 22 | 24 | 57% | 48% | 33 MB | 80 MB |
| 4, 5 times slower | 2.1 | 2.7 | 82% | 85% | 122 MB | 357 MB |

Drawing time at 0.85, 0.7 and 0.5 of each side, 14 files with dear frames: 74%, 54% and 30%. At 0.7 fine text and hard edges
are a little softer, at 0.5 everything is.

Looked at and left out, since it would gain 1 to 2% for more than a kilobyte each: the first and last pixel of each row of a layer,
to skip what is empty (blending layers is 3.7% of all time, clearing them 1.3%), and mattes with one byte per pixel (2.5%).

## In Safari

Safari 27.0.1 on the same Mac, 2026-12-26. After each frame WebKit copies the whole canvas twice while the worker waits
(`OffscreenCanvas::commitToPlaceholderCanvas`, version 7625), in ordinary memory if it is a CPU canvas (`willReadFrequently`) and in
memory of the GPU if it is the default kind. Which is better depends on the size.

Large canvases, 5 seconds of each after the first 2.5, one run: frames per second, and in brackets how many of them stood longer or
shorter than the one before. The worker's time is what our code takes, without what the browser does afterwards:

| Display | File | Drawn at | CPU canvas, limit of 2 megapixels | CPU canvas, all | Worker, ms | Default canvas, all | Worker, ms |
|---|---|---|---|---|---|---|---|
| external, 75 Hz | `templafy` | 2560x2560 | 70 (13%) | 33 (49%) | 1.9 | 74 (1%) | 4.8 |
| | `arc` | 2560x1752 | 73 (6%) | 49 (54%) | 1.7 | 75 (0%) | 4.8 |
| | `truemeds` | 2560x1621 | 68 (17%) | 63 (35%) | 6.7 | 73 (5%) | 7.6 |
| built in, 60 Hz | `templafy` | 2880x2880 | 57 (9%) | 55 (17%) | 2.1 | 60 (0%) | 5.9 |
| | `arc` | 3481x2383 | 57 (10%) | 53 (25%) | 2.9 | 60 (0%) | 6.7 |

- `truemeds` on the built-in display says nothing about the default kind: a rule that was tried in the same build and is gone had
  made it smaller.
- A few percent of difference mean nothing here. The page sorted frames into refreshes at a fixed moment, and where the worker drew
  close to that, it saw two in one refresh and none in the next.

Small ones, `448494c` against `12ac069`, built-in display at 60 Hz, 3.8 seconds of each, means of two runs. "Held up" is how long the
worker waits for the browser after its own work, for all canvases together:

| Scene | CPU canvas: worker, ms | held up, ms | Default canvas: worker, ms | held up, ms |
|---|---|---|---|---|
| 40 of 120x120 | 3.0 | 6.1 | 2.8 | 13.3 |
| 40 of 120x120, compiled for the browser's canvas | 0.8 | 9.1 | 1.0 | 16.5 |
| `templafy`, 1200x1200 | 0.6 | 1.6 | 2.7 | 1.5 |
| `arc`, 1200x821 | 0.8 | 1.3 | 3.0 | 1.4 |

- With CPU canvases all of them had 60 frames a second. With default ones the 40 compiled ones drew only 25 to 30 in a half second,
  and the 40 others were close to the end of a refresh.
- So the default kind is for more than 2 megapixels. Between 1.4 and 4 megapixels the two were not compared.
- An iPhone does not get beyond 2 megapixels, and was only measured with CPU canvases.
- WebKit's source has nothing else against the default kind on Apple's systems: no smaller limits on iOS, 5000 canvases of a page
  may be of that kind and more get ordinary memory, and when the GPU process is lost both kinds lose their pixels.

## On a phone

`packages/demo/phone.ts` puts a page into a folder that measures the players on a real phone. Elsewhere "phone" means a
simulated one: a desktop browser with drawing made 4 or 6 times slower.

An iPhone with Safari 27.2 on 2026-12-25, animations 402 CSS pixels wide on a 3x display with 60 Hz, default options, 5
seconds each. `7c480d5`, one run:

| File | Player | Frames per second | Even | Worker, ms per frame | Page, ms per frame | Gaps over 50 ms | Longest gap, ms |
|---|---|---|---|---|---|---|---|
| `templafy` | Bloddie | 60.0 | 100% | 1.35 | 0.00 | 0 | 18 |
| | lottie-web svg | 6.0 | 97% | | 0.13 | 30 | 175 |
| | lottie-web canvas | 27.2 | 100% | | 0.26 | 0 | 40 |
| `arc` | Bloddie | 60.0 | 100% | 1.77 | 0.00 | 0 | 17 |
| | lottie-web svg | 59.8 | 100% | | 0.39 | 0 | 36 |
| | lottie-web canvas | 60.0 | 100% | | 0.60 | 0 | 19 |
| `elementor` | Bloddie | 59.8 | 100% | 3.37 | 0.00 | 0 | 17 |
| | lottie-web svg | 60.0 | 100% | | 0.34 | 0 | 17 |
| | lottie-web canvas | 60.0 | 100% | | 2.87 | 0 | 17 |
| `truemeds` | Bloddie | 60.0 | 100% | 3.58 | 0.00 | 0 | 17 |
| | lottie-web svg | 60.0 | 100% | | 0.07 | 0 | 25 |
| | lottie-web canvas | 59.6 | 99% | | 0.43 | 0 | 36 |
| `media6degrees` | Bloddie | 59.6 | 99% | 6.67 | 0.00 | 0 | 17 |
| | lottie-web svg | 22.2 | 52% | | 0.20 | 48 | 114 |
| | lottie-web canvas | 13.2 | 40% | | 3.49 | 49 | 109 |
| `quickbooks` | Bloddie | 59.8 | 100% | 5.37 | 0.00 | 0 | 17 |
| | lottie-web svg | 5.0 | 25% | | 1.70 | 25 | 466 |
| | lottie-web canvas | 49.2 | 90% | | 2.49 | 0 | 31 |

lottie-web's canvas has all 3x3 pixels of the display, Bloddie at most 2x2.

Earlier that day, `b51b970`, before most of what this page led to:

| File | Player | Frames per second | Even | Worker, ms per frame | Page, ms per frame | Gaps over 50 ms | Longest gap, ms |
|---|---|---|---|---|---|---|---|
| `templafy` | Bloddie | 56.6 | 90% | 1.42 | 0.00 | 0 | 36 |
| | lottie-web svg | 6.0 | 100% | | 0.12 | 30 | 170 |
| | lottie-web canvas | 26.6 | 98% | | 0.30 | 0 | 42 |
| `arc` | Bloddie | 56.8 | 93% | 1.76 | 0.00 | 0 | 33 |
| | lottie-web svg | 58.2 | 98% | | 0.34 | 0 | 49 |
| | lottie-web canvas | 59.6 | 99% | | 0.69 | 0 | 37 |
| `elementor` | Bloddie | 57.0 | 93% | 3.14 | 0.00 | 0 | 36 |
| | lottie-web svg | 60.0 | 100% | | 0.32 | 0 | 17 |
| | lottie-web canvas | 60.0 | 98% | | 2.76 | 0 | 34 |
| `truemeds` | Bloddie | 58.2 | 97% | 3.89 | 0.00 | 0 | 17 |
| | lottie-web svg | 60.0 | 100% | | 0.07 | 0 | 17 |
| | lottie-web canvas | 60.0 | 100% | | 0.45 | 0 | 17 |
| `media6degrees` | Bloddie | 53.8 | 89% | 7.39 | 0.00 | 0 | 17 |
| | lottie-web svg | 22.4 | 51% | | 0.20 | 48 | 108 |
| | lottie-web canvas | 13.2 | 43% | | 3.34 | 49 | 108 |
| `quickbooks` | Bloddie | 40.4 | 54% | 7.17 | 0.00 | 0 | 25 |
| | lottie-web svg | 6.2 | 37% | | 1.62 | 31 | 456 |
| | lottie-web canvas | 47.6 | 89% | | 2.56 | 0 | 29 |

- *Even* is the share of frames that stood as long as most did. A page cannot see painting, compositing or the GPU, so
  those are only in the frame rate and the gaps.
- Bloddie took 1 to 3 times as long as on the development machine, not the 4 to 6 times of the simulated phones.
- Light files missed 3 to 6% of the refreshes, and most of that is real: the worker delivered some 290 frames, not 300. In
  WebKit `requestAnimationFrame` of a worker is a timer of 15 ms from one callback to the next (`WorkerAnimationController`,
  [bug 232918](https://bugs.webkit.org/show_bug.cgi?id=232918)) that knows nothing of the display. On Linux that makes 66
  callbacks a second, here about 58.
- `quickbooks` was uneven because what it takes lay at the limit where pacing halved the rate: half of a refresh.
- Without HTTPS nothing measured on an iPhone means anything: since iOS 27 WebKit does not compile scripts or wasm there
  ([bug 324968](https://bugs.webkit.org/show_bug.cgi?id=324968)), which made Bloddie 13 to 50 times slower.

Both have been changed since: [frames follow the display](../../docs/architecture.md#rules-that-keep-it-fast), and work might
take 75% of a refresh. The experiment that decided it, on the same phone and day, 4 seconds each, with the frames, the timer
and the rule of a changed worker around the same engine:

| File | Before: frames per second | Even | Timer: frames per second | Even | Timer and 75%: frames per second | Even |
|---|---|---|---|---|---|---|
| `arc` | 57.7 | 91% | 59.0, 60.0 | 95%, 100% | | |
| `truemeds` | 58.0 | 95% | 58.7 | 98% | | |
| `quickbooks` | 47.2, 57.7 | 74%, 97% | 58.2, 47.5 | 97%, 80% | 59.0, 58.7 | 98%, 98% |
| `media6degrees` | 30.0 | 88% | 39.7 | 61% | 59.5 | 100% |

- Two numbers are two runs. What lies at the limit of a rule comes out differently each time.
- The timer needs the page only now and then: with the page asleep it kept 59.7 and 60.0 frames per second.
- Frames that are drawn less often take longer: `media6degrees` 8.4 ms at 30 frames per second and 7.4 at 60,
  `quickbooks` up to 11.5 instead of 5.7. Probably the processor slows down. A rule that wanted them to be cheap before
  it sped up again kept `quickbooks` at 30.

With that built, and with [frames drawn ahead](../../docs/architecture.md#rules-that-keep-it-fast), on the same phone and day,
3.5 seconds each:

| File | `d49be3d`: frames per second | Even | Display and 75%: frames per second | Even | Drawn ahead as well: frames per second | Even |
|---|---|---|---|---|---|---|
| `arc` | 56.9 | 94% | 59.7 | 97% | 60.0 | 96% |
| `quickbooks` | 41.4 | 60% | 57.1, 53.1 | 93%, 88% | 59.7, 59.1 | 100%, 99% |
| `media6degrees` | 56.8 | 93% | 59.7 | 100% | 59.4 | 99% |

| Small player | Raster: frames per second | Worker, ms per frame | Canvas: frames per second | Worker, ms per frame |
|---|---|---|---|---|
| `arc` | 58.3 | 2.00 | 60.0 | 0.55 |
| `elementor` | 59.7 | 3.66 | 60.0 | 0.90 |
| `templafy` | 60.0 | 1.34 | 59.4 | 0.25 |

- The canvas numbers are without what the browser draws later, on the GPU.
- In some of these runs the moment in a refresh at which frames were handed over moved by 3 to 9 ms for seconds, up to the edge
  where the display takes them. Most of what `quickbooks` missed was that. The clock has learned to stand still since.
- What drawing ahead gives without that: with these costs on a display that never moves, `quickbooks` misses 0.6
  refreshes a second without it, `media6degrees` 0.3 and `arc` none, and with it none of them any.
