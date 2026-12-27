# 0012: A base and patches for pages with several kinds of files

Draft of 2026-12-27. Nothing of it is built yet. The numbers are from prototypes; each says whether it was run or estimated.

A page with one kind of file keeps its finished build, as today. This page is about the others: a compiled Lottie file next to a `.riv` program, and
`bloddie/optimized`, which can't know what comes.

## The idea

A patch is a list of "copy these bytes of the base" and "these bytes are new". The worker keeps the bytes of the base, fetches a patch, puts the larger
player together and starts it next to the first one. The base needs no hooks, tables or imports for that.

- **The base is the player for compiled Lottie files with solid shapes.** It plays as soon as it is there.
- **Every patch starts from the base.** There are no chains. An animation that comes later and needs more gets its own patch from the base.
- **All of them come from one LLVM build.** A patch from a build that was compiled apart wastes 17 KB (run), because LLVM inlines differently each time.

## How the one build is made

One package has the exports of both players: `tn_*` of `blood/tiny` and `rl_*` of `blood/reel`. It asks at run time which parts it has. A tool then
writes the answer in for each level and drops what that level can't reach.

- **The parts are bits of one mask:** those of the rasterizer, state machines, and the extra operations of programs.
- **A function that never asks stays the same bytes at the same index in every level.** In the patch for `acts-shapes-core` no function of the base
  changes (run).
- **Closures get table numbers that no other constant has while linking,** so the tool sees which function takes which. Without this, the Lottie-only
  level keeps all of the Rive code.
- **The 16 functions of the rasterizer that ask stay functions of their own.** This makes the base 1.8 KB smaller and halves the waste when the level
  of the rasterizer changes (run). `shade_of_row` is not among them: it runs for every row.
- **Pixels are the same.** 54 Lottie files and 17 programs draw the same frames as with today's builds (run, node).

The tool that makes levels and patches has to be Blood, next to `blood/split`. The prototype is shell and JavaScript. Applying a patch is 12 lines in the
worker.

## What goes into npm

Finished builds stay. The second set is the base and six patches, 241 KB packed. That brings the package to 4.99 MB, so the limit has to go to 5.0 MB.

| File | KB gzip | KB Brotli | For |
|---|---|---|---|
| Base | 27.3 | 24.6 | compiled Lottie, solid shapes. Today's finished build has 24.6 KB gzip. |
| Lottie, lines | 7.5 | 7.0 | strokes |
| Lottie, drawings | 18.0 | 16.6 | gradients, layers, mattes |
| Lottie, all | 37.5 | 33.7 | images and effects |
| Rive, loops with lines | 25.2 | 22.9 | programs without a machine, up to strokes |
| Rive, machines with drawings | 50.7 | 45.8 | machines up to gradients and layers |
| Rive, everything | 75.0 | 66.6 | the rest |

All sizes are run. A Rive patch also plays Lottie files up to its level.

- **Three Rive patches give a mean of 52.9 KB** over the 2,628 first artboards of the open corpus that we can play. Five give 48.2 KB and need a limit
  of 5.1 MB: add machines with lines (39.9 KB) and machines with pictures (58.6 KB). A patch of its own for each of the 36 levels would give 40.0 KB.
- **The small reader (`-core`) is not in the set.** It comes in as the seventh patch only.
- **A machine without listeners, blend states and events is not in the set either.** It would be 3.4 KB smaller and 51% of machines could use it (run).
  But in a set of five no such patch pays, and as a finished build it adds 41 to 85 KB to npm each.
- **Patches for raw Lottie files are not built.** One build holds `blood/tiny` and `blood/engine` (run), and a patch saves about 16 KB of the engine
  (run, on the file before it is cut into modules). The base grows to 31.5 KB for that.

## The rule of the build

1. One kind of file on the page: the finished build, as today.
2. Compiled Lottie and `.riv` programs: the base, and for each animation the smallest patch that has what it needs. Animations with the same patch share
   one player. A Lottie file with solid shapes plays in the base.
3. `player=` and the other settings win, as today.

- **Astro and the builds that write HTML know each page,** so the rule is per page.
- **Vite, Rspack, webpack, Rsbuild, esbuild and Bun know imports and chunks, not pages.** There the rule is per build: if a build imports both kinds, all
  of them get the base and patches.

## `bloddie/optimized`

Today it loads the Lottie player with all features, 59.6 KB, because it can't know what comes. And a build copies all 22 players for `.riv` programs
into every project.

- **It starts with the base and takes the patch that a file names.** `optimize()` already writes the build into the URL of a program. It does the same
  for compiled Lottie files.
- **A mean Lottie file then costs 40.4 KB instead of 59.6 KB** (estimated from the run sizes, over 3,359 corpus files). A file with solid shapes costs
  27.3 KB. A file that needs everything costs 64.8 KB, which is 5.2 KB more than today.
- **A build copies 7 files instead of 22.**

## Downloads

The plugins already start urgent downloads from the page and hand them to the worker (`hurry` in `packages/core/src/early.ts`). Patches use the same
way. On a line of 1.6 Mbit/s with 150 ms a round trip, a page with a Lottie file and a machine, cold, in Chromium (run; Firefox and WebKit differ by
under 30 ms):

| ms to the first frame | Lottie | Rive |
|---|---|---|
| Two finished builds, today | 599 | 663 |
| One finished build for both | 520 | 522 |
| Base and patch at once | 630 | 636 |
| The same, patch with `priority: 'low'`, server ignores it | 630 | 635 |
| The same, server sends the base first | 495 | 581 |
| Patch asked for when the base is there | 449 | 690 |

- **Browsers send both requests at the same moment, whatever the priority says.** Only a server that honours priorities sends the base first.
- **So the page asks for the patch when the base has arrived.** This holds on every server: the simple animation starts 150 ms earlier than today, the
  other one 27 ms later.
- **`<link rel="preload">` is not used.** A worker in WebKit doesn't find it and downloads both files again: 914 ms.

## When a patch can't be used

A patch says how long its base is and has the name of its build. If it doesn't arrive, doesn't fit, or the browser refuses the result, the worker loads
the finished build with everything for that kind of file. The still stays until then. This is the only fallback.

## In the page

Run in workers of Chromium, Firefox and WebKit: a Lottie file plays, the patch arrives, a second player starts a machine.

- **No frame is late.** The longest gap between two frames of the first animation is one frame, as before the patch. One of nine runs in WebKit had 38 ms.
- **Putting the player together takes 1 to 4 ms.**
- **Each player has 1.8 MB of memory.** If the animations of the base move to the new player, one of 2.8 MB is left. The frame that moves them takes
  3.5 ms.

## Speed

Players from the one build draw 1.8 to 3.9% slower than today's finished builds (run: the rasterizer alone in node, 1,200 px, best of four rounds,
Gears, Marty and two Lottie files). On a page this is less, as the browser takes a third to a half of the time. In Chromium the difference is below
what `large.mjs` can tell: its runs differ by 10 to 20%.

What it is not, each run:

- The 13 functions of `blood/tiny` that were kept apart: no difference, and no gain in size, so they are inlined again.
- The row kernels (`over_row`, `mask_row`, `scale_row`, `fill_row`): forcing them into their callers changes nothing.
- A second full `wasm-opt -O3` on each level: under 1 point.

What it is:

- `shade_of_row` as a function of its own cost 1 to 2 points. It is inlined now.
- The rest is what LLVM does when it knows the parts while it compiles: it takes checks out of the loop over rows. The profile shows the difference in
  `fill_rows` and nowhere else. A build for all levels can't have that without writing that loop twice in the source.
