# 0013: State machines in compiled files

Decided 2026-12-29. This covers tags in HTML, imports in scripts, `optimize()` and `bloddie/optimized`.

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

The build report says why. Of 45 open corpus files and site files with a state machine, 29 compile.

| Reason in the report | Files |
|---|---|
| its state machine blends from one state into the next | 9 |
| a state of its state machine shows another animation of the file | 3 |
| text in a font that the test did not have. With the font they may compile | 4 |

`inside.lottie` blends into `leave` for 150 ms. The engine interpolates properties before it draws.
It can keep layers from the first state and match paths with different numbers of points.
Compiled frames contain the resulting drawing commands. Interpolating their numbers cannot reproduce those steps.

An animation switch needs another compiled timeline, markers, hit boxes and score. The engine transfers the machine to that animation.
The compiled player has one timeline per file. The three switches are `mascot`, `toggle` and `heading`.
`heading` also uses blends.

`motionary-states` changes the solid color `accent`. The compiler checks that every theme fits the color slots,
since the name can come from an input. The worker applies the last theme of a step before drawing.

A compiled file has one state machine: the one that the tag names, or the one that the file starts with. `stateMachineStart()` with
another name reports that there is none.

## How we know that it is the same

`blood/precompile/acts_tests.blood` gives the engine and `blood/rig` the same things to do, 250 steps with three seeds per file:
time that passes, inputs, events, the pointer at random points, stop and start, with and without less motion, and commands of the page.
After each step both must say the same and be on the same frame. All 29 files pass.

`packages/core/test/acts.spec.ts` builds a page with Vite and uses it in Chromium, Firefox and WebKit: clicks on and next to a layer,
`stateMachineSetInput()`, `stateMachineFireEvent()`, `stateMachineStop()`, the events, and what is fetched when.

The browser tests also compare ten seeded hits on `red.lottie` and check that a hold silences a playing segment.
The score test compares the engine's note data with the compiled score, including offsets, rates and gains.

## What it costs

`red.lottie` with sound, alone on a page, measured in Chromium on a local server.
The test counts each asset once, using the smaller of gzip and the original size. It excludes HTML.

| | Requests | KB | 
|---|---|---|
| Engine | 13 | 141.0 |
| Compiled | 9 | 81.9 |

The picture and machine take 7,478 bytes together. The score takes 5,844 bytes.

The npm package keeps the build-only `-core.wasm` variants for Rive together in one Brotli stream.
The plugins extract the original bytes at build time. The package limit is 5.1 MB and `machine.js` has a 2.55 KB gzip limit.

## Choose a machine

The compiler follows the manifest. To choose another machine, use `state-machine="red"` or
`import cell from './red.lottie?bloddie&state-machine=red&sound'`. Use `false` to disable it.
`optimize()` and the CLI mark these files with `-acts.bin`. `bloddie/optimized` reads this suffix to choose the worker.
The player uses `raster`. With a `.riv` program it can share the [base and patches](0012-patches.md).
The [score](0014-compiled-sound.md) follows the machine clock.
