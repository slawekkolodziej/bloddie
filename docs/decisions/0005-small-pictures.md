# 0005: First pictures have small images in them

Decided 2026-12-25. The picture of the first frame that a page shows until the animation plays was refused where its images are more than 30 KB: it would have been as
slow as the animation. Those are the pages that wait longest, 1.8 to 14 seconds on a slow phone.

## Decision

- **Such a picture stays an SVG, with small images in it**: 320 pixels for the whole width of the picture, less for an image that covers less of it, as AVIF
  of quality 35 or WebP without loss, whichever is smaller.
- They are made of the originals, by the codecs that the plugin has anyway. WebP can now be read for that, too.
- Up to 30 KB, images are in the picture as they are in the animation.
- All else is as for any picture: which frame, fit, background, the limits, `still`, and that the page draws it without a script. With `images: false` or
  `'lossless'` there is none, as whoever says that wants no worse images.

## Why not the whole frame as one image

As AVIF of 320 pixels and quality 35 it would be 4.4 KB in the median instead of 6.8. But all edges and letters would be blurred, which is what one sees jump when
the animation takes over; it would need the pixels of the engine in the build, and a file next to the SVG in every adapter.

## What it brings

Of 497 files of websites, 84 have more than 30 KB of images in the frame that shows first. 78 of them have a picture now, 19 of those in the holdout.

| KB gzip | Smallest | p25 | p50 | p75 | p90 | Largest |
|---|---|---|---|---|---|---|
| Pictures with small images | 1.8 | 4.9 | 6.8 | 9.9 | 12.5 | 29.0 |

The rest: two have colors that the codecs cannot read, one an image of 31 million pixels, two shapes of over 40 KB, and one is damaged.

`packages/vite/test/page-cost.ts`, 1.6 Mbit/s, 150 ms and a slow device, median of 7, in seconds:

| | Picture | Seen | Compiled file plays | Engine plays |
|---|---|---|---|---|
| Images 148 KB | 2.0 KB | 0.39 | 2.04 | 2.32 |
| Images 169 KB | 5.9 KB | 0.42 | 1.73 | 2.14 |
| Images 200 KB | 5.8 KB | 0.42 | 1.87 | 2.39 |
| Images 194 KB | 12.5 KB | 0.48 | 1.93 | 2.62 |

Before, there was nothing to see until it played. That comes later only by the bytes of the picture, 10 to 60 ms.

## Threads that share wasm

Each thread of the encoder used to read and compile its codecs by itself. In 3 of 36 cold builds Node 24.19 crashed: V8 keeps one copy of the code of equal
modules, and frees it twice when the last thread that has it ends while another one starts. Now the main thread compiles each codec
once, keeps it, and hands it to the threads. 40 builds under a debugger, where 2 of 20 had crashed before, went through.
