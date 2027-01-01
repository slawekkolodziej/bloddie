# The player

This page explains the `<bloddie-player>` tag, its options, and how to control an animation from a script.

**Do you have a build tool?** Use the plugin for [Vite](../vite), [Rspack, Rsbuild, webpack](../rspack), [esbuild](../esbuild), [Bun](../esbuild/bun) or [Astro](../astro). It makes the files smaller and picks the player. Without it everything works, but each animation gets the full engine. The options on this page are the same with and without a plugin.

## Play an animation, once or in a loop

```html
<script type="module">
  import 'bloddie/element'
</script>

<bloddie-player src="hello.json" autoplay loop width="400" height="300"></bloddie-player>
```

- `src` is the URL of a `.json` or `.lottie` file.
- Set the size with CSS. `width` and `height` only set the aspect ratio, so that the page doesn't jump when the file arrives.
- Leave out `loop` to play the animation once. `loop="3"` plays it three times.
- Leave out `autoplay` to start it from a script.

## Options

Most animations only need `autoplay` and `loop`. The player loads an animation shortly before it is visible, and pauses it when it is out of view.

Write options as attributes: `frameRate` becomes `frame-rate="file"`, `segment` becomes `segment="10,60"`, `align` becomes `align="0.5 1"`.

| Option | Default | What it does |
|---|---|---|
| `src` | | The file. In scripts it can also be Lottie JSON (text or object) or bytes. A URL is fastest. |
| `autoplay` | `false` | Starts by itself. |
| `loop` | `false` | `true` repeats forever. A number is how many times to play. |
| `speed` | `1` | `2` is twice as fast. |
| `direction` | `1` | `-1` plays backwards. |
| `bounce` | `false` | Plays forwards, then backwards. |
| `segment` | `null` | Plays only a part: `[start, end]` in frames, or the name of a marker. |
| `fit` | `'contain'` | Like CSS `object-fit`. |
| `align` | `[0.5, 0.5]` | Like CSS `object-position`, from 0 to 1. |
| `theme` | `null` | [A theme](#change-colors) of a `.lottie` file. |
| `sound`, `volume` | `false`, `1` | [Plays the sounds](#play-sound) in the file. `volume` goes from 0 to 1. |
| `stateMachine` | from the file | [A state machine](#use-a-state-machine) of a `.lottie` file. |
| `openUrls` | `false` | Lets a state machine open links. |
| `priority` | `'low'` | `'high'` [loads this animation first](#load-an-important-animation-first). |
| `preload` | `'300px'` | How close to the visible part of the page loading starts. |
| `offscreen` | `'pause'` | What happens when the animation is scrolled out of view. `'continue'` lets time pass without drawing. `'render'` keeps drawing. |
| `hiddenTab` | `'pause'` | The same for a hidden browser tab: `'pause'` or `'continue'`. |
| `reducedMotion` | `'respect'` | Visitors who ask for less motion see a still: a picture of one frame. `'ignore'` plays anyway. |
| `frameRate` | `'display'` | `'file'` uses the frame rate of the file. A number is a maximum. |
| `maxPixelRatio` | `2` | Maximum canvas pixels per CSS pixel. |
| `maxPixels` | `8294400` | Maximum pixels of the canvas. |
| `adaptiveResolution` | `true` | Draws fewer pixels while the device is too slow. `false` always draws all of them. |

A `.lottie` file can set `autoplay`, `loop`, `speed`, `direction` and `bounce` itself. Your options win. The tag only starts by itself if it has the `autoplay` attribute.

## Control an animation from a script

```html
<bloddie-player id="hero" src="hello.json" width="400" height="300"></bloddie-player>

<script type="module">
  import 'bloddie/element' // leave this out if you use a plugin

  const hero = document.getElementById('hero')
  hero.addEventListener('complete', () => console.log('done'))
  hero.play()
</script>
```

The tag has `play()`, `pause()` and `stop()`. Everything else is on `hero.player`, for example `hero.player.seek(30)`. To change an option, change the attribute.

You can also use your own canvas:

```js
import { Player } from 'bloddie'

const player = new Player(canvas, { src: 'hello.lottie', autoplay: true, loop: true })
player.on('ready', (info) => console.log(info.duration, info.markers))
```

The player draws the canvas in a worker. You can't call `getContext()` on that canvas yourself.

### Methods

They also work before the file is loaded.

| Method | What it does |
|---|---|
| `play()`, `pause()`, `stop()` | |
| `seek(frame)` | Goes to a frame. |
| `set(options)` | Changes options. `src`, `autoplay`, `preload` and `priority` can't change. |
| `setSpeed(n)`, `setSegment(s)` | Short forms of `set()`. |
| `setSlot(name, value)` | [Changes a color](#change-colors) or another slot. |
| `on(event, handler)` | Listens to an event. Returns a function that stops listening. |
| `destroy()` | Stops the animation and frees its memory. You can use the canvas for a new `Player`. |

### Events

`player.on()` gives you the value. With `addEventListener()` it is in `event.detail`.

| Event | Value |
|---|---|
| `ready` | Information about the file: `duration` in seconds, `width`, `height`, `frameRate`, `firstFrame`, `lastFrame`, `markers`, `themes`, `settings`, `background` and `warnings`. |
| `loop` | How many times it has played. |
| `complete` | None. It has played to the end. |
| `frame` | The frame number. |
| `error` | An `Error`. |

- `warnings` lists the parts of the file that Bloddie can't show.
- `settings` has the options that a `.lottie` file sets itself.
- `background` is the background color that a `.lottie` file asks for. Bloddie doesn't draw it.
- With `offscreen: 'continue'`, you get the missed events when the animation is visible again.

## React, Vue and Svelte

Each has a `<Bloddie>` component. It takes the options above as props.

Use the component together with the plugin of your build tool. [This example](../vite#react-vue-and-svelte) shows both. The examples below work without a plugin, so they use a URL and the full engine.

React 18 and 19:

```jsx
import { useRef } from 'react'
import { Bloddie } from 'bloddie/react'

export function Hero() {
  const hero = useRef(null)
  return (
    <>
      <Bloddie ref={hero} src="/hello.json" autoplay loop width={400} height={300} className="hero" onComplete={() => console.log('done')} />
      <button onClick={() => hero.current.player.seek(0)}>Again</button>
    </>
  )
}
```

Vue 3.5:

```vue
<script setup>
import { useTemplateRef } from 'vue'
import { Bloddie } from 'bloddie/vue'

const hero = useTemplateRef('hero')
</script>

<template>
  <Bloddie ref="hero" src="/hello.json" autoplay loop :width="400" :height="300" class="hero" @complete="console.log('done')" />
  <button @click="hero.player.seek(0)">Again</button>
</template>
```

Svelte 5:

```svelte
<script>
  import { Bloddie } from 'bloddie/svelte'

  let hero = $state()
</script>

<Bloddie bind:element={hero} src="/hello.json" autoplay loop width={400} height={300} class="hero" oncomplete={() => console.log('done')} />
<button onclick={() => hero.player.seek(0)}>Again</button>
```

- **Refs:** in React and Svelte you get the `<bloddie-player>` tag. In Vue you get `player`, and the tag is in `$el`.
- **Events** get the value itself, not an event object. In React, use `onReady`, `onLoop`, `onComplete`, `onFrame`, `onError`, and state machine events such as `onStateMachineTransition`. In Vue, use `@ready`, `@complete`, or `@state-machine-transition`. In Svelte, use lowercase names such as `onready`, `oncomplete`, and `onstateMachineTransition`.
- **Changing props** changes the running animation. `autoplay`, `preload` and `priority` only count at the start. Use `play()` and `pause()` later. A new `src` creates a new tag.
- **Server rendering** works. If the animation starts before the framework is ready, you still get `ready`, `complete` and `error`. You may miss `loop` events.

### Next.js

Use the React component with a URL. Put the file into `public/`. It works in server components, with Turbopack and with webpack. The build plugins are not tested with Next.js.

### With a plugin

[Import the animation](../vite#react-vue-and-svelte) instead of using a URL. The import also loads the player.

Do you still need a URL as `src`? Then add this line once, in code that runs in the browser:

```js
import 'bloddie/element'
```

You can play original and compiled files together. They share one worker, one WebAssembly memory and one renderer.

## Change colors

You can change a color if the file has a slot for it. A slot is a named value that the designer sets up. Colors are red, green and blue from 0 to 1:

```js
hero.player.setSlot('accent', { k: [1, 0, 0] })
hero.player.setSlot('accent', null) // back to the color in the file
```

A `.lottie` file can also have themes. Set one with `theme="dark"`. The `ready` event lists them in `info.themes`.

## Play sound

Add `sound` to play the sounds in a file:

```html
<bloddie-player src="party.json" autoplay loop sound width="400" height="300"></bloddie-player>
```

Browsers only allow sound after a click, a tap or a key press on the page. Until then, the animation plays silently. Then the sound joins at the right place.

For a button that turns the sound on, start with `sound: false`. This prepares the sound, so that the first click also works in Safari:

```js
const player = new Player(canvas, { src: 'party.json', autoplay: true, sound: false })
button.onclick = () => player.set({ sound: true })
```

- You only hear sound while the animation is visible and plays forwards. Another `speed` changes the pitch.
- Sounds can be in the JSON, in the `.lottie` file, or in files next to the JSON. A sound can have up to 16 MB. MP3 works in every browser.
- If a sound can't be loaded, the animation plays without it. The console shows a warning.
- In an `<iframe>`, the visitor has to click inside the frame. If both pages have the same origin, you can pass a click on: `frame.contentWindow.dispatchEvent(new Event('pointerup'))`. For other origins, `allow="autoplay"` helps in some browsers.
- Wireless headphones play sound late. Bloddie corrects this, except for a sound that starts with a click.

With a plugin, use `?bloddie&sound` for an import. A compiled player loads sound separately when you turn it on.
See [Sound with a plugin](../vite#sound).

## Use a state machine

A `.lottie` file can have state machines. They decide which part plays when someone clicks, moves the pointer, or when your code changes an input.

```html
<bloddie-player src="toggle.lottie" state-machine="switch" width="200" height="100"></bloddie-player>
```

```js
const player = new Player(canvas, { src: 'toggle.lottie', stateMachine: 'switch' })
player.on('stateMachineStateEntered', ({ state }) => console.log(state))
player.stateMachineSetInput('on', true) // true, a number or a text, whatever type the input has
player.stateMachineFireEvent('reset')
```

- `state-machine` without a name uses the one the file starts with, or else the first one.
- Some files start a state machine by themselves. Turn it off with `state-machine="false"` or `stateMachine: null`.
- The build compiles a tag with a state machine like any other. Its compiled file has that one state machine. To start another one from a script, add `render="engine"`.
- While a state machine runs, it controls `speed`, `direction`, `loop`, `bounce` and `segment`. `autoplay` has no effect. `play()`, `pause()` and `seek()` work until the next state.
- `stateMachineStart(name)` and `stateMachineStop()` start and stop it. After a stop, the animation stays where it is, and your options count again.
- Links are blocked. Allow hosts with `open-urls="example.com"` or `openUrls: ['example.com']`. `true` allows all. A link only opens right after a click or a key press.

| Event | Value |
|---|---|
| `stateMachineStart`, `stateMachineStop` | |
| `stateMachineTransition` | `fromState`, `toState` |
| `stateMachineStateEntered`, `stateMachineStateExit` | `state` |
| `stateMachineCustomEvent` | `eventName` |
| `stateMachineInputFired` | `inputName` |
| `stateMachineBooleanInputValueChange`, `stateMachineNumericInputValueChange`, `stateMachineStringInputValueChange` | `inputName`, `oldValue`, `newValue` |
| `stateMachineError` | `error` |

If you design state machines, read [how Bloddie runs them](../../docs/state-machines.md).

## Load an important animation first

Normally the rest of the page loads first. On a slow connection, an animation at the top of the page can start late. Add `priority` to load it before the photos:

```html
<bloddie-player src="hero.json" autoplay loop priority width="400" height="300"></bloddie-player>
```

- Use it for one animation that is visible when the page opens.
- The photos of the page load later. Leave `priority` out if a photo is more important.
- Let browsers cache `worker.js`. With `no-store` they download it twice. With `max-age=0` you may gain nothing.
- Some servers ignore the priority of a download. There, nothing changes.

[The architecture notes](../../docs/architecture.md#an-animation-that-is-the-first-thing-to-see) have measurements, and a script for the `<head>` that is even faster.

## Fix wrong fonts

Bloddie looks for a font in this order:

1. letters or a font inside the animation
2. a font file that the animation links to
3. a font that is installed on the visitor's device

It can't use the web fonts of your page. If text looks wrong, export the animation from After Effects again and turn on "Glyphs". Then the letters are in the file. With a plugin, you can also [use your own font files](../vite#use-your-own-fonts).

## Set up your bundler or server

Vite 8, webpack and pages without a bundler need no setup. For Vite 6 and 7, use [the plugin](../vite) or this:

```js
// vite.config.js
export default { optimizeDeps: { exclude: ['bloddie'] } }
```

If you host the files yourself, keep all files of `dist/` together. The player loads some of them only when an animation needs them. Keep `engine.wasm` and its readers next to the worker. If a reader is missing, its file cannot open. When an optional drawing module is missing, the player reports the omitted feature in `info.warnings`.

If the worker or the engine has another URL, set it before the first animation loads:

```js
import { configure } from 'bloddie'
configure({ workerUrl: '/static/worker.js', wasmUrl: '/static/engine.wasm' })
```

If you use the components for React, Vue or Svelte without a plugin, import `configure` and `stats` from `bloddie/optimized` instead.

### Content-Security-Policy

You need `script-src 'self' 'wasm-unsafe-eval'` and `worker-src 'self'`. Add the hosts of your animations to `connect-src`.

| If you | Add |
|---|---|
| load Bloddie from another origin, such as a CDN | `blob:` to `worker-src` |
| have animations with SVG images inside | `data:` to `img-src` |

You don't need `unsafe-eval` or inline styles. If you changed your bundler's setting for inlining files as `data:` URLs, exclude the files of this package.

## Browsers

Bloddie needs Chrome 103, Firefox 114 or Safari 16.4. In Safari 16, give your own canvas a size in CSS. Older browsers show no animation, and you get an `error` event. You can import the package on a server. It does nothing there.

## Known issues

These are browser limits, not bugs in Bloddie.

- **Safari on iOS over HTTP:** test on an iPhone over HTTPS. On plain HTTP (outside `localhost`), iOS Safari turns off the JIT compiler for JavaScript and WebAssembly ([WebKit bug 324968](https://bugs.webkit.org/show_bug.cgi?id=324968)). That makes JavaScript about 7× slower and WebAssembly about 10× slower, so animations and audio stutter. Use HTTPS on your local network, for example with Tailscale Serve or a local certificate.
- **Firefox:** pause an animation before you copy its canvas, for example for a screenshot. Otherwise Firefox often freezes for 10 seconds.
- **Safari:** a small canvas that grows later stays at 2 megapixels.

## Sharpness and monitoring

- **Sharpness:** `adaptiveResolution` goes down to 0.7 of the width and height. Canvases over 2 megapixels start with 2 and can go down to about 1. An animation that stands still is always sharp.
- **Monitoring:** `await stats()` from `bloddie` gives you the drawing time, the number of frames, the memory, and in `scale` how sharp the least sharp animation is.
