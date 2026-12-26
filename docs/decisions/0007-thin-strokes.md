# 0007: Thin strokes that overlap stay a little too dark

Decided 2026-12-26: not built. The rasterizer adds up signed areas per pixel. Where a stroke covers a pixel twice without filling it, as when it goes there and back
or round a shape thinner than itself, both parts count and the pixel gets darker than it should. Whole pixels are right, so only strokes thinner than about a pixel and edges show it.

It was to be built if some 20 open files got visibly better, none worse, for at most 50 bytes in the core.

## What was tried

- **Joined**: the outline of a stroke goes through the path booleans (`geom.merge`) in the `shapes` module, and is kept as long as the stroke lies still.
- **Finer**: strokes are scanned at four times the detail in both directions and averaged. No booleans, so it says what there is to gain without their faults.

We applied both to every stroke. A rule that chooses only some strokes can't gain more than that.

## What it brings

All 8,278 open files, 5,359 of them with strokes, at 1x (300 px, website files at their own size) and 2x. Visible is past the limit of `pnpm visual` in any frame compared;
better is closer to our own picture drawn up to eight times larger. Three files with heavy images were compared at 1x only.

| Files, at 1x or 2x | Joined | Finer |
|---|---|---|
| Visibly better | 17 | 17 |
| Visibly worse | 3 | 1 |
| Hold-out (2,431), visibly different at 1x / 2x | 7 / 4 | 5 / 2 |

Together they are 19 different files, most of them small icons and hairlines. The joined ones that get worse are `Echo_symbol-Black-Lottie`, `bridgecrew-perf6-deploy-51-404`
and `Mobilo/G`, the finer one is `yofi.ai … label-1`, whose cause is unknown.

The three joined ones had one cause in the booleans, fixed since: some outlines run along each other so closely that they are within one step of the grid. These kept crossing until
the maximum number of rounds was reached, and the result had no clear inside. Now an edge that passes so close to a corner goes through it. No file with Merge Paths had it: 316
open and 107 hold-out files look
the same before and after. (At 400 px `simplybook.it` seemed to lose nearly all of its picture. That was the comparison, which had lost its images.)

## What it costs

| | Joined | Finer |
|---|---|---|
| Core, bytes gzip | +12, with a rule +219 | +888 |
| `shapes` module, bytes gzip | +38, with a rule +43 | +1 |
| Time per frame in the 19 files, median / worst | 1.00 / 1.57 times | 2.18 / 4.73 times |
| The same in 80 files that a rule picks | 0.99 / 2.91 times | 2.89 / 8.43 times |

Joined needs the rule: without it, either every file with a stroke loads the `shapes` module, or only files that load it anyway are drawn better. The rule tried was "a closed path whose area is less
than its length times the widest pen". Together with "a stroke over several paths" it picks 1,023 of 7,559 files, and still misses 5 of the 19.

## Why not

Too few files get better, some get worse, and the rule alone costs four times the bytes allowed. Worth another look if the core gets a cheap way to tell which strokes overlap,
or if files turn up where people notice.
