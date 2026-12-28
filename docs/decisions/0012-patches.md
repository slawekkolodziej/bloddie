# 0012: A base and patches for pages with several kinds of files

Decided 2026-12-27. `bloddie/optimized` and the plugins use it.

A page with one kind of file keeps its finished build, as before. This page is about the others: a compiled Lottie file next to a `.riv` program, and
`bloddie/optimized`, which can't know which files come.

## The idea

A patch is a list of "copy these bytes of the base" and "these bytes are new". The page fetches the base and a patch, a worker puts the larger player
together, and that player starts next to the first one. The base needs no hooks, tables or imports for that.

- **The base is the player for compiled Lottie files with solid shapes.** It plays as soon as it is there.
- **Every patch starts from the base.** There are no chains. An animation that comes later and needs more gets its own patch from the base.
- **All of them come from one LLVM build.** A patch from a build that was compiled apart wastes 17 KB (run), because LLVM inlines differently each time.
- **An animation that plays never stops for another one.** Each level has its own worker and its own wasm memory.

## What goes into npm

Finished builds stay. The base and eight patches are 334 KB packed (gzip; 300 KB with Brotli). The package is 5.00 MB now, and its limit 5.1 MB.

| File in `levels/` | KB gzip | KB Brotli | For |
|---|---|---|---|
| `base.wasm` | 26.6 | 23.7 | compiled Lottie, solid shapes. The finished build `shapes.wasm` has 24.3 KB gzip. |
| `lines.patch.wasm` | 7.5 | 7.0 | Lottie with strokes |
| `drawings.patch.wasm` | 16.7 | 15.3 | Lottie with gradients, layers, mattes |
| `all.patch.wasm` | 37.0 | 33.2 | Lottie with images, effects, slots |
| `reel-lines.patch.wasm` | 25.2 | 23.0 | programs without a state machine, up to strokes |
| `acts-lines.patch.wasm` | 40.0 | 36.0 | state machines up to strokes |
| `acts-drawings.patch.wasm` | 49.4 | 44.5 | state machines up to gradients and layers |
| `acts-pictures.patch.wasm` | 58.0 | 51.7 | state machines with images and meshes |
| `acts-full.patch.wasm` | 74.2 | 65.7 | everything |

All sizes are run. `packages/tiny/levels.ts` has the list, and a size limit for each file.

- **Five patches for programs, chosen by what the 2,628 first artboards of the open corpus need.** Three gave a mean patch of 52.9 KB, five give
  48.2 KB, and one for each of the 36 finished builds would give 40.0 KB (run with the prototype).
- **A level has all that the levels before it of its kind have.** So a file also plays with a larger player that the page has already.
- **Patches are called `.wasm`, though they are no wasm files.** Hosts compress files by their type. One that leaves a patch as it is would send
  twice as many bytes.
- **The small reader (`-core`) is not in the set, and neither is a machine without listeners, blend states and events.** The second would be 3.4 KB
  smaller for 51% of machines (run). In a set of five no such patch pays.
- **Patches for raw Lottie files are not built.** A patch saves about 16 KB of the engine (run, on the file before it is cut into modules), and the base
  grows to 31.5 KB for that.

## How the one build is made

`scripts/build-levels.sh` builds `scripts/levels/both`, a package with the exports of `blood/tiny` and of `blood/reel`. In that build, the code asks at
run time which parts it has. `blood/levels` then writes the answer in for each level and drops what the level can't reach.

- **The script changes a copy of the sources, as the scripts for finished builds do.** `dlist.built` asks a function instead of a constant. State
  machines and the extra operations of programs become parts too: `dlist.ACTS` and `dlist.EXTRA`.
- **Finished builds stay byte for byte.** We tried to put the question into the sources themselves, behind a constant. Builds of `blood/reel` came out
  13 to 31 bytes different, so the script does it.
- **A function that never asks stays the same bytes at the same index in every level.** `wasm-opt` only puts the answer into those who ask, and
  `levels settle` gives every other function its text back.
- **Closures get table numbers that no other constant has while linking** (`scripts/levels/ld.sh`). So `blood/levels` sees which function takes
  which closure. Without this, the level for Lottie keeps all of the code for programs.
- **15 functions of the rasterizer that ask stay functions of their own** (`scripts/levels/cc.sh`). This makes the base 1.8 KB smaller and halves the
  waste when the level of the rasterizer changes (run).
- **A player for programs has the exports of `blood/reel` under the names of `blood/tiny`,** as the finished builds for programs have. So the workers
  need no change. The exports of `blood/tiny` stay as `ln_*`. Nobody calls them, but with them all of the base stays where it is.
- **Constant data all stays.** Dropping what no instruction names saved 95 bytes, and it dropped a table that is read by computed addresses.
  A program for the small reader then stopped with a trap.

Making all nine levels takes 6 seconds after the build itself, which is one more build like those of `blood/reel`.

## Pixels

`node packages/tiny/check-levels.ts FOLDER...` compiles every file below the folders. It plays each with the finished build that a page with one kind
of file gets, and with the player that the base and a patch make. Both must give the same answers and the same pixels.

## `bloddie/optimized`

Before, it loaded the Lottie player with everything, 58.6 KB, because it can't know what comes. And its build copied 22 players for `.riv` programs
into every project.

- **`optimize()` writes the smallest finished build that plays a file into its URL:** `hero.lines.bin`. The player takes the level for that build.
  A URL without it, from an older version, gets the level with everything.
