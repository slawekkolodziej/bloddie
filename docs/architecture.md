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
| `eval` | `Comp` + frame + view matrix | `dlist.List` |
| `dlist` | | the display list contract |
| `raster` | `dlist.List` | straight RGBA8, plus the damaged rectangle |
| `playback` | clock ticks, commands | current frame, events |
| `engine` | the C ABI in [abi.md](abi.md) | calls into all of the above; the only package with FFI |
| `cli` | a file and a frame | PNG, timings; developer tool, never shipped |

Dependencies only point down: `geom <- dlist <- raster`, `model <- parse`, `{geom, dlist, model} <- eval`,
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
- **To add a module**: a line there, a bit in `blood/dlist/modules.blood`, a rule in `eval.needs`, and
  its URL in `load.ts`. Under about 2 KB it is not worth the request.
- **Gates, not lazy loading.** The core checks a mask before it calls into a module. Loading at the first
  call would have to be synchronous, which stalls every animation on the page, and a failed download would
  leave a call half done.
- A download that fails leaves features out of the animations that wanted them, with one warning. The next
  animation tries again.

## Images

A file says how large an image is, which is often many times what the canvas shows. So the worker
(`images.ts`) asks the engine which images a frame has and how many device pixels each covers, and decodes
just that:

- **When**: the first frame waits for its own images and no others. After that images are decoded a second
  before they are seen. If one is late, the clock stands still instead of drawing a frame without it.
- **Size**: the largest it gets on the canvas in the frames known so far, never more than the file has.
  When the canvas grows, the old version stays until the sharper one is there; smaller ones wait 5 seconds.
- **Quality**: `createImageBitmap` shrinks with all pixels taken into account in Chromium and Firefox. A test
  picture tells browsers that skip some, which halve step by step instead.
- **Memory**: 12 million pixels for the whole page, so 64 MB with the smaller copies the rasterizer makes. Beyond
  it, what is needed last goes first, and off-screen animations before all others. Only images of the frame
  on display may exceed it, and those are made smaller if together they are too large. The files stay in memory.
- **Sharing**: animations of the same file or image address share pixels in the engine.

Firefox and Safari need the page's main thread for decoding, so there a busy page delays images.

## Size budget (gzip)

Main-thread entry 3 KB, worker 6 KB, core 110 KB, each module 30 KB: one that outgrows this should be
two. Text without embedded glyphs loads another 2 KB (`fonts.js`) next to the worker, and files with images
4 KB (`images.js`). `pnpm build` prints all of them, also with brotli. `std.json` is not used in the engine: its exact
float tables alone are 33 KB.

## Failure

A trap ends one call, not the instance. The worker marks that animation failed, reports `error`,
and the rest keep playing. If the engine itself is unusable it is instantiated again and the healthy
animations are reloaded.
