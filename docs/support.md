# What Bloddie supports

Bloddie is an optimizer for animations. For each file, the build decides by itself what your page gets, and tells you if it can't handle the file. Use this page to check a feature before you ask your designer for it.

- [Lottie files](#lottie-files), next to lottie-web and dotlottie-web
- [Rive files](#rive-files), next to Rive's own players
- [What the build makes of a feature](#what-the-build-makes-of-a-feature)
- [How we checked this](#how-we-checked-this)

| In the tables | Means |
|---|---|
| yes | It works. |
| partly | It works with a limit. The cell says which. |
| no | The player leaves it out, or can't play the file. |
| not tested | We don't know. |

## Lottie files

- **lottie-web** is its normal version with the SVG renderer. "Not in `light`" means that the smaller version, `lottie_light`, can't do it.
- **dotlottie-web** draws with ThorVG.

**Most effects and layer styles give no message.** If Bloddie doesn't know an effect, a layer style or a light, it leaves it out, and the build doesn't tell you. So check these in the tables, and look at the result.

### Shapes

| Feature | Bloddie | lottie-web | dotlottie-web |
|---|---|---|---|
| Paths, rectangles, ellipses, stars | yes | yes | yes |
| Gradients with transparency, dashed lines | yes | yes | yes |
| Trim paths, repeater, round corners | yes | yes | yes |
| Pucker and bloat, zigzag, offset paths | yes | yes | yes |
| Merge paths: subtract, intersect | yes | no | no |
| Twist | yes | no | no |

### Layers

| Feature | Bloddie | lottie-web | dotlottie-web |
|---|---|---|---|
| Parents, precompositions, time remapping, time stretch | yes | yes | yes |
| A layer that turns along its path (auto-orient) | yes | yes, not in `light` | yes |
| Mattes by transparency (alpha), also inverted | yes | yes | yes |
| Mattes by brightness (luma) | yes | partly: not inverted | yes |
| Masks: add, subtract, intersect | yes | yes | yes |
| Masks: darken, difference | yes | no: they act like "add" | yes |
| Masks with soft edges (feather) | yes | no | no |
| Blend modes of layers, such as Multiply and Overlay | yes | yes | yes |
| Blend mode Add | yes | no | yes |
| Blend mode Hard Mix | yes | no | no |
| Blend mode of a single fill | yes | yes | no |
| Motion blur | yes | no | no |
| Layers that turn in 3D, without a camera | yes | yes | yes |
| Cameras | partly: some files look wrong | no: the file doesn't play. Its `html` renderer has cameras | no: the picture has no perspective |
| Lights | no | no | not tested |

### Effects and layer styles

| Feature | Bloddie | lottie-web | dotlottie-web |
|---|---|---|---|
| Fill, Tint, Tritone | yes | yes, not in `light` | yes |
| Gaussian Blur | yes | yes, not in `light` | yes |
| Drop Shadow | yes | partly: the layer's edge can cut it off, unless you set `filterSize`. Not in `light` | yes |
| Stroke | yes | yes, not in `light` | partly: the layer disappeared in our test |
| Levels (individual controls), Set Matte, Transform | yes | yes, not in `light` | no |
| Other color effects: Levels (the simple one), Hue/Saturation, Brightness & Contrast, Invert, Black & White, Threshold | yes | no | no |
| Wipes: Linear, Radial, Venetian Blinds | yes | no | no |
| Effects that bend or repeat: Corner Pin, Bulge, Motion Tile, Displacement Map, Wave Warp | yes | no | no |
| Gradient Ramp, Glow, Fractal Noise, Directional Blur | yes | no | no |
| Layer styles: shadows, glows, stroke, satin, color and gradient overlay | yes | no | no |
| Layer style Bevel and Emboss | no | no | no |

The names of all effects that Bloddie knows are at the top of [`effects.blood`](../blood/eval/effects.blood) and in [`effects_rare.blood`](../blood/eval/effects_rare.blood). It leaves out all others.

### Text

| Feature | Bloddie | lottie-web | dotlottie-web |
|---|---|---|---|
| Letters saved in the file ("Glyphs") | yes | yes | yes |
| A font inside the file | yes | yes | yes |
| A font installed on the visitor's device | yes | yes | no: it uses its own font. You can add yours with `registerFont()` |
| Web fonts of your page | no: [give the font to the build](../packages/vite/README.md#use-your-own-fonts) | yes | no: use `registerFont()` |
| Text boxes with line breaks, outlines, letter spacing | yes | yes | yes |
| Text that moves letter by letter | yes | yes | partly: only with letters saved in the file |
| Blur letter by letter | yes | no | no |
| Text on a path | yes | yes | partly: only with letters saved in the file, and in the wrong place in our test |
| Arabic | yes | no: the letters are separate and in the wrong order | no |
| Emoji | yes | yes | no |

### Expressions

| Feature | Bloddie | lottie-web | dotlottie-web |
|---|---|---|---|
| Expressions | yes, [with some limits](expressions.md#not-supported) | yes, not in `light` | partly: [ThorVG says about 75%](https://github.com/thorvg/thorvg/wiki/Lottie-Support) |
| `loopOut('offset')` | yes | yes, not in `light` | no |
| Expressions that change the font size or style of a text | yes | no | no |
| Works without `unsafe-eval` in your Content-Security-Policy | yes | no: it uses `eval` | yes |

### Images and sound

| Feature | Bloddie | lottie-web | dotlottie-web |
|---|---|---|---|
| PNG, JPEG and WebP images | yes | yes | yes |
| SVG images | yes | yes | no |
| Sound | yes, [if you turn it on](../packages/player/README.md#play-sound) | partly: you have to add Howler.js or your own audio code | yes |

The build and `optimize()` can shorten the download for both compiled files and the engine.
They [compress PCM to FLAC](decisions/0014-compiled-sound.md#compress-pcm-at-build-time) for ordinary mono and stereo WAV or AIFF files.
They keep compressed clips and external URLs as supplied. The browser has to support the resulting audio format.

### Files, themes and scripts

| Feature | Bloddie | lottie-web | dotlottie-web |
|---|---|---|---|
| `.lottie` files | yes | no | yes |
| State machines and themes in `.lottie` files | yes, but no state machines of dotLottie version 1 | no | yes |
| Change a color, a size or an image from a script | partly: only if the file has a slot for it | no: it shows slots, but has no method to change them | partly: only if the file has a slot for it |
| Change a text from a script | partly: only if the file has a slot for it | yes, any text, with `updateDocumentData()` | partly: only if the file has a slot for it |
| Play a part by the name of its marker | yes | yes | yes |

## Rive files

Bloddie plays about 7 in 10 `.riv` files. If it can't play yours, the build tells you why. There are two exceptions: [information for screen readers](#text-sound-and-people) and keyboard focus can be missing without a message.

If only the state machine is the problem, the build says so. You can then play the first animation without it: add `state-machine="false"`.

- **Rive canvas** is `@rive-app/canvas`. **Rive webgl2** is `@rive-app/webgl2`.
- `@rive-app/canvas-lite` is smaller. It has no text, layouts, sound, scripts or soft edges.

### Drawing

| Feature | Bloddie | Rive canvas | Rive webgl2 |
|---|---|---|---|
| Shapes, lines, linear and radial gradients, dashes, trimmed paths, clipping | yes | yes | yes |
| Lines inside or outside of an edge | yes | yes | yes |
| Soft edges ("feather") | yes | yes, without dithering | yes |
| Bones, meshes, constraints, joysticks, draw order | yes | yes | yes |
| Images in the file | yes | yes | yes |
| Images and fonts outside of the file | no | yes | yes |
| Images as a fill | no | yes | yes |
| Angular gradients | no | yes | yes |
| Additive blending | no | partly: always at full strength | yes |
| N-slicing | no | yes | yes |
| Layer masks, artboards as a fill | no | no | yes |
| Bitmap cache | no: the file doesn't play | no: it draws without the cache | yes |

### State machines and data

| Feature | Bloddie | Rive canvas | Rive webgl2 |
|---|---|---|---|
| State machines with inputs, blends, listeners and events | yes | yes | yes |
| Artboards inside of other artboards | partly: your script can't set their inputs | yes | yes |
| An artboard other than the first one | partly: only with [`optimize()`](optimize.md#choose-what-plays-in-a-riv-file) or the command line | yes | yes |
| Data binding with numbers, flags, triggers, colors and choices | partly: not all formulas, and no values that slowly follow another one | yes | yes |
| Data binding with images, fonts and artboards | no | yes | yes |
| Lists | partly: only if they always have the same things in them | yes | yes |
| Animations that change which image is shown | no | yes | yes |
| Keyboard, gamepad and focus | no | yes | yes |
| Scripts | no | yes | yes |
| 3D and shaders (GPU Canvas) | no | no | yes, but Rive calls it experimental |

### Layouts

| Feature | Bloddie | Rive canvas | Rive webgl2 |
|---|---|---|---|
| Rows and columns | yes | yes | yes |
| Layouts that follow the size of the page (`Fit.Layout`) | no | yes | yes |
| Layouts that glide to a new size, grids, scrolling | no | yes | yes |
| Layouts from right to left | no | yes | yes |

### Text, sound and people

| Feature | Bloddie | Rive canvas | Rive webgl2 |
|---|---|---|---|
| Text in a font of the file, also when an animation changes it | partly: at most 64 different texts in one place | yes | yes |
| Text that your script sets | no | yes | yes |
| Counters and other numbers that can become anything | no | yes | yes |
| Text along a path, text that ends with dots | no | yes | yes |
| Arabic and other scripts whose letters join | no | yes | yes |
| Fields that people type into | no | yes | yes |
| Sound | [embedded MP3, FLAC and WAV, if you turn sound on](../packages/rive/README.md#play-sound) | yes | yes |
| Information for screen readers ("semantics") | no: the file plays without it, and the build doesn't tell you | yes | yes |
| [Rive's watermark](../packages/rive/README.md#play-a-free-plan-export) | yes, before playback | yes | yes |

## What the build makes of a feature

The build chooses between CSS, a compiled file and the full engine for each animation. Original and compiled Lottie files can share a page. They use one worker and one renderer. [What these are](../packages/vite/README.md#what-the-build-does).

| Your Lottie file has | What you get |
|---|---|
| Effects | A compiled file or the engine, not CSS |
| Rare effects, such as Glow or Fractal Noise | Mostly the engine |
| Layer styles, mattes by brightness | Often a compiled file, sometimes the engine |
| Text in a font that the build has | The build turns it into shapes. No engine needed |
| Text in a font that the build doesn't have | The engine |
| Arabic, Hebrew, Hindi or emoji | The engine |
| Sound that you turn on | Compiled files and the engine |
| A state machine on an HTML tag or in a script import | A compiled file. Blends, switches to another animation and themes beyond solid colors need the engine. |
| Slots for solid colors that a script changes | CSS or a compiled file |
| Other slots that a script changes | The engine |

A `.riv` file never needs the full engine. If it plays the same way each time, it becomes CSS or a compiled file. If it reacts to people or to your script, it gets a player of its own.

The report of the build tells you what it chose for each file, and why.

## How we checked this

On 2026-12-29, with these versions:

| Player | Version |
|---|---|
| Bloddie | 0.2.0, from this repository |
| `lottie-web` | 5.13.0 |
| `@lottiefiles/dotlottie-web` | 0.85.0, with its normal (not WebGL) version |
| `@rive-app/canvas`, `@rive-app/webgl2` | 2.61.0 |

- **Lottie, how it looks:** we drew over 100 small files in Chromium with all players, most of them once with the feature and once without it. Then we looked at the pictures. Some files are ours, others are from the tests of Skottie and LottieFiles. A "yes" means that the feature works in such a file. It doesn't mean that every pixel is right.
- **Lottie, everything else:** from the source of lottie-web, the types of dotlottie-web, and the tests of Bloddie. We didn't listen to the sound of the other players.
- **Rive, Bloddie:** from its source, and from what the compiler says about 3,732 public files. 2,628 of them play.
- **Rive, its own players:** from [Rive's list of features](https://rive.app/docs/feature-support) and its documentation. We only drew soft edges ourselves.

Other players change, too. If a cell is wrong or old, please tell us.
