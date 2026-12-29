# What is in a compiled file

The build and `optimize()` turn most animations into something smaller: CSS where that fits, and a compiled file otherwise. This page is about the compiled file, which ends in `.bin`.

A Lottie file describes layers, shapes and effects. The player has to work out the picture from them in each frame. A compiled file has the result of that work: a list of drawings,
from back to front, and when each of them changes. So its player only has to draw. It is smaller, and for simple files less than half as large. [Why we do this](decisions/0003-flat-files.md), with measurements.

The format is for Bloddie's own players. It can change with any version, and a build always makes the file and its player together. If you keep files from `optimize()`, make them again when you
[update Bloddie](optimize.md).

## Play sound

Add `sound` to the tag or `&sound` to the import. The picture stays the same. The build adds `#sound=` and a URL to its address.
The browser leaves the fragment out of the picture request. The worker asks for the `.score` file when you turn sound on.

The file starts with the [engine score](abi.md#sounds). Each four-word file entry holds a byte offset from the start of the uncompressed file,
a byte count, a flag and a reserved zero. The bytes after the notes are audio (flag 0) or a UTF-8 web URL (flag 1).
The build can [compress PCM to FLAC](decisions/0014-compiled-sound.md#compress-pcm-at-build-time). It leaves compressed audio alone.
Unused entries are zero. Identical files share bytes. The build uses gzip when it saves space.
The worker checks the size before and during decompression. The limits are 64 files, 4096 notes and 16 MB of sound in total.

## The parts of a file

The whole file is packed with DEFLATE, without a header. Unpacked, it has these parts, one after the other:

| Part | What is in it |
|---|---|
| Head | 32-bit words: a count, the lengths of the four streams, width, height, frames per second, first and last frame |
| What | Which things there are to draw, inside of each other, and which shape, color or movement each of them uses |
| When | The moments of the keyframes, and the easing between them |
| How much | Places, sizes, angles, colors, opacities, line widths |
| Points | The points of all shapes |
| Settings | JSON: the version of the format, markers, whether it loops, names of colors that can change, a [state machine](#state-machines) |
| Images | Each as the browser reads it, in the order in which the animation needs them. So it can start before all of them are there |

The four streams keep alike numbers next to each other, because that packs better. All numbers in them are whole numbers with 7 bits per byte, so small ones take one byte.

## How it gets small

- **Differences instead of values.** A point is stored as its distance from the one before it, and a keyframe as its difference from the one before that.
- **Each thing is there once.** Drawings with the same shape or the same movement refer to the same one.
- **Only as exact as one can see.** Each value has a step size that depends on how large the result is on the screen.
- **Fewer keyframes.** The compiler looks at the animation at least 60 times per second, and then keeps only the keyframes that are needed to get the same picture.

## What there is to draw

The player reads the four streams into one list of numbers, the tape, and walks along it for every frame. The tape has these entries. Each can have others inside:

| Entry | What it does with the ones inside |
|---|---|
| Show | Turns them on and off at certain moments |
| Place | Moves, turns, scales or skews them |
| Group | Draws them together, with an opacity, a blend mode, a blur or a shadow |
| Clip | Cuts them to a shape |
| Matte | Uses them as a mask for what is below |
| Draw | Has none inside. Fills a shape or draws its line, in one color or a gradient. A line can have dashes or draw itself |
| Image | Has none inside. Draws an image |

The comments in [`write.blood`](../blood/flat/write.blood) describe each number. [`draw.ts`](../packages/tiny/src/draw.ts) is a complete reader in TypeScript, which draws the file on a 2D canvas.

## Rive files

A `.riv` file that plays the same way each time can become such a list, too. Most of them react to a pointer or to code, so nobody knows their frames in advance. These become a program: steps like
"add two numbers", "turn a shape" or "fill it with a color". The player goes through all steps for each frame.

The file has the same parts, with other streams: which numbers each step takes, the numbers, the points, and what each step does. The state machine is between the head and the streams.
[How this works](decisions/0008-rive.md). The comments in [`program.blood`](../blood/prog/program.blood) describe each step, and those in [`file.blood`](../blood/prog/file.blood) the bytes.

## State machines

A `.lottie` file with a state machine is compiled like any other. Its state machine is in the settings, as `acts`: a name and bytes as hex.

| Part | What is in it |
|---|---|
| Plan | States, transitions, guards, inputs, actions and the names they use, as [`table.blood`](../blood/machine/table.blood) writes them |
| Frames | The first and last frame, frames per second, and for each state the frames of its marker |
| Boxes | The layers that react to the pointer, and for each frame the four corners of the boxes of each layer |

A frame whose boxes are like those of the frame before takes one byte. Corners are whole steps of 1/4096 of the larger side of the picture.

The state machine runs in `rig.wasm`, which the page loads when such a file comes near. [How this works, and what stays with the engine](decisions/0013-compiled-state-machines.md).

## What it cannot do

- A state machine that blends between states, shows another animation of the file, or changes the theme needs the engine. The build tells you.

- Scripts can only change solid colors that are not animated. For everything else, use the original file.
- After compiling, Bloddie compares the result with the original at 100 moments. If they differ, it tries again more exactly. If that doesn't help, it keeps the original file, and tells you why.
