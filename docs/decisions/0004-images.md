# 0004: Images become AVIF, or WebP without loss, when a page is built

Decided 2026-12-25. Of the websites' files with images, most of what a visitor downloads are PNGs that no image tool has ever seen.

## Decision

- **PNG and JPEG images get smaller in the build**, inside the JSON, in the `.lottie` or next to the file, before anything else happens to it. So
  CSS, compiled files, the engine and first pictures all have the same ones.
- **WebP without loss where that is at most 1.25 times as large as AVIF**, else **AVIF of quality 80** with full color (4:4:4). An image stays if that
  saves less than a tenth.
- **Codecs that come with the plugin as wasm do it**, those of [jSquash](https://github.com/jamsinclair/jSquash), in threads. There is nothing to install, so it is on by itself.
- **An option for the quality, `'lossless'` and `false`.**
- Image sizes in pixels stay, see below.

## Why AVIF

863 images of websites, 26.1 MB, as they are in the files. SSIM is measured in squares of 8 pixels, on black and on white. Each square has three values, one for brightness and two
for color, and the worst one counts. The table has the mean of an image, and its worst 1% of squares.

| | MB | SSIM, median | worst squares, median | worst squares, lowest tenth |
|---|---|---|---|---|
| WebP without loss | 18.4 | 1 | 1 | 1 |
| WebP 80, or without loss | 8.3 | 0.930 | 0.67 | 0.51 |
| WebP 90, or without loss | 10.5 | 0.956 | 0.74 | 0.63 |
| AVIF 60, or without loss | 6.9 | 0.969 | 0.81 | 0.71 |
| **AVIF 75, or without loss** | **8.8** | **0.983** | **0.89** | **0.82** |

- At the same SSIM as WebP 80 or 90, AVIF takes 0.5 to 0.6 of the bytes. WebP keeps color at half the size, which shows at the edges between colors: a
  red circle next to nothing is off by up to 68 of 255 there, and by 16 in AVIF 75.
- AVIF 60 would be a fifth smaller, but smooths skin and fabric visibly when enlarged.
- **Transparency is not without loss in AVIF**, but nearly: in the median image that becomes AVIF the worst square of 8 pixels is off by 0.8 of 255, and in the worst
  of 483 by 3.1. At 100 it would lose nothing, for a tenth more bytes.
- What lossy formats are bad at, flat colors, text and lines, is what WebP without loss is good at, so most of those end there.
- Chromium, Firefox and WebKit all recognize AVIF in a blob without a type, as the players have them. Every browser with
  what the player needs reads it. Not tried in a real Safari.

The table is of `sharp`, which was the first version, at effort 4. AVIF 80 of the codecs that came after it, see the next part, looks the same: 0.983 in the median,
0.91 for its worst squares, and 0.82 for those of the lowest tenth.

## Why not sharp

It had to be installed, most projects would never have had it, and it took 3.3 GB and minutes for a site with many images. On one thread, with
the same rule for WebP or AVIF:

| | 48 PNGs | Time | 32 images of the two largest files | Time | Most memory |
|---|---|---|---|---|---|
| `sharp`, 75, effort 4 | 1,692 KB | 85 s | 2,295 KB | 142 s | 1,859 MB |
| `sharp`, 75, effort 2 | 1,702 KB | 24 s | 2,368 KB | 42 s | 1,866 MB |
| `wasm-vips`, 75, effort 2 | 1,722 KB | 43 s | 2,376 KB | 82 s | 1,681 MB |
| **jSquash**, 75, speed 8 | 1,827 KB | 32 s | 2,363 KB | 49 s | 888 MB |

- **Its AVIF encoder is older**, libaom 3.7, and loses a little more at the same number: 80 looks like 75 of `sharp` and takes about 15% more bytes. Speed 6
  takes four times as long for 6% less, and 9 makes much larger files.
- `wasm-vips` has the newest libaom, but is twice as slow, 8.6 MB large, and partly under the LGPL.
- **SVT-AV1** would be faster. Nobody maintains a build of it for wasm.

It adds 4.2 MB to the plugin, 1.4 packed, nearly all of it libaom. The licenses are next to the wasm.

## Memory

A wasm memory never shrinks, and an encoder needs 46 MB for a million pixels, besides 12 for the pixels. So:

- We estimate the memory for each image. All images that run at the same time may take 700 MB together. An image that needs more runs alone. At most four run at a time: eight were
  not faster, but took more.
- A thread ends after an image of a million pixels or more, and with the last one.
- Images over 10 million pixels keep only half the size for colors, which takes a third less. Those over 24 million stay as they are.
- Most images need only one of the two codecs: PNGs with many bytes for a pixel try AVIF first, and all others WebP.

## What it looks like

Five frames of each file at 900 px, drawn by the engine with the images from before and after, and compared as `pnpm visual` does. No frame would fail there, whose
limit is a score of 1:

| | Files | Images | Worst score |
|---|---|---|---|
| Websites, in Chromium, Firefox and WebKit | 87 | 39.9 -> 12.6 MB | 0.02 |
| Websites, holdout, in Chromium | 28 | 8.9 -> 2.6 MB | 0.01 |
| All others, in Chromium | 86 | 45.1 -> 10.0 MB | 0.92, the next 0.02 |

The 0.92 is not from the images: that file has more of them than the player's memory limit allows, so which are drawn from smaller copies depends on the order in
which they are decoded. It differs as much between two runs with the original.

AVIF takes a little longer to decode: 45 instead of 30 ms for an image of 11 million pixels in Firefox. On a busy machine one file had its first frame that much later.

## What it brings

`packages/vite/test/page-cost.ts`, 1.6 Mbit/s, 150 ms and a slow device, median of 7:

| | Page | Until it plays |
|---|---|---|
| Compiled, images 167 -> 37 KB | 210 -> 80 KB | 1.52 -> 0.98 s |
| Compiled, images 480 -> 148 KB | 482 -> 204 KB | 3.04 -> 1.83 s |
| Engine, images 764 -> 169 KB | 871 -> 273 KB | 4.62 -> 2.07 s |

What it costs a build, once: every image is in the cache by its content, the setting, and the version of the codecs and rules. Repeated builds have the same bytes.

| | Without | With images | With them from the cache |
|---|---|---|---|
| The 50 websites' files with the most images, 38.5 MB, each on its page | 24 s, 2.1 GB | 48 s, 2.9 GB | 6 s, 2.6 GB |
| The same on two cores | 76 s, 1.5 GB | 114 s, 2.3 GB | |
| The worst file, 4.8 MB with images of up to 20 million pixels | | 15 s, 1.0 GB | |

## What stays as it is

PNGs that move, 16 bits, CMYK, colors other than sRGB, JPEGs that are turned by their EXIF data, and more than 24 million pixels. Of 2,951 images in the corpus 49 have
other colors, and three are too large: 32 million pixels, 3.2 MB together, of which AVIF would leave 0.2. They would need 1.3 GB each. WebP, AVIF,
GIF and SVG are never touched. Nor are images next to a file that the engine plays, as only the file itself is part of the build there.

## Sizes in pixels, not done

2,216 images of websites, 49.2 MB, against the most that is ever shown of them at full width and `maxPixelRatio` 2:

| Larger than ever shown, per side | Images | Files | MB of them | All of them after compression, 22.0 MB, would be |
|---|---|---|---|---|
| at all | 324 | 65 | 26.8 | 14.4 |
| over 1.5 times | 207 | 44 | 19.7 | 15.4 |
| over 2 times | 120 | 28 | 10.1 | 17.6 |

The last column is with WebP 90. It is worth it for few files, but much for those, and saves memory while they play. For such a rule, the engine would have to keep two sizes: the
size of an asset, and the size of its image. Now it crops the image to the size of the asset. The rule would also have to know every place that shows an image.

**Compiled files, 2026-12-28.** The compiler now records the largest drawn sides. We keep the original resolution in the file.
A page can enlarge a canvas or use `cover`, so the size of the animation gives no safe upper bound.
The [worker](../architecture.md#compiled-files) halves the bitmap for the actual canvas. Copies share that work while it runs.
Sharing the resulting raster pixels would also require moving them between independent Wasm handles on each draw.
