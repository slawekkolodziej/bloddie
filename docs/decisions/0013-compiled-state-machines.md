# 0013: State machines in compiled files

Decided 2026-12-29. The plugins use it for tags in HTML. Not yet: imports in scripts, `optimize()` and `bloddie/optimized`.

Before, a `.lottie` file with a state machine needed the engine, and so did every other animation on its page. Now the build compiles it
like any other file, and puts the state machine into it.

## The idea

- **The picture stays a film.** The compiled file has the same streams as any other, and `blood/tiny` plays it unchanged.
- **The state machine is one more setting:** `acts` in the JSON at the end of the file, as hex. `blood/precompile/acts.blood` writes it:
  the plan of `blood/machine` as bytes, the first and last frame, the frames of each state, and where layers take the pointer.
- **`blood/rig` runs it.** It is a wasm file of its own, `rig.wasm`, with the rules of `blood/machine` and its own clock from
  `blood/playback`. The worker asks this clock for the frame and tells the film to show it.
- **The worker uses the same `machine.ts` as the engine.** It talks to `Rules`, and either the engine or `rig.wasm` is behind them.
  `rg_call` takes the operations of `bl_machine` with the same numbers. So events, timers and the pointer behave the same.
- **It loads late.** A page with such a file gets `page-acts.js` and the worker `raster-acts.js`. The worker fetches `acts.js` and
  `rig.wasm` when the first file with a state machine starts, which is when it comes near the viewport.
- **Other pages get nothing of this.** Their scripts are built with `ACTS` set to `false`, as before with `ENGINE`.

## Where layers take the pointer

The engine works out the box of a layer when the pointer arrives. A film has no layers, so the build does this for every frame:
`Evaluator.spots` gives the four corners of each box, in the coordinates of the picture. They are stored as whole steps of 1/4096 of the
larger side. A frame that is like the one before takes one byte. Between two frames the player moves the corners in a straight line.
The worker turns a point of the canvas into a point of the picture with the matrix of `tn_view`.

For the singing cell of the site (23,722 frames) this part is 53 KB, and 3.6 KB packed inside the file.

## What stays with the engine

The build report says why. Of 45 open corpus files and site files with a state machine, 28 compile.

| Reason in the report | Files |
|---|---|
| its state machine blends from one state into the next | 9 |
| a state of its state machine shows another animation of the file | 3 |
| its state machine changes the theme | 1 |
| text in a font that the test did not have. With the font they may compile | 4 |

Also with the engine: a tag with `sound` whose file has sounds, a script that sets `stateMachine` or calls `stateMachineStart()` itself, a script that calls `stateMachineSetInput()` or
`stateMachineFireEvent()` for a tag without `state-machine`, and a tag
on a page whose scripts import animations. The player of those imports is chosen before the build sees the tag.

A compiled file has one state machine: the one that the tag names, or the one that the file starts with. `stateMachineStart()` with
another name reports that there is none.

## How we know that it is the same

`blood/precompile/acts_tests.blood` gives the engine and `blood/rig` the same things to do, 250 steps with three seeds per file:
time that passes, inputs, events, the pointer at random points, stop and start, with and without less motion, and commands of the page.
After each step both must say the same and be on the same frame. All 28 files pass.

`packages/core/test/acts.spec.ts` builds a page with Vite and uses it in Chromium, Firefox and WebKit: clicks on and next to a layer,
`stateMachineSetInput()`, `stateMachineFireEvent()`, `stateMachineStop()`, the events, and what is fetched when.

## What it costs

The singing cell without sound, alone on a page, gzip, measured in Chromium on a local server:

| | Requests | KB | 
|---|---|---|
| Engine | 9 | 135.8 |
| Compiled | 7 | 72.7 |

Of the 72.7 KB: the player `lines.wasm` 31.4, `rig.wasm` 14.6, the worker 10.6, the file 7.0 (3.2 without its state machine),
`page-acts.js` 5.7, `acts.js` 3.0. Locally the state machine started after 37 ms in both. We did not measure a slow network.

Pages without a state machine: all wasm files are byte for byte the same as before. The scripts have the same number of bytes, and
differ by up to 2 bytes packed, because the minifier names variables differently. `machine.js` of the engine grew from 2.58 to
2.65 KB.

The package is 5.11 MB packed now, with four more files for pages with such a file, and a larger compiler. Its limit was 5.1 MB and
is 5.15 MB now.

## What we did not do

- **Imports in scripts** (`import cell from './cell.lottie?bloddie'`). A forced compiled import plays without its state machine,
  with a warning, as before. Others get the engine.
- **`optimize()`, `bloddie/optimized` and the CLI** leave such files to the engine, as before.
- **A page with such a file and a `.riv` program** gets two finished builds, not the base and patches of [0012](0012-patches.md).
- **`canvas`:** a page with such a file uses `raster`.
- **Sound.** A part for sound can ask the player where the picture is: `Engine.frame` is set in the same place for both clocks.
