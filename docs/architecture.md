# Architecture

One goal decides everything: **an animation must not cost the page anything it can notice.** The
main thread only observes and forwards; one worker owns one WebAssembly engine, written in Blood,
that parses, animates and rasterizes every animation on the page.

```
main thread                    worker                                 wasm (Blood)
-----------                    ------                                 ------------
<bloddie-player> / Player      fetch, decode images                   parse   JSON / .lottie -> model.Comp
IntersectionObserver     --->  one requestAnimationFrame loop   --->  playback clock, loops, events
ResizeObserver                 visible, playing animations only       eval    Comp + frame -> dlist.List
transferControlToOffscreen     putImageData(damage rect)        <---  raster  List -> pixels, damage only
```

## Why a software rasterizer

- One implementation of masks, mattes, blends, blur and gradients: no per-browser differences, and
  golden tests run natively without a browser.
- Browsers cap WebGL contexts at about 16; a page can hold any number of these canvases.
- Most Lotties are small. SIMD coverage plus damage tracking fits them in well under a millisecond.
- `dlist` is the seam: a GPU backend can replay the same list later. See [the decision](decisions/0001-render-backend.md).

Cost grows with pixels. Large canvases are kept affordable by damage rectangles, a device-pixel
budget per canvas, and skipping frames that evaluate to the same display list.

## Packages (`blood/`)

| Package | Turns | Into |
|---|---|---|
| `geom` | vectors, paths | flattened, stroked, trimmed, offset, merged paths |
| `model` | | the immutable composition: flat pools, `u32` indices |
| `parse` | Lottie JSON, dotLottie | `model.Comp` |
| `binary` | a compiled animation, `.blo` | `model.Comp` |
| `expr` | After Effects expressions + frame | the values of their properties; see [expressions.md](expressions.md) |
| `eval` | `Comp` + frame + view matrix | `dlist.List` |
| `dlist` | | the display list contract |
| `raster` | `dlist.List` | straight RGBA8, plus the damaged rectangle |
| `playback` | clock ticks, commands | current frame, events |
| `engine` | the C ABI in [abi.md](abi.md) | calls into all of the above; the only package with FFI |
| `compile` | `model.Comp` | a compiled animation; build time only |
| `precompile` | Lottie | a compiled animation, as wasm for Node; build time only |
| `cli` | a file and a frame | PNG, timings; developer tool, never shipped |

Dependencies only point down: `geom <- dlist <- raster`, `model <- {parse, expr}`, `parse <- binary <- compile <- precompile`, `{geom, dlist, model, expr} <- eval`,
everything `<- engine`.

## Rules that keep it fast

- **No allocation per frame** once warm. Buffers are cleared and reused.
- **Same list, no work.** `raster` reduces every op to a hash of all that decides its look, and keeps
  those of the last frame. Equal lists skip the frame; otherwise only the union of changed op bounds is
  cleared, redrawn and uploaded.
- **Layers are the expensive op.** `eval` emits `Push` only when opacity, blend, matte or effects
  need isolation, and uses `PushClip` for plain masks.
- **The page pays nothing up front.** The worker and wasm load only when the first animation nears
  the viewport.

- **A file downloads only what it uses.** See below.

## Modules

