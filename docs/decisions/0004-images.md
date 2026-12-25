# 0004: Images become AVIF, or WebP without loss, when a page is built

Decided 2026-12-25. Of the websites' files with images, most of what a visitor downloads are PNGs that no image tool has ever seen.

## Decision

- **PNG and JPEG images get smaller in the build**, inside the JSON, in the `.lottie` or next to the file, before anything else happens to it. So
  CSS, compiled files, the engine and first pictures all have the same ones.
- **WebP without loss where that is at most 1.25 times as large as AVIF**, else **AVIF of quality 75** with full color (4:4:4). An image stays if that
  saves less than a tenth.
- **`sharp` does it, if the project has it**; Astro brings it. Without it images stay, and the build says once what it would save.
- **An option for the quality, `'lossless'` and `false`.**
- Image sizes in pixels stay, see below.

## Why AVIF

863 images of websites, 26.1 MB, as they are in the files. SSIM is of squares of 8 pixels, on black and on white, each by the worst of brightness and
the two colors: the mean of an image, and its worst 1% of squares.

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
- **Transparency is not without loss in AVIF**, as `sharp` has no setting for it, but nearly. Of 601 images that become AVIF, the worst square of 8 pixels is off
  by 2.9 of 255 on average, and the worst pixel by 21. In color, seen on black or white, the worst square is off by 15.5; with WebP 90, which keeps transparency exactly, by 58.
- What lossy formats are bad at, flat colors, text and lines, is what WebP without loss is good at, so most of those end there.
- Chromium, Firefox and WebKit all recognize AVIF in a blob without a type, as the players have them. Every browser with
  what the player needs reads it. Not tried in a real Safari.

## What it looks like

Five frames of each file at 900 px, drawn by the engine with the images from before and after, and compared as `pnpm visual` does. No frame would fail there, whose
limit is a score of 1:

| | Files | Images | Worst score |
|---|---|---|---|
| Websites, in Chromium, Firefox and WebKit | 87 | 39.9 -> 11.2 MB | 0.03 |
| Websites, holdout, in Chromium | 28 | 8.9 -> 2.1 MB | 0.03 |
| All others, in Chromium | 86 | 45.1 -> 8.7 MB | 0.77, the next 0.03 |

The 0.77 is not from the images: that file has more of them than the player's memory limit allows, so which are drawn from smaller copies depends on the order in
which they are decoded. It differs as much between two runs with the original.

## What it brings

`packages/vite/test/page-cost.ts`, 1.6 Mbit/s, 150 ms and a slow device, median of 7:

| | Page | Until it plays |
|---|---|---|
| Compiled, images 167 -> 28 KB | 207 -> 95 KB | 1.48 -> 0.98 s |
| Compiled, images 480 -> 112 KB | 479 -> 190 KB | 2.95 -> 1.80 s |
| Engine, images 764 -> 114 KB | 867 -> 213 KB | 4.56 -> 1.78 s |

The first two also get a first picture at 0.5 s, because their images now fit into one.

An image takes half a second on average, once: it is in the cache by its content, the setting and the version of `sharp`. The worst file, 4.8 MB with images of 20
million pixels, takes 45 s. Three are encoded at the same time, which needs up to 2.5 GB with such images; all at once needed 4.5.

## What stays as it is

PNGs that move, 16 bits, CMYK, colors other than sRGB, and JPEGs that are turned by their EXIF data. The corpus has none of them. WebP, AVIF,
GIF and SVG are never touched. Nor are images next to a file that the engine plays, as only the file itself is part of the build there.

## Sizes in pixels, not done

2,216 images of websites, 49.2 MB, against the most that is ever shown of them at full width and `maxPixelRatio` 2:

| Larger than ever shown, per side | Images | Files | MB of them | All of them after compression, 22.0 MB, would be |
|---|---|---|---|---|
| at all | 324 | 65 | 26.8 | 14.4 |
| over 1.5 times | 207 | 44 | 19.7 | 15.4 |
| over 2 times | 120 | 28 | 10.1 | 17.6 |

The last column is with WebP 90. It is worth it for few files, but much for those, and saves memory while they play. A rule needs the size of
an asset to be apart from that of its image in the engine, which crops to it now, and has to know every place that shows an image.
