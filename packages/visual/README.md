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
pnpm bench                           # 400 px; --size 1000, --file NAME, --software
```

Results land in `dist/`: `report/index.html` (pictures side by side), `results.json`, `bench-SIZE.html`.
Needs `pnpm exec playwright install chromium`; the benchmark also needs `Xvfb`.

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
page of its own. A `*` marks a player whose picture of a middle frame is more than 5% wrong: its time is for a different
animation. The second mean leaves out files that any player draws wrong or not at all.

The machine is rarely idle, and other work only ever adds time. So players take turns, every figure is the best
of three rounds (seven for page loads), and the report says how high the load was.

Nothing can hang it: a player gets 30 s per file and round, then the browser is killed and a new one started, and
the cell says `failed`. After `--minutes` (60) the remaining files are left out, which the report says too. Results
are saved after every file, and Ctrl-C prints what there is.

- **CPU of the whole browser** is the number to compare. It adds up the scheduler's run time of every
  Chromium process while one frame is drawn per `requestAnimationFrame`, in five stretches of 15 frames spread
  over the file, less an idle page. Players that
  hand work to the raster threads or the GPU process pay for it here. GPU time itself is not included.
- **Script** is the time of the draw call alone, with nothing presented in between. It flatters lottie-web
  and WebGL, whose real work comes after it.
- **The engine alone** is `cli time` for the native build, and the wasm in Node.
- **Page load** is a fresh browser context, for the file of median size. Sizes are gzip level 9. First frame, main
  thread and blocking time run until the first frame is drawn. Files come from loopback, so download time is
  not in there: judge that by the kilobytes. 4x is Chrome's CPU throttling, which slows the main thread
  but not workers, so it favors players that use one.

`bloddie` runs the engine on the page's main thread so it is measured like the others. The shipped player
runs it in a worker; `bloddie element` in the page-load table is that player.

Caveats:

- The development machine has a fast desktop CPU (Ryzen 9 9955HX). Ratios between players carry over to
  phones better than milliseconds do, and neither carries over exactly.
- Chromium draws in software here by default, which would make Canvas2D and WebGL players look slow. The
  benchmark runs it headed under Xvfb with flags that enable the GPU, reads `chrome://gpu`, and prints
  whether canvas, rasterization and WebGL are really accelerated. `--software` skips that and says so.
- The best of a few rounds removes most noise, not all of it: caches and clock speed still suffer under load.
  Rerun when a difference is small.