One Blood build is cut into a core, `engine.wasm`, and modules that only some files need. After loading
a file the engine answers which ones it takes ([abi.md](abi.md#modules)); the worker downloads them in
parallel and shows the first frame when they are there.

- **[`scripts/modules.txt`](../scripts/modules.txt) has the rules**: per module the functions through
  which it is entered. `blood/split` walks the call graph and moves everything that only those reach, so
  shared code stays in the core. The build fails if an entry is gone, or if a function that has to be fast
  for every file ends up outside of the core.
- **To add a module**, add a line there and run `scripts/modules.sh`, which generates the bits and URLs
  for Blood and the worker. Then answer its bit in `eval.needs` and look for it before every call into the
  module. Under about 2 KB it is not worth the request.
- **Constants stay in the core**, whoever reads them. A line that starts with `>` moves a long text into the
  module above it, if nothing else reads that text.
- **The parser is a module, but `engine.wasm` has it built in**, since a page with Lottie files needs it at once.
  `lean.wasm` is the core without it, for pages that only have compiled animations
  ([decision 0002](decisions/0002-precompile.md)).
- **Gates, not lazy loading.** The core checks a mask before it calls into a module. Loading at the first
  call would have to be synchronous, which stalls every animation on the page, and a failed download would
  leave a call half done.
- A download that fails leaves features out of the animations that wanted them, with one warning. The next
  animation tries again.

## The first animation

On a slow connection the order of downloads matters more than their size. `node test/load-cost.ts` in
`packages/player` measures it with 4x slower CPUs, 1.6 Mbps and round trips of 150 ms, from creating the
player to the first frame. For the median file from a website (docs/corpus.md): 0.7 s if it needs only the
core, of which 0.6 s are the core itself, 0.8 s with a module or as an archive, and 1.8 s with 150 KB of
embedded images.

- **The page gets the core, the worker its own code, at the same time.** The page only starts the download
  and hands over the compiled module; compiling happens on other threads. If that fails, the worker does it.
- **Modules start from a guess.** As soon as the file is there the worker looks for a few words in it, the
  lines with `?` in `scripts/modules.txt`, while the core is still arriving. The engine has the last word: a
  module nobody guessed is loaded later, and one guessed wrong is not used.

Each saves a round trip. Of 178 website files that need a module, 149 have all of theirs guessed; the rest
are archives, whose text cannot be searched before the module that unpacks them is there.

When an animation is visible on first paint and the URLs are known, the HTML can start both downloads
while the player script is still arriving. Use the exact URLs the player will request, with cacheable
responses, and check the network panel for duplicate downloads. Leave these hints off lazy animations:
they compete with the rest of the page. `PRELOAD=1 node test/load-cost.ts` compares both orders in
Chromium, timing from navigation so that work before the script runs counts too.

```html
<link rel="preload" as="fetch" crossorigin href="/dist/engine.wasm">
<link rel="preload" as="fetch" crossorigin href="/hero.json">
```

## Images

A file says how large an image is, which is often many times what the canvas shows. So images are decoded
for the canvas, and what is kept for later is their files. The engine plans that, in a module of its own
(`album.blood`, `pictures.blood`); the worker (`images.ts`) downloads, decodes and hands over.

- **When**: the first frame waits for its own images and no others. After that a few of the coming frames are
  evaluated with each one drawn, and images are decoded a second before they are seen. If one is late, the
  clock stands still instead of drawing a frame without it. Only a download does not hold it up.
- **Size**: the size in the file, halved until it is just enough for the largest it gets on the canvas in the
  frames known so far. So it has one to two times the pixels a side that are shown, and most changes of the
  canvas need nothing new. When they do, the old version stays until the sharper one is there; smaller ones
  wait 5 seconds.
- **Quality**: these halves are the same that the rasterizer makes of a full image, so nothing looks different.
  To decode at the exact size saves more, but is blurred again when it is drawn. The browser halves in steps
  at its default quality, which averages four pixels everywhere; `high` in Firefox and WebKit does not, and in
  one step WebKit on Linux skips most pixels. What does not have the shape the animation says is cropped to
  it, as in lottie-web.
- **Memory**: there is one limit, 12 million pixels for the whole page, so 64 MB with the smaller copies the
  rasterizer makes. Beyond it, what is needed last goes first, and animations out of sight before all others.
  If the frames on display alone need more, all their images are decoded smaller, at exact sizes. None is left out.
- **Sharing**: animations with equal images have their pixels once.

Firefox and Safari need the page's main thread for decoding, so there a busy page delays images.

## Size budget (gzip)

Main-thread entry 3 KB, worker 6.4 KB, core 79.5 KB (64 KB without the parser). Modules have their limits next to their names in
`scripts/modules.txt`, about 5% above their size: raise one on purpose, or make two of it. Text without
embedded glyphs loads another 2 KB (`fonts.js`) next to the worker, and files with images
1.5 KB (`images.js`). `pnpm build` prints all of them, also with brotli. `std.json` is not used in the engine: its
exact float tables alone are 33 KB.

## Failure

A trap ends one call, not the instance. The worker marks that animation failed, reports `error`,
and the rest keep playing. If the engine itself is unusable it is instantiated again and the healthy
animations are reloaded.
