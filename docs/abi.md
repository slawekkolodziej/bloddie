# WebAssembly ABI

This page is about `engine.wasm`. The other modules have exports of their own:

- `tn_*` play compiled files and `.riv` files. See `blood/tiny/abi.blood` and `blood/reel/abi.blood`.
- `bc_*` and `rc_*` compile files in the build. See `blood/precompile` and `blood/rive_compile`.

Both build compilers import `env.memory` and `env.progress(step: u32, done: u32, total: u32) -> void`.
Supply an empty function if you do not need progress. The compiler calls it synchronously.
Steps count completed rounds (0), initial samples (1), detailed samples (2), and transform spans fitted (3).
Step 4 starts writing. Step 5 counts picture checks. Steps 6 and 7 count CSS frames and start writing CSS.
Step 8 gives the number of transform spans seen in the first `total` samples.
Counts restart on another pass. The host estimates the share and reports completion after saving the result.

For `.riv` files, `rc_info` writes a ninth float if there is room. It is 1 when a watermark plays first.
`rc_parts` bit 16 asks for `riv-sound.wasm` when sound is enabled. Bit 32 asks for `riv-watermark.wasm`.
The marked program reports `watermark=1 core=0`. Tick bit 1024 signals watermark events. Read them with `tn_machine` operation 8.
The score uses `-1 - event` for these triggers. Host events start at zero.
Use an `acts-*-mark` raster player even when `rc_choose` returns 0 for a loop.

In the program header, bit 31 of the machine table length at byte 44 marks a pre-roll.
The low 31 bits give the host table length in bytes, zero for a loop.
After that table, round up to four bytes. A second program with its own machine follows, before the host streams.
`tn_tick` bit 512 means the watermark owns this frame. Supply monotonic worker times and don't prepare frames ahead.
The host keeps its own frame numbers and events.

`engine.wasm` has no imports. JavaScript copies bytes into it with `blood_alloc(len, align)` and `blood_free(ptr, len)`.

- A Blood slice parameter is two arguments, `(ptr, count)`.
- `h` is the handle of the engine (`u64`, a `BigInt` in JavaScript). `id` is an animation.
- Create typed array views again after any call that can allocate, because `memory.grow` detaches them.
- On failure, every function returns a negative `i32`: `-1` bad handle or id, `-2` not a Lottie file, `-4` limits exceeded, `-5` bad
  argument, `-6` needs the module that unpacks archives, `-(64 | mask)` needs the parser modules in `mask`.

