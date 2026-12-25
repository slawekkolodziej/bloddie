# Visual and performance comparison

Development only. Tells file by file how faithful the engine is, and what a frame costs next to other
players. Nothing here ships, and the players it compares with are dev dependencies.

```sh
pnpm visual                          # the everyday set, 919 files; builds the engine first
pnpm visual --quick                  # 210 files in real use, about a minute
pnpm visual shape:trim               # a feature, or part of a path
pnpm visual --category website       # all of a category; also --kind, --pick and --all
pnpm visual --holdout                # hold-out files, totals only
pnpm visual --baseline               # exit 1 if a file got worse than baseline.json says
pnpm visual --update-baseline        # accept the current results
pnpm visual --oracles                # compare the oracles only
pnpm bench                           # 400 px; --size 1000, --file NAME, --mode xvfb, --only-frames
```

Results land in `dist/`: `report/index.html` (pictures side by side), `results.json`, `bench-MODE-SIZE.html`.
Needs `pnpm exec playwright install chromium`; the benchmark's `--mode xvfb` also needs `Xvfb`.

## Files

The everyday set is the older corpus folders plus the `--quick` files: 40 from websites, 20 from other players'
test suites and 10 from every other category of `scripts/corpus.tsv`, always the ones with the lowest hashes.
`--all`, `--kind`, `--category`, `--pick` and filters starting with `real/` or `suites/` search the whole list.
`docs/corpus.md` explains the columns.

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
| `skottie` | Skia's player, from the full build of `canvaskit-wasm`, on its CPU backend in Node |
| `after-effects` | the reference PNGs of `corpus/lottiefiles`, at their native 80 px |

Renderings are cached in `corpus/.refs`, or in `$BLODDIE_REFS` to share them between copies of the
repository. The key is oracle version, size, and a hash of the file and its images. Crashes and timeouts
are cached too; `--retry` tries them again. Network access is off. Fonts come from `corpus/android/fonts`,
else from what fontconfig substitutes on this machine, the same file for both oracles, so results for
files without embedded glyphs differ between machines.

Each file is drawn at five frames, nine if motion is what it tests. The longest side is 300 to 400 px: the
largest length at which the other side is a whole number too. With a fraction left over, the engine stretches
the picture over it while the oracles leave a faint border, and every thin line lands on other pixels.

Both oracles rasterize with Skia, so they are not independent on antialiasing. Skia draws slanted lines up to
1.5 px wide about 15% too faint: of 84.3 px of exact coverage, a 1 px line gets 70.0 from CanvasKit and from
Chromium's canvas, and 84.3 from the engine. Files full of hairlines can fail or be disputed for that alone.

## Score

`blood/score` compares two frames as they look on white and on black. A pixel's error is how far its color
lies outside the range the other image spans in the 3x3 pixels around it, so antialiasing and edges up to
a pixel off are free, and a lost hairline is not. More than 32 of 255 is *clearly wrong*.

Two renderings match if in every frame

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
| `unjudged` | no oracle is usable |

An oracle doesn't judge a file if it threw while drawing, showed nothing where another one shows something,
missed the After Effects reference where there is one, or is known not to support it: Skottie with the
0..255 colors of Bodymovin before 4.1.9, with expressions, and with files saved after lottie-web prepared them
(`"completed": true`); `lottie-svg` with missing images.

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

## On a phone

`packages/demo/phone.ts` puts a page into a folder that measures the players on a real phone. Elsewhere "phone" means a
simulated one: a desktop browser with drawing made 4 or 6 times slower.

An iPhone with Safari 27.2 on 2026-12-25, animations 402 CSS pixels wide on a 3x display with 60 Hz, default options, 5
seconds each. `b51b970`, one run:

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
