# 0009: Fill on the GPU, find edges on the CPU

Decided 2026-12-26: not in the first release. The prototype stays on its branch, and nothing of it is in the player.

Can large animations cost less if `raster` only works out the edges of shapes, and WebGL2 fills, blends and shows them?

**Yes, for large canvases. No, for all others.** [Below](#revisit-when) is what has to be known before we take it up again.

## In short

- **Size decides.** At 400 px the hybrid costs more CPU than our pixels. At 1200 px it saves 15% on website files, and 44% on Rive files. At 2000 px it saves a third and a half, and at 4K more than half on both.
- **Gradients and blend modes gain most.** Two such Rive files need about half the CPU from 1000 px on.
- **It draws the same picture.** All 194 website files that it can draw differ from `raster` by at most 6 of 255, and 178 of them by at most 2.
- **It can't draw everything yet.** 45% of our website files need images or effects, which the prototype doesn't have.
- **It is small:** 9 KB gzip, only for pages that need it. Start-up takes no longer than now.
- **It doesn't suit many canvases.** Chromium keeps only 4 WebGL contexts in a worker. One shared context for all canvases costs as much as our pixels, or twice as much.
- **The GPU driver failed once** during the measurements. See [Risks](#risks).

## How it works

`blood/raster/strips.blood` reads the same display list as `raster`, and uses the same code to find edges. It writes two kinds of output:

- **Tiles** of 4 x 4 pixels along the edges, with how much of each pixel the shape covers. Clips are already part of that.
- **Boxes** for the insides, which need no data for each pixel.

`packages/gpu/card.ts` copies both to WebGL2 and draws them in order. Its shaders work out colors, gradients, layers with opacity, mattes and blend modes.

Two savings of `raster` work here too. The canvas keeps its last picture, so only the parts that change are drawn. What lies still behind them is kept as a texture.

| | Where |
|---|---|
| Timing, shapes, edges, clips | CPU |
| Solid colors, gradients, layers, alpha and luma mattes, all blend modes | GPU |
| Images, glyphs, effects, blurs | Not in the prototype |

Of 352 website files that we may look at, the hybrid draws 194. 134 need images, 41 need effects, and 17 of these need both. Images are pictures to copy to the GPU once, so they are little work. Effects and blurs should stay on the CPU.

**A file that needs both** can't switch: a canvas that has WebGL can't show our pixels directly. The worker would let `raster` draw the frame and copy it to the GPU as one texture. [We measured that before](0001-render-backend.md#what-we-know-and-how): it costs as much as `putImageData`.

## What a frame costs

The CPU of the whole browser + the GPU, in ms for each frame that was shown. An idle page is subtracted. In brackets: the slowest file, in frames per second. Chromium 161 without a display, AMD iGPU, players taking turns, best of three.

| Files, longer side | Our pixels | Hybrid | Our 2D canvas player | Rive canvas | Rive webgl2 |
|---|---|---|---|---|---|
| 10 website files, 400 px | 2.0 + 0.7 (60) | 2.2 + 0.9 (60) | 3.3 + 1.9 (60) | | |
| 1000 px | 2.7 + 1.6 (60) | 2.5 + 1.8 (60) | 3.4 + 4.7 (47) | | |
| 1200 px | 4.3 + 1.6 (60) | 3.7 + 1.9 (60) | 5.2 + 6.6 (27) | | |
| 2000 px | 7.5 + 3.2 (51) | 4.7 + 3.6 (60) | 4.6 + 14.0 (14) | | |
| 4K | 26.4 + 8.0 (25) | 11.9 + 8.3 (40) | 25.5 + 45.3 (3) | | |
| 5 Rive files, 400 px | 2.6 + 1.0 (60) | 2.4 + 1.2 (60) | 2.1 + 1.7 | 2.8 + 1.7 | 2.7 + 1.6 |
| 1000 px | 8.5 + 2.2 (56) | 5.9 + 2.7 (60) | 4.0 + 4.9 (60) | 4.8 + 4.4 (60) | 4.3 + 4.9 (60) |
| 1200 px | 12.7 + 2.6 (42) | 6.6 + 3.4 (60) | 4.9 + 6.6 (60) | 5.7 + 5.7 (60) | 5.9 + 6.8 (60) |
| 2000 px | 17.5 + 4.9 (34) | 7.7 + 6.7 (60) | 4.0 + 12.1 (54) | 5.0 + 11.0 (47) | 4.7 + 12.9 (45) |
| 4K | 66.5 + 10.8 (10) | 22.2 + 14.8 (37) | 9.1 + 39.8 (12) | 12.4 + 31.2 (16) | 11.3 + 38.4 (14) |

- "4K" is 8.3 million pixels, the most that the player draws.
- Compare within a row, not between rows. The machine was busy with other work, and the rows ran at different times. We ran 1200 px and 4K twice. The mean CPU times were up to twice as high in the second run, but the hybrid's share of our pixels' time moved by 0.08 at most.
- In the row for Rive files at 400 px we took the 2D canvas and Rive to show 60 frames, without counting them.
- The hybrid uses more GPU time than our pixels, but much less than the others at large sizes. They redraw more and draw edges with several samples for each pixel.
- **On the CPU alone, our 2D canvas player and Rive win.** Our 2D canvas player exists already, for compiled files. It fails on files with many layers: one website file reaches 3 frames per second at 4K.
- The page's own thread does nothing in our players (0.02 to 0.08 ms). Rive takes 0.8 to 2.2 ms of it.

### Where it starts to pay

The hybrid's CPU as a share of what our pixels take, geometric mean:

| Longer side | 400 px | 1000 px | 1200 px | 2000 px | 4K |
|---|---|---|---|---|---|
| Website files | 1.13 | 0.91 | 0.85 | 0.65 | 0.42 |
| Rive files | 0.99 | 0.76 | 0.56 | 0.49 | 0.35 |

For website files, the hybrid starts to save CPU somewhere between 400 and 1000 px. With the GPU's time added, both cost the same at 1000 px (0.99). A saving of a third or more needs about 2000 px, or many gradients and blend modes.

### Drawing only what changes

It still pays. We let the hybrid draw all of each frame instead, in six files at 2000 px. One file took 3.2 times the CPU and GPU time, and one took a third more CPU. The other four stayed within 13%, because most of their picture changes anyway.

### Why small canvases gain nothing

This is where `raster` spends its time, on average for 35 website files:

| Longer side | Timing | Finding edges | Pixels on edges | Insides | Layers and handing over |
|---|---|---|---|---|---|
| 400 px | 24% | 33% | 12% | 9% | 22% |
| 1200 px | 15% | 32% | 10% | 18% | 25% |
| 4K | 14% | 13% | 10% | 12% | 51% |

The first two stay on the CPU. They are half of the work at 1200 px, and a quarter at 4K. Showing a WebGL2 frame costs the browser about as much as showing our pixels.

### Memory

| At 4K, mean | Our pixels | Hybrid | Our 2D canvas player | Rive canvas | Rive webgl2 |
|---|---|---|---|---|---|
| Website files: main memory + GPU memory, MB | 117 + 194 | 19 + 169 | 17 + 2,379 | | |
| Rive files | 95 + 186 | 21 + 238 | 21 + 2,520 | 41 + 1,067 | 44 + 526 |

### Start-up

| Until the first picture is finished, median of 7 | 400 px | 1200 px | 2048 px |
|---|---|---|---|
| Our pixels, new browser | 19 ms | 27 to 48 ms | 59 ms |
| Hybrid, new browser | 20 ms | 25 to 41 ms | 47 ms |

The context and its shaders are 10 to 13 ms of that, and 3 to 6 ms when the browser has seen them before.

### Many canvases

Chromium allows 16 WebGL contexts on a page, 8 on Android, but [only 4 in a worker](https://chromium.googlesource.com/chromium/src/+/HEAD/content/renderer/webgraphicscontext3d_provider_impl.cc). With a fifth canvas, the oldest loses its picture. So all canvases would have to share one context, and get their pictures as an `ImageBitmap`.

| CPU + GPU, ms for each frame | Our pixels | One shared context |
|---|---|---|
| 4 times Gears, 600 px | 4.9 + 3.3 | 3.9 + 3.3 |
| 16 times Gears, 300 px | 10.5 + 3.9 | 10.1 + 3.8 |
| 40 times Gears, 200 px | 14.1 + 4.8 | 18.2 + 5.2 |
| 4 times `brave.com`, 566 px | 4.8 + 2.2 | 8.5 + 4.3 |
| 16 times `brave.com`, 296 px | 21.0 + 3.0 | 43.3 + 8.9 |

A shared context keeps no picture between frames. So each frame is drawn whole, and what lies still is no longer free. Give a context only to the few largest canvases, and keep our pixels for the rest.

## Is it the same picture?

- We compared 194 website files with `raster`, pixel by pixel, at 400 px. The largest difference is 1 in 89 files, 2 in 178, and 6 in the worst.
- `packages/visual` judged the same 194 files. Every verdict is the same as for `raster`.
- 11 of 12 Rive files differ by at most 4. The twelfth, Flying car, stacks three layers of soft light. There 1% of the pixels differ by more than 2, and by at most 8.

## Risks

- **The GPU driver failed once.** On 2026-12-26 at 22:12 a shader read memory that was gone, the kernel reset the GPU, and the browser's GPU process ended. The hybrid was most likely drawing at that moment. It is the only such failure in two days, and 18 more rounds with the same file didn't repeat it. WebGL must not let a page cause this, so the driver or the browser is the likely cause. We haven't proven that. `putImageData` runs no shaders of ours.
- **A context can get lost.** We tested it: after the browser gives it back, a new `Card` draws the same picture within 4 ms. Until then the canvas is empty.
- **Two renderers have to stay the same.** Each new feature needs both, or a file falls back to `raster`.

## What it would take

| Part | Size |
|---|---|
| `strips.blood`, as a module on demand | 5.8 KB gzip |
| `card.ts` with its shaders, minified | 3.2 KB gzip |

To do it properly, add:

1. Images and glyphs as textures.
2. The way back: frames from `raster` as one texture, for files with effects and for lost contexts.
3. The choice for each canvas: by its size, only for the few largest, and only where WebGL2 runs on a real GPU.
4. Golden tests against `raster`, in a browser with a GPU.
5. A limit for the tiles and boxes of one frame. The prototype gives up when they don't fit.

We didn't try WebGPU. It was [slower than `putImageData` here](0001-render-backend.md#what-we-know-and-how), and it would still need a second way for browsers without it.

## Cheap wins for `raster`

We found none that is worth its bytes.

| Tried | Result |
|---|---|
| **Draw in bands of 1 MB**, so the rows stay in the processor's cache | At 4K, 12% less time for website files, 19% for compiled Rive files and 25% for `.riv` files. Below 4K, no gain that we can tell from noise. All pixels are the same |
| Blend four pixels at once, for overlay and soft light | No gain: 13.2 to 13.8, 11.0 to 10.3 and 6.2 to 6.5 ms. The loop of today remembers its last answer, and that is as good |

**We left bands out.** They cost 115 to 157 bytes gzip in every file that has the rasterizer, and we don't know how common canvases of 4K are. They stay on the branch `feat/bands`, with tests. This is their time as a share of today's,
geometric mean for 35 website files (33 at 400 px, 34 at 3840 px), and 12 Rive files in both forms:

| Longer side | 400 px | 1200 px | 2000 px | 3840 px |
|---|---|---|---|---|
| Website files | 0.99 | 1.00 | 0.97 | 0.88 |
| Compiled Rive files | 1.01 | 1.02 | 1.00 | 0.81 |
| `.riv` files | 1.01 | 1.00 | 0.98 | 0.75 |

At 400 px no picture is large enough to be cut, so what differs there is noise. Bands of 2 and 4 MB did about the same. Files with effects can't use bands, because effects read other rows. If the hybrid
is taken up again, compare it with bands first: they close part of the gap at 4K without a second renderer.

## Not measured

- **Safari and iPhones.** Nothing here says what they gain. `packages/gpu/phone` is a page for that. Open it, press Start, wait for about four minutes and copy the results. It compares our pixels with the hybrid in five files at three sizes, and with 4 and 12 canvases. It shows whether WebGL2 works in a worker, start-up, frames per second, script time, and a frame with all of its GPU work.
- **Energy.** The processor's counters can only be read as root. The GPU's sensor also counts everybody else's work. For a power meter, open the page above with `?hold=card` and with `?hold=put`: each plays one file for ten minutes.
- **Windows, Android, and GPUs of other makers.**
- **How often websites show canvases of 2000 px or more.** The whole decision hangs on this.

## Decision

The hybrid is not in the first release. The player already lowers the resolution when a large canvas is too slow. So the hybrid would make large canvases sharper there, not smoother.

`raster` stays as it is, too. Drawing in bands [gains nothing below 4K](#cheap-wins-for-raster).

## Revisit when

All of these are known, and speak for it:

1. **Safari on a Mac:** WebGL2 works in a worker there, and the hybrid saves a third of the time or more at 2000 px.
2. **iPhone:** the same.
3. **How often canvases are that large.** If websites rarely show 2000 px or more, the hybrid isn't worth a second renderer.
4. **The GPU reset of 22:12:** what caused it, or many hours of the hybrid without another one.

Then build it as a module on demand, for the largest canvases only.

## To repeat it

The prototype is on the branch `try/gpu-fill`, in `packages/gpu`. Build with `packages/gpu/build.sh DIR`, then run `run.sh`, `many.sh`, `start.ts`, `check.ts` or `levels.ts`. Set `CARD_WASM=DIR` and run `pnpm visual --card` for the judges.
