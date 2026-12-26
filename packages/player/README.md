# bloddie

A Lottie player that stays off the main thread. One worker and one small WebAssembly engine draw every
animation on the page. Nothing is downloaded until an animation is about to scroll into view.

```html
<script type="module">
  import 'bloddie/element'
</script>

<bloddie-player src="hello.json" autoplay loop width="400" height="300"></bloddie-player>
```

Size the element with CSS. `width` and `height` only reserve the aspect ratio, so nothing shifts when
the file arrives. Every option below is an attribute in kebab-case: `frame-rate="file"`,
`segment="10,60"`, `align="0.5 1"`. The element fires `ready`, `loop`, `complete`, `frame`, `error`
and those of [state machines](#state-machines) as events with the value in `detail`, and `element.player` is the `Player` behind it.

## React, Vue and Svelte

A component for each, with the options below as props and the events `ready`, `loop`, `complete`, `frame`, `error` and those of [state machines](#state-machines) (`onStateMachineTransition`), whose handlers get the value itself. `src` is a URL, or what a
[plugin](../vite) makes of a file: compiled, CSS, or for the engine. All other props go to the element. Give `width` and `height` with a URL, so that nothing moves when the file arrives.

React 18 and 19, also in server components:

```jsx
import { Bloddie } from 'bloddie/react'

const hero = useRef(null)

<Bloddie src="/hello.json" autoplay loop width={400} height={300} ref={hero} className="hero" onComplete={() => next()} />
<button onClick={() => hero.current.player.seek(0)}>Again</button>
```

Vue 3.5:

```vue
<script setup>
import { useTemplateRef } from 'vue'
import { Bloddie } from 'bloddie/vue'

const hero = useTemplateRef('hero')
</script>

<template>
  <Bloddie src="/hello.json" autoplay loop :width="400" :height="300" ref="hero" class="hero" @complete="next" />
  <button @click="hero.player.seek(0)">Again</button>
</template>
```

Svelte 5:

```svelte
<script>
  import { Bloddie } from 'bloddie/svelte'

  let hero = $state()
</script>

<Bloddie src="/hello.json" autoplay loop width={400} height={300} bind:element={hero} class="hero" oncomplete={next} />
<button onclick={() => hero.player.seek(0)}>Again</button>
```

- `ref` in React and `bind:element` in Svelte give the `<bloddie-player>`, with `play()`, `pause()` and `stop()`, and the `Player` in `player`. In Vue the ref has `player`, and the
  element in `$el`.
- Another prop changes the animation while it plays. `autoplay`, `preload` and `priority` only count at the start: use `play()` and `pause()` later. Another `src` is a new element.
- CSS has neither `play()` nor `pause()`: without `autoplay` its first frame stands still, and turning that on starts it from the beginning.
- On a server they write the picture of the first frame, if a plugin has made one. The animation does not wait for the framework, so it may be over before that listens: `ready`, `complete`
  and the last `error` are told then, once each. What was missed of `loop` is not.
- Listening to `frame` costs a message per frame, and none while there is no handler.

**With one of the plugins, an import brings its player, and the component brings none.** So compiled files and CSS never load the engine because of it. There a URL needs one line more,
once, in code that runs in browsers: `import 'bloddie/element'`. The console says so if it is missing. A page can only have one player, so that line and compiled imports exclude each other,
and the build says that, too.

## From JavaScript

```js
import { Player } from 'bloddie'

const player = new Player(canvas, { src: 'hello.lottie', autoplay: true, loop: true })
player.on('ready', (info) => console.log(info.duration, info.markers))
player.on('error', (error) => showPlaceholder(error))
```

| Option | Default | |
|---|---|---|
| `src` | | URL of a `.json` or `.lottie`, JSON as text or object, or bytes. Prefer a URL: anything else passes through the main thread. |
| `autoplay` | `false` | |
| `loop` | `false` | `true`, or how many times to play |
| `speed`, `direction`, `bounce` | `1`, `1`, `false` | `direction: -1` plays backwards, `bounce` there and back |
| `segment` | `null` | `[start, end]` in frames, or the name of a marker |
| `theme` | `null` | the name of a theme of a `.lottie` file, one of `info.themes` |
| `fit`, `align` | `'contain'`, `[0.5, 0.5]` | like CSS `object-fit` and `object-position` |
| `frameRate` | `'display'` | `'file'` for the authored rate, or a number as a cap |
| `offscreen` | `'pause'` | `'continue'` lets time pass without drawing, `'render'` keeps drawing |
| `hiddenTab` | `'pause'` | or `'continue'` |
| `reducedMotion` | `'respect'` | shows a still instead of autoplaying; or `'ignore'` |
| `maxPixelRatio`, `maxPixels` | `2`, `8294400` | limits of the canvas resolution, which is what drawing costs. Compiled files with `render="canvas"` have `2073600` |
| `adaptiveResolution` | `true` | while the device cannot keep up otherwise, draws down to 0.7 of the pixels on each side before it draws fewer frames, and canvases of more than 2 megapixels down to about 1. Those begin with 2 until it is known what a frame costs. Whatever stands still is sharp. In Safari a canvas that was small and is enlarged later stays at 2 megapixels. `false` always draws all of them; as an attribute, `adaptive-resolution="false"` |
| `stateMachine` | what the file says | the name of a [state machine](#state-machines) of a `.lottie` file, `true` for its first one, or `null` for none |
| `openUrls` | `false` | whether a state machine may open web pages: `true`, or a list of hosts |
| `sound`, `volume` | `false`, `1` | plays the sounds in the file, [see below](#sound); `volume` is `0` to `1` |
| `preload` | `'300px'` | how far from the viewport loading starts |
| `priority` | `'low'` | `'high'` downloads before the photos of the page, [see below](#an-animation-that-is-the-first-thing-to-see); as an attribute, `priority` alone is enough |

A `.lottie` file can say how it wants to be played. That counts for `autoplay`, `loop`, `speed`, `direction`
and `bounce` where you leave them out, and is in `info.settings`. On the element, `autoplay` is only the
attribute. The color it wants behind it is in `info.background`; drawing that is up to you.

| Method | |
|---|---|
| `play()`, `pause()`, `stop()`, `seek(frame)` | work before the file is loaded, too |
| `set(options)` | changes any option but `src`, `autoplay`, `preload` and `priority` |
| `setSpeed(n)`, `setSegment(s)` | shorthands |
| `setSlot(name, value)` | overrides a slot, `{ k: [1, 0, 0] }`; `null` resets it |
| `stateMachineStart(name)`, `stateMachineStop()`, `stateMachineSetInput(name, value)`, `stateMachineFireEvent(name)` | [see below](#state-machines) |
| `on(event, handler)` | returns a function that stops listening |
| `destroy()` | frees everything; the canvas can be given to a new `Player` |

`frame` costs one message per frame, but only while somebody listens. With `'continue'`, events of the
time out of sight are delivered on return.

A canvas belongs to the worker once its animation loads, so it cannot have a context of its own.

## State machines

A `.lottie` file can have state machines: which part plays, and what clicks, the pointer, time or your code change about
that. They cost nothing until one is used, and then 24 KB once per page.

```html
<bloddie-player src="toggle.lottie" state-machine="switch" width="200" height="100"></bloddie-player>
```

```js
const player = new Player(canvas, { src: 'toggle.lottie', stateMachine: 'switch' })
player.on('stateMachineStateEntered', ({ state }) => console.log(state))
player.stateMachineSetInput('on', true) // a boolean, a number or a string, as the input has it
player.stateMachineFireEvent('reset')
```

`state-machine` alone takes the one that the file starts with, or its first. A file that names one to start with uses it
without being asked, which few do; `stateMachine: null` or `state-machine="false"` says no.

While a machine runs, it decides what plays: `autoplay` counts for nothing, and each state sets `speed`, `direction`, `loop`,
`bounce` and `segment` anew. `play()`, `pause()` and `seek()` work until the next state. After `stateMachineStop()` the animation stays
where it is, with your options again.

| Event | `detail` |
|---|---|
| `stateMachineStart`, `stateMachineStop` | |
| `stateMachineTransition` | `fromState`, `toState` |
| `stateMachineStateEntered`, `stateMachineStateExit` | `state` |
| `stateMachineCustomEvent` | `eventName`, from an action of the machine |
| `stateMachineBooleanInputValueChange`, and the same with `Numeric` and `String` | `inputName`, `oldValue`, `newValue` |
| `stateMachineInputFired` | `inputName` |
| `stateMachineError` | `error`: no such machine or input, or it went in circles and was stopped |

They have the names and details of dotlottie-web. Without a listener, no messages are sent, and errors go to the console.

- **Links** stay closed until you allow them: `openUrls: ['example.com']`, or `open-urls="example.com"`. Then only `http` and `https`, and
  only right after the user has clicked or pressed a key.
- **Sound**: with `sound`, each state is heard as it plays, and a blend is silent. Where a state goes on with the next frame, or with the same one at another speed, the sound goes on, too.
- **Again**: a state that is entered while it plays goes on, as in dotlottie-web. For a drum pad, or anything else that has to begin again with every press, let it say where:
  `"entryActions": [{ "type": "SetFrame", "value": 60 }]`, with the first frame of its segment.
- **On time**: what an event begins has begun when the page fired it, however long the way to the worker took. So a sound that starts a tenth of a second into its state is heard exactly a tenth of a second after `stateMachineFireEvent`, which is how to play in time with something else.
- **Clicks** and the pointer count on a layer where its box is, turned as the layer is. Masks and holes in it do not matter, nor do shapes without a
  fill or with a transparent one: those make a place to click. A layer that is hidden or transparent itself, or not on at that time, gets none.
- **Less motion**: machines run for who wants that, too, but states that loop for ever stand still on their first frame.
- **Out of sight** nothing happens, and time for the machine stands still.
- A blend from one state to the next moves points, colors and sizes from where they are to where the next state begins. As the specification
  has it, nothing else counts until that is over: dotlottie-web follows a change of mind in the middle. Meanwhile it is on no frame, so there are
  no `frame` events; the next one is where the state begins.
- A machine may have 8 MB of text, which is enough for tens of thousands of states, and listen to the pointer on 256 layers. With more layers, the rest does nothing and `info.warnings` says so.
- Exit actions also run where a global state leads on, which the specification has and dotlottie-web leaves out.
- State machines of dotLottie version 1 are not supported. dotlottie-web has dropped them, too.
- With a [plugin](../vite), a file whose machine is used gets the engine; the report of the build says so.

## Sound

A file with sound is silent until you say so, with `sound: true` or the attribute `sound`. Nothing is loaded for it before that.

```js
const player = new Player(canvas, { src: 'party.json', autoplay: true, sound: false })
button.onclick = () => player.set({ sound: true })
```

- Browsers allow sound only after a click, a tap or a key, anywhere on the page. Until then the picture plays alone, and then the sound joins it in the right place.
- In an `<iframe>` only what is clicked inside of it counts. From a page of the same origin you can pass a click on: `frame.contentWindow.dispatchEvent(new Event('pointerup'))`.
  In a frame from elsewhere the user has to click; `allow="autoplay"` spares that only in some browsers.
- Say `sound: false` if a button will turn it on: that loads 3.1 KB ahead, so that the first click is enough in Safari, too. Leave `sound` out if the page never uses it.
- It is heard only while the animation plays forwards and can be seen, also with `offscreen: 'continue'` and `hiddenTab: 'continue'`. Another speed changes the pitch.
- With wireless headphones, sound is ahead by what they take, so it fits the picture. Only what starts at a click cannot be: a short sound comes that much later, and of a long one the beginning is missing.
- Sounds can be in the JSON, in the archive, or in files next to the JSON, up to 16 MB each, in any format that the browser knows. MP3 works everywhere. One that cannot be
  loaded is left out, with a warning in the console.
- With a build plugin, an animation with `sound` gets the engine; compiled files and CSS are silent. The report says so. Sounds that are
  files next to the JSON are put into it, but only where somebody wants to hear them: a tag with `sound`, or an import with `&sound`. That way they are loaded before the picture shows, so a long
  one is better off in `public/`: if the JSON says where that is from the root of the site, `"u": "/sounds/"`, or with `https://…`, it stays a file of its own and the picture does not wait for it.
- Whether a file has sound, for a button that turns it on, is in what an import gives: `hero.sound` is `true` if there is something to hear. `info` does not say it, as finding out takes a look at the whole file.

## An animation that is the first thing to see

By default the rest of the page goes first. That gives the best largest contentful paint, but on a slow connection
an animation starts only when the photos are there. If it matters as much as they do, say so:

```html
<bloddie-player src="hero.json" autoplay loop priority width="400" height="300"></bloddie-player>
```

The player then downloads itself and that animation first. First motion and largest paint on a page with photos,
for a 2 KB animation, 1.6 Mbps, 150 ms and a slow device:

| | one photo | seven photos |
|---|---|---|
| default | 1287 ms, paint 816 | 3480 ms, paint 2280 |
| `priority` | 1083, 1208 | 1099, 2700 |
| script in the `<head>` | 920, 1204 | 927, 2692 |

- Use it for one animation that is visible when the page opens. If your largest paint is a photo and the animation only
  decorates it, leave it out.
- Those are for hosts that send first what browsers call urgent. On others it changes nothing.
- Let browsers cache `worker.js`: it is downloaded for the HTTP cache, then read from there. With `no-store` it is
  downloaded twice. If browsers have to ask again each time (`max-age=0`), some hosts let that answer wait
  behind the photos, and then nothing is gained. Files with a hash in their name can be cached for a year.

The stronger form is a script in the `<head>`, which needs the exact URLs of the files:
[docs/architecture.md](../../docs/architecture.md#an-animation-that-is-the-first-thing-to-see).

## Where the files come from

Vite 8, webpack and a plain `<script type="module">` need no configuration. Vite 6 and 7 lose the worker of packages in development, so they need
[the plugin](../vite), or this:

```js
// vite.config.js
export default { optimizeDeps: { exclude: ['bloddie'] } }
```

If the worker or the engine is
served from somewhere unusual, say so before the first animation loads:

```js
import { configure } from 'bloddie'
configure({ workerUrl: '/static/worker.js', wasmUrl: '/static/engine.wasm' })
```

Keep the files of the package together. Next to `engine.wasm` are its modules (`shapes.wasm`, `fx.wasm`,
`warp.wasm`, `rare.wasm`, `text.wasm`, `zip.wasm`, `images.wasm`, `expr.wasm`, `sound.wasm`, `machine.wasm`), next to `worker.js` are `fonts.js`, `images.js`, `score.js` and
`machine.js`, and next to `index.js` are `svg.js`, `sound.js` and `interact.js`. Each is
downloaded only when an animation needs it. If one is missing, the animation plays without that feature
and says so in the `warnings` of `ready`.

Text without embedded glyphs uses the font files the animation links to or carries, then fonts installed on the device.
Fonts that the page itself loads do not reach the worker.

SVG images inside an animation are drawn by the page, with a script that only such files load. If the page has a
`Content-Security-Policy`, they need `data:` in `img-src`; without it they are left out, with a warning.

Content-Security-Policy: `script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'`, and `connect-src` for
the animations. Loading the package from another origin adds `blob:` to `worker-src`. No `unsafe-eval`,
no inline styles. A bundler that is told to turn files of 4 KB and more into `data:` URLs has to leave out those of this
package, or such a policy blocks them. By default none does, and with a plugin for Vite, Rspack or Astro they always stay files.

## Browsers

Chrome 103, Firefox 114, Safari 16.4 (17 for a bare canvas without a CSS size). Without module workers
or WebAssembly SIMD there is an `error` event and no animation. Importing the package on a server does
nothing.

In Firefox, pause an animation before you copy its canvas, for a screenshot say. Copying a canvas while a
worker draws to it often freezes that browser for 10 seconds, whatever library draws.

`stats()` answers what the shared worker is doing: time spent, frames drawn, memory, and in `scale` how sharp the least
sharp animation is at the moment, 1 to 0.7.

## Development

```sh
pnpm build   # in the repository root: engine, bundles, types, size budgets
pnpm build:plugins # what the bundlers need, into the same package
pnpm test    # Playwright in Chromium, Firefox and WebKit
pnpm dev     # the demo
```
