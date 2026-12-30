<p><img src="docs/logo/logo-moves.svg" width="420" alt="bloddie"></p>

Bloddie optimizes Lottie and Rive animations in your build, as other tools do with images and scripts.

It turns each file into something lighter that looks the same. About 3 in 10 Lottie files become plain CSS and need no player. The build compiles most of the others for a small player. A worker draws them, so your page stays free for everything else.

This is pre-alpha: things can still break and change. Please don't use it in life support systems.

```sh
npm install bloddie
```

## Set it up

Use the plugin for your build tool. It makes the files smaller and picks the player. With Vite:

```js
// vite.config.js
import bloddie from 'bloddie/vite'

export default { plugins: [bloddie()] }
```

```html
<!-- index.html -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>
```

You don't need a script. The build also adds a picture of the first frame, so visitors see something at once.

**Do you use React, Vue or Svelte?** Add the component as well. [Here is a complete example](packages/vite#react-vue-and-svelte).

**No build tool?** Load the player from a CDN. Everything works, but the page has to read the original files, so it loads more:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/bloddie@0.2.0/dist/element.js"></script>

<bloddie-player src="hello.json" width="400" height="300" autoplay loop></bloddie-player>
```

Set the size with CSS, as for an image.

## What's inside

**1. For your build tool.** Pick one:

| | |
|---|---|
| [`bloddie/vite`](packages/vite) | Vite 6 to 8 |
| [`bloddie/rspack`](packages/rspack) | Rspack, Rsbuild and webpack 5 |
| [`bloddie/esbuild`](packages/esbuild) | esbuild 0.17 or later |
| [`bloddie/bun`](packages/esbuild/bun) | Bun 1.4 or later |
| [`bloddie/astro`](packages/astro) | Astro 7 |

**2. For your framework.** Use it together with the plugin:

| | |
|---|---|
| [`bloddie/react`](packages/vite#react-vue-and-svelte) | React 18 and 19 |
| [`bloddie/vue`](packages/vite#react-vue-and-svelte) | Vue 3.5 |
| [`bloddie/svelte`](packages/vite#react-vue-and-svelte) | Svelte 5 |
| [`bloddie/markup`](packages/vite#other-frameworks) | Writes the tag as text, for all others |
| [`bloddie/types`](packages/vite#typescript) | Types for imported animations |

**3. Without a build tool:**

| | |
|---|---|
| [`bloddie/element`](packages/player) | The `<bloddie-player>` tag |
| [`bloddie/riv`](packages/rive#without-a-build) | The same tag for `.riv` files |
| [`bloddie`](packages/player#control-an-animation-from-a-script) | The player for scripts, on your own canvas |

**4. For animations from a CMS or from your users:**

| | |
|---|---|
| [`bloddie/optimize`](docs/optimize.md) | Optimizes `.json`, `.lottie` and `.riv` files on your server |
| [`bloddie/optimized`](docs/optimize.md#other-frameworks) | Loads the player each optimized animation needs |
| [`npx bloddie optimize`](docs/optimize.md#on-the-command-line) | Optimizes Lottie and `.riv` files on your computer |

## What it plays

Most of what After Effects can export to Lottie, with expressions, effects, text and sound. In `.lottie` files, themes and state machines work, too. 3D with cameras is not reliable yet.

Bloddie also plays some [Rive files](packages/rive) (`.riv`). About 7 in 10 work today. The build tells you if yours does.

It needs Chrome 103, Firefox 114 or Safari 16.4.

## Numbers

A page with one small animation, next to [lottie-web](https://github.com/airbnb/lottie-web):

| | Download, zipped | Main thread busy, per second |
|---|---|---|
| Bloddie, as CSS | 6.9 KB | under 1 ms |
| Bloddie, compiled | 44.8 KB | under 1 ms |
| lottie-web light | 47.8 KB | 12 ms |
| lottie-web | 77.0 KB | 12 ms |
| Bloddie, original file | 95.4 KB | under 1 ms |

Playing the original file takes the most, so a build does that only for files that need it. Of 4,238 animations from live websites, 1,118 became CSS and 99 stayed as they were.

Measured in Chromium on 30 December 2026, on a processor slowed down four times, with [this script](packages/site/scripts/measure.ts). There are [more measurements](packages/visual), some from a phone.

## Building it

The engine is written in [Blood](https://blood-lang.org), a language about as new as this player. Install Blood and [mise](https://mise.jdx.dev), then:

```sh
mise install
mise exec -- blood pkg fetch
mise exec -- pnpm install
mise exec -- pnpm build
mise exec -- pnpm build:plugins
```

[How it works](docs/architecture.md) is where to start reading. [MIT License](LICENSE).
