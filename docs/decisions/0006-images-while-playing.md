# 0006: Compiled files play before all of their images are there

Decided 2026-12-25. A compiled file used to begin once all of it was there, while most of its images are for later. The engine always waited only for those of its
first frame, but loads four times as much before that.

## Decision

- **A compiled file has its images last, in the order in which they are needed**, and says from which frame on that is. The compiler finds out with the player itself,
  at every whole frame and at every moment where something changes.
- **It begins when the first frame is there and all others will be in time**, if they keep coming as fast as they did.
- **Where one is late, time stands still**, as in the engine: no frame has a hole and none is skipped. After `seek()` the canvas keeps what it had until the new frame is complete.
- **Only the workers for files with images can do that.** Files without images are the same bytes as before.
- The page hands the download itself to the worker. Browsers that cannot send it, such as Safari before version 27, wait for all of it, as before.

## What it brings

`packages/vite/test/page-cost.ts`, 1.6 Mbit/s, 150 ms and a slow device, both versions in turns, median of 7. Seconds until it plays, by the rasterizer, with a first picture in all cases:

| File | Of it needed for the first frame | Before | After | |
|---|---|---|---|---|
| 2,542 KB | 146 KB | 16.32 | 2.06 | -87% |
| 723 KB | 137 KB | 4.73 | 1.93 | -59% |
| 578 KB | 312 KB | 3.65 | 2.38 | -35% |
| 309 KB, all within a second | 4 KB | 2.70 | 2.62 | -3% |
| 252 KB | 17 KB | 2.38 | 1.41 | -41% |
| 151 KB | 34 KB | 2.50 | 1.87 | -25% |
| 126 KB | 20 KB | 1.82 | 1.43 | -22% |
| 42 KB | 11 KB | 1.21 | 1.24 | +2% |
| 415 KB | all | 3.03 | 3.02 | 0% |
| 199 KB | all | 2.08 | 1.95 | -6% |

The last two can only be as fast as before; what differs there, and in the 42 KB, is how busy the machine was.

Of 439 files of websites that can be compiled, holdout included, 170 have images: 25.9 MB, of which 10.8 are needed to begin. 76 of them save more than 20 KB of waiting, and
56 more than 50 KB.

## What it costs

| KB gzip | Before | After |
|---|---|---|
| Page | 4.64 | 4.69 |
| Worker, rasterizer | 7.69 | 7.56, with images 8.80 |
| Worker, 2D canvas | 10.87 | 10.83, with images 12.06 |

1.1 KB for files with images is more than the few hundred bytes that were the plan. A quarter of a KB of it is for downloads and images that get lost, see below. All of it takes 6
ms on the slow connection.

## When to begin

It would be even earlier to begin with the first complete frame. But then 22 to 26 of 129 files with more than one image would stop in the middle, on connections whose speed
changes by up to half every half second. The rule above leaves at most one, and they begin 10 to 20% later, still in half the time that all of it takes. The first packets come all
at once, so they say nothing about the speed of the others. To correct that, a download counts as 100 ms longer than it was.

## When a phone goes to sleep

iOS can leave an image undecoded, or fail to, when the screen goes off, and downloads break off or fall silent. A compiled animation then never began, or was an error for good.

- **An image has as many tries as it takes**, the next one after 1, 2, 4 seconds and so on. Earlier ones may still win. After the third the console says so.
- **A download that breaks off, or is silent for 10 seconds, goes on where it was**: the file is asked for again, and what is there already is skipped.
- What a server refuses is final.
- `packages/core/test/arriving.spec.ts` tests that with the faults of the player's own tests, in three browsers.