| Export | What it does |
|---|---|
| `bl_engine_new() -> u64` | Creates the engine. One per worker. |
| `bl_have(h, modules: u32) -> i32` | Tells the engine that these modules have loaded. They are added to earlier ones. With bit 31 set (other than `-1`), instead marks failed parser modules to skip on the next `bl_load`. |
| `bl_needs(h, id) -> i32` | Returns the modules that are needed to draw this animation completely. Ask after `bl_load`, `bl_slot` and `bl_theme`. |
| `bl_load(h, data: [u8]) -> i32` | Parses JSON or a `.lottie` archive and returns the id. You can free the bytes afterwards. On `-6`, add the module `zip` and call it again. On `-(64 \| mask)`, add the modules in `mask` (or skip failed ones with bit 31 of `bl_have`) and call it again. |
| `bl_unload(h, id) -> i32` | Frees the animation. Ids are reused. |
| `bl_info(h, id, mut out: [f32]) -> i32` | Writes `width, height, fps, in, out, images, markers, fonts, warnings, themes`. Then it writes how a `.lottie` archive wants to be played: `autoplay, loops, speed, bounce, background`. The host decides whether to follow that. `bounce` is 2 more if the archive starts with a state machine. `background` is a `u32`, `0xRRGGBBAA`. For any other file, these five are `0, 1, 1, 0, 0`. |
| `bl_string(h, id, kind, index, mut out: [u8], mut nums: [f32]) -> i32` | Returns the byte length of a string, and copies the string if it fits. Kinds: 0 image source (`nums` = width, height, and two `u32`: see below), 1 marker name (`start, duration`), 2 font family (`weight, ascent`), 3 warning, 4 font style, 5 font source, 6 theme |
| `bl_image_want(h, now_ms: f64, mut out: [f32]) -> i32` | Says what to decode next, over all animations. 1: `out = id, index, w, height`, then the size in the file. 2: ask again in `out[0]` milliseconds. 0: nothing. See below. |
| `bl_image(h, id, index, w: u32, height: u32, rgba: [u8]) -> i32` | Supplies a decoded image with straight alpha, or a better version of it. Without pixels, the image is left out until you supply it later. |
| `bl_view(h, id, w: u32, height: u32, fit: u32, ax: f32, ay: f32, unit: f32) -> i32` | Sets the output size in device pixels. Fit: 0 contain, 1 cover, 2 fill, 3 none, 4 scale-down. Alignment 0..1. `unit`: device pixels per CSS pixel, for the last two fits. It counts as 1 if it is not above 0. |
| `bl_command(h, id, cmd: u32, a: f32, b: f32) -> i32` | See [Commands](#commands). |
| `bl_tick(h, id, now_ms: f64, mut out: [f32]) -> i32` | Advances the clock. Returns event bits: 1 needs a render, 2 looped, 4 completed, 8 still playing, 16 waits for an image. `out` = `frame, loops done`. |
| `bl_render(h, id, fresh: u32, mut px: [u8], mut rect: [i32]) -> i32` | Draws the current frame as straight RGBA8 into `px` (`w * h * 4`). `px` must hold the previous frame unless `fresh` is set. Returns bits: 1 something changed, with `rect = x, y, w, h`; 2 nothing was drawn, because an image is missing; 4 `bl_image_want` has something; 8 a part of this frame or an earlier one was left out, because it would have taken too long. |
| `bl_glyph_want(h, id, index: u32, mut out: [u8], mut nums: [f32]) -> i32` | Returns request number `index` for text that the last render lacked: the byte length of its UTF-8, copied if it fits, with `nums = slot, font, font size, line width` in pixels of the picture. `-5` after the last one. |
| `bl_glyph(h, id, slot: u32, w: u32, height: u32, pixels: [u8], nums: [f32]) -> i32` | Answers a request, with `nums = advance, left, top`. Returns 1, or 0 if nobody waits for it any more. See below. |
| `bl_slot(h, id, name: [u8], json: [u8]) -> i32` | Overrides a slot with a Lottie property value (`{"k": ...}`). Empty `json` resets it. |
| `bl_sound(h, data: [u8], name: [u8], mut out: [u32]) -> i32` | Returns the sounds of a file, or a file from an archive: the byte length of the answer, copied if it fits. See [Sounds](#sounds). |
| `bl_theme(h, id, name: [u8]) -> i32` | Applies a theme of the archive. An empty name removes it. Overrides from `bl_slot` stay on top. `-5` if there is no theme with that name. |
| `bl_machine(h, id, machine: u64, op: u32, a: f32, b: f32, name: [u8], value: [u8], mut out: [u8]) -> i32` | [State machines](#state-machines). Only in the module `machine`. |

To load a certain animation from a `.lottie` archive, write its id into `data`, directly after the end of the archive. Without an id, the engine
loads the animation that the archive starts with.

An image that is embedded in the JSON as a `data:` URI has an empty source. It can take megabytes, so the engine doesn't copy it. Instead, the
two `u32` say at which byte of the data for `bl_load` it starts, and how long it is. For other images the length is 0. JSON escapes such as `\/`
are still in it. If the image is embedded in a packed file, it has a normal source.

## Link both readers

Run `scripts/build-wasm.sh`. The files go to `packages/player/dist/`.
Instantiate `engine.wasm` once. Read its `build` section and use `{ [build]: core.exports }` as the imports for each extension.
Always call exports on the core. Loading a module fills the corresponding entries in its function table.

- Load `original.wasm` before calling `bl_engine_new`. Use `bl_needs` after load, slot changes and theme changes.
  In addition to the bits below, `1 << 20` (gradients) and `1 << 21` (lines) both request `outlines.wasm`.
  Pass the bits of installed modules to `bl_have`. Only call `bl_machine` after loading `machine` and `zip`. The same module exports `rg_*` for compiled machines.
- Load `film.wasm` for compiled files. Its `tn_load(ptr, len, parts)` takes the parts installed for that file.
  Use the bits above and the bits for images and effects. The other `tn_*` calls are unchanged.
- Load either reader first. Keep using the same memory and handles when another file needs more parts.
  `engine.whole.wasm` contains every part for tests. Pass `-1` for the installed parts in that build.

## Commands

| `cmd` | What it does |
|---|---|
| 0 | Pause. |
| 1 | Play. |
| 2 | Stop. |
| 3 | Seek to frame `a`. |
| 4 | Set the speed to `a`. Negative is reverse. |
| 5 | Set the loop count to `a`. 0 is forever. |
| 6 | Set the segment to `a..b`. Equal values reset it. |
| 7 | Set bounce to `a != 0`. |
| 8 | Limit the frame rate to `a`. 0 follows the display, a negative value follows the file. |
| 9 | Leave: there will be no ticks for a while. |
| 10 | Seek to a part of the segment, 0..1. |
| 11 | Take back the last tick. This does nothing if another command came after the tick. |
| 12 | The next `bl_view` is `a` times (0.1..1) as large as it should be, for a while. Images are requested as if it had the full size. `b != 0`: apart from that, the view is the same as the last one. |

## Modules

`engine.wasm` is the core. Code that only some files need is in modules, which share the memory and the table of the core.
[`scripts/modules.txt`](../scripts/modules.txt) says what is in which module. The bits of the modules are 1, 2, 4... in the order of that list, so
they can change with it. Use the constants that are generated from it, in `blood/dlist/modules.blood` and
`packages/player/src/worker/modules.ts`.

To add a module, instantiate it once per core, and then tell the engine:

```js
const build = new TextDecoder().decode(WebAssembly.Module.customSections(core, 'build')[0])
await WebAssembly.instantiate(module, { [build]: coreInstance.exports })
coreInstance.exports.bl_have(h, bit)
```

- A module only fits the core of its own build, because the names it imports are short and change their meaning. The namespace is the name of the
  build, so a module from another build can't be instantiated.
- Without a module everything still works, but its features are left out. The engine looks at the mask before each call into a module, so nothing can
  trap.
- After `bl_have`, render with `fresh`, because the previous frame may lack something.
- `engine.whole.wasm` is the same build in one piece, for tests and profilers. It is not published. It needs `bl_have(h, -1)` too.

## Playback

- Frames are the numbers of the file, from `in` to `out`. `out` itself is not included. A loop lasts `out - in` frames. The last loop ends on
  `out - 1` and stays there, as in lottie-web.
- In reverse, everything is the same backwards: `stop` goes to the last frame, and playback ends on the first. A change of direction during
  playback keeps the frame.
- With bounce, one loop is forwards and backwards. So a single loop ends where it started.
- `play` after the end starts again. After a seek or a change of direction, it continues from the current frame.
- A seek stays inside the segment. Loop counts are whole numbers. The speed is at most 1000.
- With fit `none`, a unit of the composition is `unit` device pixels, so one CSS pixel, as with `object-fit`. `scale-down` is never larger than that.

The caller owns the clock. A paused or off-screen animation gets no ticks. The time without ticks doesn't count when ticks continue after `play`, or if
it is longer than 250 ms, because then the page was asleep. Command 9 decides about the next gap: with `a != 0` it counts completely, including loops.
Otherwise it doesn't count at all.

## Images

For compiled files, `more.images` lists `[index, first frame offset, byte length, width, height]` in download order.
The last two fields are optional. They give the largest drawn sides in animation units.
Older players ignore them. Without them, decode at full size. This keeps format 1 compatible in both directions.
After a size change, use `tn_view`'s matrix to choose the next size. Supply the new pixels with `tn_image` and draw a fresh frame.

The host decodes images. The engine says which ones, when, and how large. This needs the module `images`. Without it, images are left out.

Call `bl_image_want` until it returns 0 or 2. Do this after `bl_view` on a new animation, when `bl_render` returns bit 4, and after each `bl_image`. Each 1
is a request. Answer it with `bl_image`, now or later. The engine doesn't repeat it. If a host never asks, everything is drawn at once, without images.

- The engine asks for each image shortly before it is visible, at its size in the file, halved until it is just enough for the canvas. It asks again when
  this size has changed permanently. Until the new version arrives, it draws the old one. A width of 0 means that the file doesn't say the size: decode the
  image as it is.
- Never supply more pixels than the image file has. The exception is a drawing without pixels of its own: supply as many as requested. If you supply fewer,
  the engine knows that there are no more.
- The picture is stretched to the size in the file. So crop an image that has another shape.
- `bl_render` doesn't draw a frame while one of its images is missing, and the clock stands still. If it takes long, call `bl_image` without pixels. The frame
  is then drawn without the image, and you can still supply it later. If there is an older version of the image, that one stays.
- Decoded pixels are limited to 12 million for all animations together. To stay below that, `bl_image_want` first asks for less at a time, then takes back what
  is needed last, and in the end asks for smaller versions. Images that a render waited for are not taken back before they are drawn, not even after command 9.
- Equal pixels are stored once, for all animations.
- After you supply an image from an archive, `bl_string` has no more information about it.

## Sounds

The engine only knows which sound plays when. The host loads, decodes and plays the sounds. `bl_sound` reads the bytes of a file again and keeps nothing. So an
animation costs nothing more until somebody wants to hear it. It needs the module `sound` for JSON, and `zip` for an archive or gzip. Without the module it
returns `-5`. `bl_needs` never asks for `sound`.

The build calls `bc_sound(data: [u8], name: [u8], mut out: [u32]) -> i32` in `precompile.wasm`.
It uses the same functions and output as `bl_sound`, without a player handle or module downloads.

After `rc_choose`, call `rc_sound(h)` and read the result with `rc_out`. Zero means no score.
The Rive compiler uses the same header and notes. The first two words per file locate the
recording in the `.riv` bytes. A zero length means the recording is unavailable.
For machine events the start is the event index and the end is `-1`. Each occurrence
starts a new voice at zero, even when another copy is playing.
Only the compiler exports `bc_flac(data: [u8], mut out: [u8]) -> u32`. It returns the number of FLAC bytes written.
Zero means keep the input. Pass an output buffer as large as the input, up to 16 MB.

- **JSON** gives a score:
  - the number of files, the number of notes, and the frame rate,
  - for each file four numbers: at which byte its folder `u` starts and how long that is, and the same for its name `p`. JSON escapes are still in them.
  - for each note `file, joined, from, to, at, rate, gain, gain to`. The first two are `u32`, the others `f32`.
- **A note** is a piece of a sound between two frames. It plays at one speed, and its volume changes evenly. `at` is where it starts in the sound, in seconds. A
  negative `rate` plays backwards from there. A note that is `joined` continues the note before it, without a gap. Together, the notes stay within 4 ms and 1% of
  volume of what the file says.
- **An archive** returns its JSON for an empty `name`. For any other `name` it returns its file with that name, no matter in which folder.

The rules for the content are those of lottie-web:

- A layer of type 6 plays from `ip` to `op`, and only while the precomps around it play. `st`, `sr` and `tm` say where in the sound it is.
- `au.lv` is the volume in percent. The left channel counts. If a level is ever below 0, or never above 0, it is in decibels, as in After Effects: 0 is as loud as it was. The plugin for After Effects writes such values.
- Hidden layers are silent. There is also silence where time stands still or is faster than 8 times.
- A file has up to 64 layers with sound, counted once for each use of their precomp, and 4096 notes.

## Text without embedded glyphs

The engine lays out the text and draws it, but only the browser can read fonts. So `bl_render` leaves out text whose glyphs are not in the file, and lists what
it needs: single characters or, if nothing moves inside them, whole words. Supply the whole list, then render again before you show the frame. This render can ask
for more, because everything is measured then.

- `font` is an index for `bl_string` kinds 2, 4 and 5. A line width above 0 asks for the outline alone, stroked with that width and miter joins (limit 4). 0
  asks for a filled glyph.
- `pixels` has one byte of coverage for each pixel (`w * height`), or straight RGBA8 (`w * height * 4`) for glyphs with their own colors, such as emoji. Those are
  drawn as they are and never stroked.
- `advance` is how far the text moves the pen. `left` and `top` go from the origin on the baseline to the corner of the picture, so `top` is usually negative.
- An empty picture (`w = height = 0`) is a valid answer: spaces need their advance too. A request without an answer comes back with every render.
- Sizes are about twice the size on the canvas. They are reused while text grows or shrinks, so an animated scale causes a few requests, not one for every frame.

## State machines

`bl_machine` is in the module `machine`, so don't call it before this module has loaded. `bl_needs` never asks for it, because the host decides whether to use a state
machine. A state machine works on one animation. `machine` is its handle.

| `op` | What it does |
|---|---|
| 0 open | Reads the state machine called `name` from the archive `value`. An empty name is the one that the manifest starts with, or the first. Writes its handle into `out`, a `u64`. Returns what to listen to, as bits: 1 down, 2 up, 4 move, 8 enter, 16 exit, 32 click, 64 complete, 128 loop, 256 time, and 512 if it has more than 256 layers for the pointer. The layers above that limit do nothing. `-5` if there is no such state machine, `-4` if it has more than 8 MB. |
| 1 free | Frees it. |
| 2 start | Starts from the first state. `a`: the bits of a `u32` as the seed for random numbers, or 0 for those of dotlottie-rs. `b != 0`: states that play forever stand still. |
| 3 stop | The animation stays as it is. |
| 4 number, 5 flag, 6 text | Sets the input `name` to `a`, or to the text `value`. `-5` if there is no input with that name and type. |
| 7 fire | Fires an event. `-5` if there is no event with that name. The event happened at `a * 1024 + b`, on the clock of `bl_tick`. A state that it leads to starts at that time. 0 is the next tick. |
| 8 played | `a`: what `bl_tick` returned, once this frame is visible. |
| 9 time | `a` seconds have passed. Only for state machines that wait for time. |
| 10 obey | Carries out what the state machine wants. |
| 11 read | Returns the length of its messages. If they fit, they are copied to `out` and deleted. |
| 12 finish | Ends the transition from one state to the next at once. Call it before you set a slot or a theme, or send any command except `pause`, `play` and `leave`. |
| 13 take over | `id` is the animation that the state machine asked for, or still the old one if you can't load it. |
| 14 wait | Returns the milliseconds until time alone can change something, at most 1e9. |
| 16 and more | The pointer went down, up, moved, entered, left or clicked, in this order, at `a`, `b`, from 0 to 1 across the canvas. |

Operations 2 to 9, 12, 13 and 16 and more return bits: 1 there is something to carry out, 2 there are messages. Carrying out is a separate call. So the host can first take
back a tick that it did ahead of time (command 11), if there is something to do.

The messages are JSON arrays, each with a comma before it. The first item is a number, followed by:

| Message | Content |
|---|---|
| 0 started, 1 stopped | |
| 2 transition | both states |
| 3 entered, 4 left | the state |
| 5 custom event | its text |
| 6 endless | It ran in an endless loop and was stopped. |
| 7 flag, 8 number, 9 text | An input has changed: its name, the old value and the new one. Numbers are the bits of an `f32`. |
| 10 fired | the event |
| 11 open a URL | URL and target |
| 12 other animation | A state shows the animation with this id. Nothing continues until operation 13. |
| 13 background | `0xRRGGBBAA`, or 0 |
| 14 moves | 0 stands still, 1 plays, 2 is in transition from one state to the next. 0 and 1 are followed by: loops (0 for forever), bounce (0 or 1), the bits of the speed, the bits of the first frame, and the bits of the frame after the last one. If the last two are the same number, the whole animation plays. During 2, the frames from `bl_tick` have no meaning. |

## State machines of compiled files

`rig.wasm` (`blood/rig`) runs the state machine of a compiled file. It has its own memory, with `blood_alloc` and `blood_free`.

| Export | What it does |
|---|---|
| `rg_open(data) -> u64` | Reads the bytes that the build has put into the file. Returns a handle, or 0 if they can't be read. |
| `rg_close(h)` | Frees it. |
| `rg_cues(h) -> i32` | What to listen to, as `bl_machine` returns it for op 0. |
| `rg_call(h, op, a, b, name, value, out) -> i32` | The operations 2 to 14 and 16 to 21 of `bl_machine`, with the same numbers and results. For the pointer, `a` and `b` are a point of the picture, not of the canvas. |
| `rg_command(h, cmd, a, b) -> i32` | A [command](#commands) for the clock of the state machine. |
| `rg_tick(h, now_ms, out) -> i32` | Moves the clock. Writes the frame and the finished loops into `out`. Returns the bits of `bl_tick` for looped, completed and playing. |

The host shows the frame with `tn_command`. After op 10, op 15 gives the last requested theme name as UTF-8.
It returns the byte count and clears the name when `out` has room. The host applies the compiled color slots.
Blends and switches to other animations stay with the engine.

`bc_acts(h, src, name)` of the compiler makes those bytes from the archive `src`. It returns their length, 0 if the archive has no such state machine, or a negative number with the reason as text.

## Traps

JavaScript sees a trap as `WebAssembly.RuntimeError`. The stack is not unwound, so everything that the call was working on is lost. That animation returns `-1` from then on.
Unload it to free its id. The others are not affected, and shared buffers are replaced on the next call.

The memory of that animation and the stack space of the call are not recovered. Create a new instance after a handful of traps. Do it at once if a trap comes with "memory access
out of bounds", or if a healthy animation starts to fail.
