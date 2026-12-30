# Rive files

Bloddie also plays `.riv` files, the format of the [Rive](https://rive.app) editor. It can't play all of them yet: about 7 in 10 work today. The build tells you if yours does.

## With a plugin

Use a `.riv` file like a Lottie file. You need no other setup:

```html
<bloddie-player src="./toggle.riv" autoplay loop></bloddie-player>
```

This works with [Vite](../vite), [Rspack, Rsbuild and webpack](../rspack), and [Bun](../esbuild/bun). With [esbuild](../esbuild), import the file, as it doesn't read HTML. In [Astro](../astro), import it, too:

```astro
---
import Bloddie from 'bloddie/astro/Bloddie.astro'
import toggle from './toggle.riv?bloddie'
---
<Bloddie src={toggle} autoplay loop />
```

The build turns the file into something smaller and adds a still: a picture of its first frame. If Bloddie can't play the file, the build tells you why:

- A tag gets a warning. Visitors see nothing in its place.
- An import stops the build. In Astro, every animation is an import.

Lottie and `.riv` files can be on the same page. Each kind then loads a player of its own, when one of its files comes near the viewport.
The two players have most of their code in common. So the page downloads that part once, and a smaller file for each player.

## Without a build

Use this for development, or to preview an upload. The browser downloads a translator first, and then a player.
For production, use a build plugin, or [optimize each file once on your server](../../docs/optimize.md#choose-what-plays-in-a-riv-file).

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/bloddie@0.2.0/dist/riv.js"></script>

<bloddie-player src="toggle.riv" width="400" height="300" autoplay loop></bloddie-player>
```

With a bundler, write `import 'bloddie/riv'` instead. If you also have Lottie files on the page, add `bloddie/element` as well.

## Play sound

Files play silently by default. To hear embedded recordings, add `sound`:

```html
<bloddie-player src="./toggle.riv" sound volume="0.5"></bloddie-player>
```

For an import, use `./toggle.riv?bloddie&sound`. Pass `sound` to the component
or call `player.set({ sound: true, volume: 0.5 })` in a click handler.
With `optimize()`, use `attributes: { sound: true }`.

The browser may wait for a click. Sounds can overlap. The build keeps the recordings in
a separate `.score` file. It skips missing and hosted recordings and tells you about them.
For playback controls, see [Play sound](../player/README.md#play-sound).

## State machines

If the file has a state machine, it starts by itself. It also reacts to clicks and the pointer by itself. Your script can set its inputs and listen to its events, [as with Lottie files](../player#use-a-state-machine):

```js
const toggle = document.querySelector('bloddie-player')
toggle.player.stateMachineSetInput('on', true)
toggle.player.stateMachineFireEvent('reset') // a trigger
toggle.addEventListener('stateMachineCustomEvent', ({ detail }) => console.log(detail.eventName))
```

| Attribute | What you get |
|---|---|
| none | The state machine that the file starts with. |
| `state-machine="Name"` | Another one. |
| `state-machine="false"` | No state machine. The first animation plays. |

In imports, write it into the import: `./toggle.riv?bloddie&state-machine=Name`.

Visitors who ask for less motion only see the still. Nothing else is downloaded until your script uses the player. Listening to an event of the state machine counts as using it.

## Data binding

Set the values of a view model as you set inputs, by their names:

```js
toggle.player.stateMachineSetInput('price', 12) // a number
toggle.player.stateMachineSetInput('sold', true) // a flag
toggle.player.stateMachineSetInput('accent', '#ff8800') // a color, or '#ff880080' with opacity
toggle.player.stateMachineSetInput('size', 'large') // a choice
toggle.player.stateMachineFireEvent('refresh') // a trigger
```

For a model inside of another one, write both names: `card/price`.

- You need a state machine in the file. Without one, its values stay as they are.
- You get an event when a number, a flag or a trigger changes, but none for colors and choices.
- You can't set a value that a text shows, not even a number. The file only has the letters that it uses itself.

## Play a free-plan export

If the file asks for Rive's watermark and the host has a state machine, the player shows it once before playback.
It fits the watermark inside the artboard and fills the margins with black.
With sound enabled, only the watermark can make a sound until the host starts.
Seeking, changing speed or choosing another state machine won't skip it.
A paid-plan export has no watermark.

The HTML still shows the host artboard before playback. With reduced motion, you can keep that still.
When playback starts, the watermark plays in full. CSS alone cannot play these files.
Like Rive, the player skips the watermark if its artboard is missing, is the host itself or has no machine.
Rive gives a still artboard a state machine automatically.
If the watermark uses unsupported features, the player refuses the file.

## What plays

- Shapes, strokes, gradients, dashes, trimmed paths and clipping.
- Soft edges ("feather"). They look as in Rive's WebGL2 player.
- Images in the file, also on meshes that bend them. A plugin makes them smaller, as it does for Lottie files.
- Bones, constraints, joysticks and draw order.
- Layouts, also when an animation or a value changes them. They follow the size of the artboard, not that of the page.
- Files without an animation, as a picture.
- State machines with inputs, blend states, listeners and events.
- Text in the fonts of the file, also when an animation, a click or a value changes it. A text can show a number, too, if it has 64 values at most.
- Data binding with numbers, flags, triggers, colors and choices.
- Lists that always have the same things in them.
- Artboards inside of the first one, with their own animations and state machines. Your script can't set their inputs or hear their events.

## What doesn't play yet

- Images and fonts that are not in the file, and animations that change which image is shown.
- Text that your script sets, and text along a path or in scripts whose letters join, such as Arabic.
- Counters and other numbers in a text that can become anything.
- Lists that grow or shrink.
- Layouts that glide from one size to the next, grids, scrolling, and layouts from right to left.
- Values that slowly follow another one.
- Artboards other than the first one, unless you choose another with [`optimize()`](../../docs/optimize.md#choose-what-plays-in-a-riv-file).

## What won't play

- Files with scripts, 3D or games. They need Rive's own player.

[The feature table](../../docs/support.md#rive-files) compares this with Rive's own players.

Rive is a trademark of Rive, Inc. Bloddie is not made by them.
