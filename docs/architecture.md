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

## Size budget (gzip)

Main-thread entry 3 KB, worker 6 KB, wasm 110 KB. Text without embedded glyphs loads another 2 KB
(`fonts.js`) next to the worker. `std.json` is not used in the engine: its exact
float tables alone are 33 KB.

## Failure

A trap ends one call, not the instance. The worker marks that animation failed, reports `error`,
and the rest keep playing. If the engine itself is unusable it is instantiated again and the healthy
animations are reloaded.
