# 0011: Layers under a wide blur are not drawn small

Decided 2026-12-27: not built. It makes files with wide blurs a lot faster, but every version made some files without blurs slower.

It began with one animation at the top of a website, `media6degrees.com-home-hero`. It took 20 ms a frame on a Mac at 1576x1251. It has large images behind moving mattes, and glows with a blur of 80 pixels.

We set these conditions:

- No file gets measurably slower. Up to 2% in a single file is fine if the sum gets faster.
- The core grows by at most 180 bytes (gzip), the module `fx` by about 2 KB.
- No verdict of `pnpm visual` gets worse.

## The idea

A wide blur halves its layer several times before it blurs. So the engine can draw that layer at a half or a quarter of its size from the start. It uses the same grid as the halving.

One factor multiplies all points, bounds, paints, images and effect sizes. An earlier version copied the list of drawing operations instead, and took 3.6 KB in `fx`.

## What it brings

The times are the shortest of several runs, with both versions in turns. "Before" is main at `12ac069`.

| ms a frame | Before | Small | |
|---|---|---|---|
| The first file, native, 1576x1251 | 11.9 | 7.3 | -38% |
| The first file, compiled, in Chromium | 24.1 | 16.8 | -30% |
| 112 open website files with a blur, 400 px | 0.236 | 0.225 | -4.6% |
| The same files, 2 megapixels | 3.191 | 2.603 | -18.4% |
| 2,834 open website files, 400 px, wasm | 0.3430 | 0.3425 | -0.1% |
| The same files, 1440 px, wasm, on a busy machine | 2.331 | 2.321 | -0.5% |

The first four rows are from versions before the last changes to the blend loop below. The wasm runs leave out images.

The picture stays the same to the eye:

- No verdict changed, in 314 open files with a blur and 92 of the hold-out.
- Pixels differ by at most 8 of 255. One file with Roughen Edges differs by 15, in 0.04% of its pixels.

## Why not

The rare blend modes, such as Darken and Overlay, share one loop (`mix_row`). The new code doesn't touch this loop. But the compiler then builds it, and the function around it, in another way. Files that
use it got slower or faster by more than 10%. We tried to fix that in the loop itself:

| Version | Core, bytes | `andrewcussens.com`, Darken | `bca.co.id`, Normal | `aljeel.ly`, Overlay |
|---|---|---|---|---|
| Loop compiled for speed | +134 | +8 to +29% | +9 to +20% | +4 to +6% |
| Loop also in a function of its own | +137 | +10 to +18% | +9 to +18% | +3 to +6% |
| Also four equal pixels in one step | +241 | -24 to -20% | -1 to +6% | +12 to +14% |
| Also a faster conversion to floats | +221 | -20% | +6% | +15% |
| The same, compiled for size | +210 | -21% | +2% | +17% |

The times are for 1440 px, against main, from one to four runs, and without the images in the files. At 400 px the last three versions take 19 to 29% longer in `aljeel.ly`. These three are also over the limit for the core.

The other costs were no problem: `fx` grew by 1.3 KB, and compiled players with effects by 1.6 KB.

## What else was looked at

A probe on 1,060 open website files shows how much drawing time each idea could save at most. The ideas overlap, so you can't add them up.

| Idea | 400 px | 2 megapixels |
|---|---|---|
| Draw small what a wide blur covers | 1.1% | 3.6% |
| Keep the blurred picture while it is still | 0.3% | 1.3% |
| Keep still content under a still matte | 2.8% | 3.3% |
| Keep still shadows and other effects | 1.2% | 2.4% |
| Keep precompositions that are still or only move | 5.7% | 5.4% |
| Keep precompositions that also scale | 6.0% | 3.4% |

- **Keeping pictures** is out. Ten files have 42 to 81% of the gain from still content. Each kept picture takes memory and needs rules for when it is out of date.
- **Cutting layers by their matte while they are drawn** is out. A prototype saved 3.4% at 400 px and 7.8% at 2 megapixels in 759 files with mattes and no blur. It took 696 bytes in the core.
- **Both prototypes together** brought the first file from 11.8 to 6.3 ms. In 871 files with a matte or a blur they saved 4.4% at 400 px and 11.8% at 2 megapixels.
- **Combining several glows while they are small** was not built. It could save about 30% in the first file. But one group there also holds an image without a blur.
- **Doing it in the build** was not measured. The build doesn't know the size of the canvas.

## If you try it again

- Compare the machine code of `blend_row` and `mix_row` with main first. If they are the same, these files can't get slower through them.
- Keep the factor out of `Edges`. A new field there moves all fields after it. The 4 free bytes after `depth` in `Scratch` move nothing.
- A small layer must book about twice the work of its full size. Otherwise the picture of what is still is no longer kept, and some files get slower.
- Keep outlines and chokes at full size. They were off by up to 36 of 255.
- Halve a layer with several shapes only once. Otherwise the background shows through where shapes touch, by up to 22 of 255.
- Let effects after the blur run at full size. Then the picture doesn't change when you switch one on.
