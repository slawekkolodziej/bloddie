# 0001: Render with our own software rasterizer

Accepted 2026-12-24. The user's choice, made before the comparison was measured. The measurements below, redone
on a browser that composites on the GPU, still support it, but by less than the first ones seemed to: replaying
on a 2D context is cheaper for simple files.

## Decision

`raster`, the Blood software rasterizer, runs in the worker and turns each `dlist.List` into pixels.
The worker presents them with `putImageData`, limited to the damaged rectangle. This is the only
backend we build and ship.

## Alternatives considered

**B: replay the display list on an OffscreenCanvas 2D context.** No rasterizer in the wasm, but a
JS call or more per op, and output that differs between browsers. Prototyped for its cost only, see below; by design
review:

- Solid and gradient fills, both fill rules, clips, layers and alpha mattes map onto the 2D API.
- `HardMix` has no `globalCompositeOperation`. Luma mattes, `ColorMatrix`, `Lut` and `Tritone` have no
  direct equivalent without a filter that takes a matrix or table. `ctx.filter` support in workers was
  not tested in any browser. Filling these gaps would need pixel readback or a second renderer.

**W: WebGPU.** Blood computes coverage along the edges and packs quads; one device draws every canvas.

- About 87% of users have full support and 3% partial, against about 97% for OffscreenCanvas (figures
  supplied with the task: caniuse and gpuweb, December 2026). It would always need a second backend,
  kept visually identical to the first.
- Blends that read the destination need an extra copy and pass; blur and nested layers need passes too.

**C: one shared WebGL2 context that rasterizes.** Not prototyped. It needs the same kind of shaders and passes as W.

## What we know, and how

The first measurements ran under Xvfb, where every changed pixel is copied once more on the CPU after the GPU has
drawn it. That made presenting look like 80% of the cost, and every alternative look slower than it is. These are
from `pnpm bench`'s headless mode, which costs what a desktop with a compositor costs (`packages/visual/README.md`):
25 website files at 1000 px, Chromium 161, AMD iGPU, whole-browser milliseconds per frame with an idle page subtracted,
players taking turns, best of three. The alternatives were throwaway prototypes on the page's thread, so
`bloddie page`, which draws there too, is what to compare them with. Single files vary by 0.3 ms or so.

| 23 files that all four draw right | CPU, geometric mean | CPU, mean | CPU, worst file | GPU, mean |
|---|---|---|---|---|
| `raster` and `putImageData` | 1.78 | 1.89 | 3.5 | 0.77 |
| Our pixels as a WebGL2 texture | 1.69 | 1.79 | 3.5 | 0.77 |
| Display list replayed on a 2D context, within the damaged rectangle | 1.56 | 1.89 | 5.5 | 1.55 |
| The same, all of it every frame | 1.61 | 2.20 | 11.5 | 2.46 |

- **WebGL2** costs about as much as `putImageData`: 5% less CPU, within the noise. It adds shaders, a context that can
  be lost, and the browser's limit of 16 contexts per page, and nobody would see a difference.
- **WebGPU**, our pixels as a texture, was slower on 7 of 8 files: 1.92 ms of CPU against 1.32. Chromium composites with
  OpenGL here and WebGPU runs on Vulkan, which may cost it something that it doesn't on other systems.
- **Canvas 2D** saves 12% of the CPU on a typical file and nothing on average: it wins on small, simple files, by up to
  1 ms, and loses on files with many shapes or mattes, up to 4 times. It keeps the GPU busy twice as long. The
  prototype could not draw 2 of the 25 files, because it had no effects.

About half of our CPU time per frame is presenting (0.87 of 1.66 ms), not 80%, and 0.8 ms of that is the price of
showing any change at all, a single pixel included. A repainted `div` costs the same, and most of it is spent in the
browser's GPU process. It is paid once per displayed frame: four canvases that change together cost 1.2 ms, not four
times 0.8. The area comes on top, about 0.5 ms for a million pixels. So skipping frames that change nothing helps
presenting most, and fewer changed pixels help `raster` more than presenting.

The player presents as cheaply as we know how. From a worker it costs no more than from the page. `putImageData` reads the wasm memory
directly. Of the options of the context, `desynchronized` changes nothing, `alpha: false` saves 0.14 ms for a million
pixels and nothing for a tenth of that, `willReadFrequently` costs 0.2 to 0.5 ms more, and handing over an `ImageBitmap`
0.3 to 1.2 ms more. In Safari `willReadFrequently` is [cheaper for small canvases, and much dearer for large ones](../../packages/visual/README.md#in-safari).

Measured on [one iPhone](../../packages/visual/README.md#on-a-phone) and in [Safari on one Mac](../../packages/visual/README.md#in-safari) only as
frame rate and script time. Not measured: what presenting costs there, Windows, battery use, and a GPU backend that rasterizes in shaders.

| Fact | Source |
|---|---|
| ThorVG gzip builds: sw 270 KB, gl 272, webgpu 280; lite sw 117, gl 120 | Supplied with the task, not re-measured. In that project a GPU backend saved no bytes |
| Coverage can be shared with a GPU backend | A prototype turning `raster`'s row scanner into four-row strips matched it byte for byte in 3 native tests; removed with the spike |
| Playwright's Chromium 161 uses SwiftShader by default on the devbox | `chrome://gpu`, headless, no flags |
| It uses the AMD iGPU for 2D canvas, compositing and WebGL without a display with `--ignore-gpu-blocklist --enable-gpu --use-gl=angle --use-angle=gl-egl`, and for WebGPU with `--enable-unsafe-webgpu --enable-features=Vulkan` on top | `chrome://gpu` and `requestAdapter()` |

## Consequences

- One renderer: the same pixels in every browser, and golden tests that run without one.
- Every Lottie feature is ours to implement, and the rasterizer counts against every user's wasm size.
- Cost grows with changed pixels, on the CPU. Damage rectangles, the device-pixel budget per canvas and
  skipping unchanged frames carry the weight on large canvases.
- `dlist` stays the seam. It is resolved, device-space data with no knowledge of `raster`, so another
  backend can replay it without touching `parse` or `eval`. Keep raster-specific details out of it.

## Revisit when

- Large canvases miss the frame budget on real low-end devices, with damage tracking and the pixel
  budget in place.
- Another way to present pixels clearly beats `putImageData` in a browser that matters.
- Small, simple files matter more than the rest: replaying them on a 2D context takes less CPU (see above).
- `raster` pushes the wasm past its size budget.

Start then by measuring worker, GPU-process and total browser CPU, since a GPU backend moves work out of
the worker's own timers. Load any second backend lazily, so users who do not need it pay no bytes.
