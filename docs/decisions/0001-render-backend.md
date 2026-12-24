# 0001: Render with our own software rasterizer

Accepted 2026-12-24. The user's choice, made before the comparison was measured; confirmed by the
measurements below.

## Decision

`raster`, the Blood software rasterizer, runs in the worker and turns each `dlist.List` into pixels.
The worker presents them with `putImageData`, limited to the damaged rectangle. This is the only
backend we build and ship.

## Alternatives considered

**B: replay the display list on an OffscreenCanvas 2D context.** No rasterizer in the wasm, but a
JS call or more per op, and output that differs between browsers. By design review, not by running it:

- Solid and gradient fills, both fill rules, clips, layers and alpha mattes map onto the 2D API.
- `HardMix` has no `globalCompositeOperation`. Luma mattes, `ColorMatrix`, `Lut` and `Tritone` have no
  direct equivalent without a filter that takes a matrix or table. `ctx.filter` support in workers was
  not tested in any browser. Filling these gaps would need pixel readback or a second renderer.

**W: WebGPU.** Blood computes coverage along the edges and packs quads; one device draws every canvas.

- About 87% of users have full support and 3% partial, against about 97% for OffscreenCanvas (figures
  supplied with the task: caniuse and gpuweb, December 2026). It would always need a second backend,
  kept visually identical to the first.
- Blends that read the destination need an extra copy and pass; blur and nested layers need passes too.

**C: one shared WebGL2 context.** Not prototyped. It needs the same kind of shaders and passes as W.

## What we know, and how

The spike behind this decision was stopped before it measured anything. Two independent prototypes did so
later: whole-browser CPU per frame, idle subtracted, website files at 1000 px, Chromium 161 with a real AMD
GPU under Vulkan, players taking turns. Every alternative cost more.

| Compared with raster and `putImageData` | Result |
|---|---|
| Display list replayed on a 2D context in the worker, 8 files | slower on all 8: 9.98 ms against 5.73 (geometric mean), though script time all but vanished |
| Our pixels as a WebGL2 texture, 5 and 6 files | slower on all 5, and on 5 of 6 in the other prototype |
| Our pixels as a WebGPU texture, 5 files | slower on all 5 |
| A page of 2x2 or 4x4 smaller canvases | mostly slower |

About 80% of the browser's CPU at 1000 px is upload and compositing, not `raster`. Fewer changed pixels and
fewer frames help there; another way to present the same pixels did not. Not measured: phones, Safari, and
a GPU backend that rasterizes in shaders.

| Fact | Source |
|---|---|
| ThorVG gzip builds: sw 270 KB, gl 272, webgpu 280; lite sw 117, gl 120 | Supplied with the task, not re-measured. In that project a GPU backend saved no bytes |
| Coverage can be shared with a GPU backend | A prototype turning `raster`'s row scanner into four-row strips matched it byte for byte in 3 native tests; removed with the spike |
| Playwright's Chromium 161 uses SwiftShader by default on the devbox | `chrome://gpu`, headless, no flags |
| It uses the AMD iGPU for 2D canvas, compositing and WebGPU when headed under Xvfb with `--ignore-gpu-blocklist --enable-unsafe-webgpu --ozone-platform=x11 --use-angle=vulkan --enable-features=Vulkan,VulkanFromANGLE` | `chrome://gpu` and `requestAdapter()`; it reports WebGPU interop as disabled, so WebGPU presentation there may cost more than on users' devices |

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
- Another way to present pixels beats `putImageData` in a browser that matters. It does dominate the frame on
  large canvases, but textures were slower still (see above).
- `raster` pushes the wasm past its size budget.

Start then by measuring worker, GPU-process and total browser CPU, since a GPU backend moves work out of
the worker's own timers. Load any second backend lazily, so users who do not need it pay no bytes.
