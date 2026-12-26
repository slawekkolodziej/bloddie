<p><img src="docs/logo/logo-moves.svg" width="420" alt="bloddie"></p>

Bloddie plays Lottie files, the animations that designers export from After Effects, on web pages. A worker draws them, so your page stays free for everything else.

It comes with plugins for build tools, which turn each file into something lighter that looks the same. About one in four becomes plain CSS.

This is pre-alpha: things can still break and change. Please don't use it in life support systems.

```sh
npm install bloddie
```

## With Vite

```js
// vite.config.js
import bloddie from 'bloddie/vite'

export default { plugins: [bloddie()] }
```

```html
<!-- index.html -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>
```

There is no script to add. The first frame is in the page as a picture, so visitors see it before any player has arrived.

## Without a build

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/bloddie@0.0.0/dist/element.js"></script>

<bloddie-player src="hello.json" width="400" height="300" autoplay loop></bloddie-player>
```

The engine is downloaded when an animation is about to scroll into view. Size the element with CSS, like an image.

## What's inside

| Import | What it is |
|---|---|
| [`bloddie/vite`](packages/vite) | The plugin for Vite 6 to 8. |
| [`bloddie/rspack`](packages/rspack) | The same for Rspack, Rsbuild and webpack 5. |
| [`bloddie/astro`](packages/astro) | The same for Astro 7, with a component. |
| [`bloddie/react`, `/vue`, `/svelte`](packages/player#react-vue-and-svelte) | A component for each, with or without a plugin. |
| [`bloddie/element`](packages/player) | The `<bloddie-player>` tag, for pages without a plugin. |
| [`bloddie/riv`](packages/rive) | The same tag for `.riv` files. |
| [`bloddie`](packages/player#from-javascript) | The player for scripts. You bring a canvas, and can seek, change the speed or listen to events. |
| [`bloddie/markup`](packages/vite#react-vue-svelte-and-other-scripts) | Writes the tag as text, for frameworks without a component here. |
| [`bloddie/types`](packages/vite#react-vue-svelte-and-other-scripts) | Tells TypeScript what an imported animation is. |

## What it plays

Most of what After Effects can export to Lottie, with expressions, effects, text and sound. In `.lottie` files, themes and state machines work, too. 3D with cameras is not reliable yet.

Bloddie also plays some [Rive files](packages/rive), the ones that end in `.riv`. About one in three works today, and the build tells you if yours does.

It needs Chrome 103, Firefox 114 or Safari 16.4.

## Numbers

A page with one small animation, next to [lottie-web](https://github.com/airbnb/lottie-web):

| | Download, zipped | Main thread busy, per second |
|---|---|---|
| Bloddie, as CSS | 6.9 KB | under 1 ms |
| Bloddie, compiled | 45.1 KB | 1 ms |
| lottie-web light | 47.8 KB | 45 ms |
| lottie-web | 77.0 KB | 29 ms |
| Bloddie, full engine | 91.7 KB | 1 ms |

The full engine is the largest, so a build uses it only for files that need it. Of 4,255 animations from live websites, 1,124 became CSS and 103 needed the engine.

Measured in Chromium on 26 December 2026, on a processor slowed down four times, with [this script](packages/site/scripts/measure.ts). There are [more measurements](packages/visual), some from a phone.

## Building it

The engine is written in [Blood](https://blood-lang.org), a language about as new as this player. Install Blood and [mise](https://mise.jdx.dev), then:

```sh
mise install
mise exec -- pnpm install
mise exec -- pnpm build
mise exec -- pnpm build:plugins
```

[How it works](docs/architecture.md) is where to start reading. [MIT License](LICENSE).