- **A level is asked for when its first animation comes near the viewport,** as files are.
- **If something that one can see plays with the base alone, the patch is asked for when the base is there.** Else both are asked for at once.
- **A file plays with a larger player of its kind that the page has already,** instead of one more worker.
- **A build copies the base, 8 patches, 2 finished builds and a script of 0.5 KB** instead of 23 players.

| KB of player (gzip, wasm only), mean over the corpus | Before | Now |
|---|---|---|
| A compiled Lottie file (3,359 files) | 58.6 | 39.2 |
| A program (2,628 first artboards) | 56.6 | 74.4 |

Run from the built files and the counts of the corpus.

- **A Lottie file with solid shapes costs 26.6 KB.** One that needs everything costs 63.6 KB, which is 5.0 KB more than before.
- **A program alone on a page costs 17.8 KB more than before.** It used to get a finished build that fits it. Now it gets the base and a patch. A page
  with Lottie files and programs has the base anyway, and then a program costs 48 KB instead of 57.

## The rule of the plugins

1. One kind of file on the page: the finished build, as before.
2. Compiled Lottie and `.riv` programs: the base, and for each kind the patch for the finished build that the plugin has chosen. All Lottie files of
   the page share one player, and all programs another, as before.
3. `render=` and the other settings win, as before. A player that lets the browser draw (`canvas`) has no levels, and stays a finished build.

The plugin still writes the finished builds into the page, and adds a script of 0.7 KB (`packages/tiny/src/level.ts`). The script puts the player
that the base and a patch make where the page looks for an early download of its finished build (`bloddieEarly`). So `page.js`, `gate.js` and the
workers are the same files as on a page with one kind, and the finished build is there if a patch fails.

- **Tags in HTML:** the script is in the head of the pages that have both kinds, and in no other page.
- **Imports in scripts:** a bundler knows what a build has, not what a page has. The script is in the two modules that start the players. In the
  browser it only acts if both of them have run before the first player starts. A page of that build with one kind gets its finished build.
- **A patch is asked for when the page asks for its player.** For a `.riv` file further down that is when it comes near, as before.
- **If the Lottie files need only the base and the page has asked for it, the patch for programs waits until the base is there.**
- **A page that has one kind in its HTML and the other in a script** gets finished builds. So does a development server.

Our own site: the top loads the base and the patch for strokes, 34.6 KB instead of 31.1 KB. The sea at the end loads a patch of 40.7 KB instead
of a player of 58.3 KB (gzip, run).

## Downloads

On a line of 1.6 Mbit/s with 150 ms a round trip, a page with a Lottie file and a machine, cold, in Chromium (run with the prototype; Firefox and WebKit
differ by under 30 ms):

| ms to the first frame | Lottie | Rive |
|---|---|---|
| Two finished builds | 599 | 663 |
| One finished build for both | 520 | 522 |
| Base and patch at once | 630 | 636 |
| The same, patch with `priority: 'low'`, server ignores it | 630 | 635 |
| The same, server sends the base first | 495 | 581 |
| Patch asked for when the base is there | 449 | 690 |

- **Browsers send both requests at the same moment, whatever the priority says.** Only a server that honours priorities sends the base first.
- **So the page asks for the patch when the base has arrived.** This holds on every server: the simple animation starts 150 ms earlier, the
  other one 27 ms later.
- **`<link rel="preload">` is not used.** A worker in WebKit doesn't find it and downloads both files again: 914 ms.

## Who puts a player together

`levels/patch.js`, a worker of 0.5 KB that lives for one patch. `bloddie/optimized` and the script of the plugins both start it (`packages/tiny/src/patched.ts`). The page gives it the base and the patch, and gets the player.

- **Start the worker while the base and patch download.** Waiting for both before asking for `patch.js` cost a round trip.
  The player worker already starts independently. The page transfers the patch and copies the base, which other players may need.
  In Chromium, first motion came after 690 instead of 863 ms at 9 Mbit/s and 170 ms round trip.
  At 1.6 Mbit/s and 150 ms it came after 812 instead of 959 ms (empty cache, median of the five Lottie benchmark pages).
- **The page's thread only passes bytes on.** Putting a player together takes 1 to 4 ms (run in Chromium, Firefox and WebKit).
- **The page then has the player as the answer of a server.** It takes it in the place of the download of a finished build. So the page's script and
  the workers of the players are what they are without patches, and only pages with a patch load this code.
- **It is a file, not a blob.** The Content-Security-Policy that our docs name has no `worker-src blob:`.

## When a patch can't be used

A patch has the length of its base and a checksum of it. If the base or the patch doesn't arrive, the patch is for another base, or it is cut off,
the page loads the finished build with everything for that kind of file: `compiled/all-slots.wasm` or `riv/acts-full.wasm`. The console says so once.
The still stays until then. This is the only fallback.

## Speed

Players from the one build draw 0.6 to 2.6% slower than finished builds, and about as fast as finished builds did before (run: the rasterizer alone in
node, 1,200 px, best of four rounds, Gears, Marty and two Lottie files). On a page this is less, as the browser takes a third to a half of the time.

At first it was up to 3.9%. The rasterizer copied the 48 bytes of a paint for every row, and LLVM could only take that out where it knows the parts while
it compiles. The rasterizer doesn't copy it any more, which made the finished builds faster too.

What it is not, each run:

- The 13 functions of `blood/tiny` that were kept apart: no difference, and no gain in size, so they are inlined again.
- The row kernels (`over_row`, `mask_row`, `scale_row`, `fill_row`): forcing them into their callers changes nothing.
- A second full `wasm-opt -O3` on each level: under 1 point.
