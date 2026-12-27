# The plugin for esbuild

This plugin makes your Lottie animations lighter when you build your page. It has the same options as the [Vite plugin](../vite). It needs esbuild 0.17 or later, and Node 20.19 or 22.12 or later.

Do you use Bun? There is [a plugin for Bun](bun), which also finds animations in your HTML.

## Set it up

```sh
npm install bloddie
```

```js
// build.mjs
import * as esbuild from 'esbuild'
import bloddie from 'bloddie/esbuild'

await esbuild.build({
  entryPoints: ['main.js'],
  bundle: true,
  format: 'esm',
  outdir: 'dist',
  plugins: [bloddie()],
})
```

Then import an animation, and put it into the page:

```js
// main.js
import { markup } from 'bloddie/markup'
import hero from './hero.json?bloddie'

document.querySelector('#hero').innerHTML = markup(hero, { autoplay: true, loop: true })
```

The import also loads the player. You don't need another script. The build tells you what became of each animation.

The build chooses the smallest version that surely works: CSS with a small script that controls it, compiled files, or the full engine. To choose yourself, add `render`:

| Import | What you get |
|---|---|
| `./hero.json?bloddie` | What the build chooses. Start with this one. |
| `./hero.json?bloddie&render=raster` | A compiled file and a small player. If that isn't possible, the build stops and tells you why. |
| `./hero.json?bloddie&render=canvas` | A compiled file for [a smaller player](../vite#save-more-kilobytes-with-canvas). |
| `./hero.json?bloddie&render=css` | CSS without any script. `play()`, events and refs don't work. |
| `./hero.json?bloddie&render=engine` | The full engine. |

If your app also plays URLs that only exist at run time, for example from a CMS, add `import 'bloddie/element'`. Then the full engine plays all of them.

`.lottie` files work, too. Add `&sound` if visitors should hear the animation, or `&theme=dark` for one of its themes. Put them before `render`.

## React, Vue and Svelte

Use the component together with the plugin:

```jsx
// Hero.jsx
import { Bloddie } from 'bloddie/react'
import hero from './hero.json?bloddie'

export const Hero = () => <Bloddie src={hero} autoplay loop />
```

For Vue and Svelte, import `Bloddie` from `bloddie/vue` or `bloddie/svelte`. They need their own plugin next to this one. We tested `unplugin-vue/esbuild` and `esbuild-svelte`.

For TypeScript, add `/// <reference types="bloddie/types" />` to one of your source files. Write `render` at the end of the import.

## Animations in HTML

esbuild doesn't read HTML files. So a `<bloddie-player>` tag in a page stays as it is. Do one of these instead:

- **Put the animation there with a script**, as above.
- **Write the HTML with a script on your server or in your build.** Then visitors see a still, the picture of the first frame, before any script runs. Build that script with `platform: 'node'`, and the script for browsers without it. Use the same `publicPath` in both builds. Then both use the same file names:

```js
// page.js, for the build with platform: 'node'
import { markup } from 'bloddie/markup'
import hero from './hero.json?bloddie'

export const html = `<!doctype html>
<style>bloddie-player, bloddie-player > img { display: block; width: 100%; height: auto }</style>
${markup(hero, { autoplay: true, loop: true })}
<script type="module" src="/main.js"></script>`
```

The script for browsers has to import the same animation, because only that import loads the player: `import './hero.json?bloddie'`. With `render=css` you don't need it.

## Rive files

The plugin also plays some Rive files (`.riv`). Import them like a Lottie file: `./toggle.riv?bloddie`. You don't need `render`. [Rive files](../rive) says which ones play.

## Options

`bloddie()` takes [the options of the Vite plugin](../vite#options-of-the-plugin). For example, `bloddie({ images: false })` doesn't make images smaller. The option `css` has no effect here, because it is for tags in HTML.

## What doesn't work

- **Tags in HTML files** stay as they are. [Do this instead](#animations-in-html).
- **Your other plugins run twice in each build, if you import an animation.** The first time, this plugin reads your whole app to choose the player. This makes the build slower. It also matters if another plugin does more than change your code. For example, a plugin that writes files or counts modules in `onLoad` does so twice. What it does in `onEnd` happens only once.

## Details

- **One player for each page.** Don't combine `render=raster` or `render=canvas` with imports that need the full engine. The build stops if one entry point has both. CSS works with everything.
- **All entry points of a build share one compiled player.** It can play all animations of that build. If one page has a rare effect, the others get a slightly larger player, too. To avoid that, build that page on its own.
- **`splitting: true`** is best if you have several entry points. Without it, each has a copy of the player's script.
- **File names** follow `assetNames`, and URLs follow `publicPath`. Without `publicPath`, use `format: 'esm'`: then scripts find the files wherever they are. In other formats, the page has to be in the same folder as the files.
- **Watch and serve** work. The build runs again when you change an animation. Images next to a JSON file are only read again when the JSON file or a script changes.
- **Cache:** later builds use `node_modules/.cache/bloddie`. Keep that folder between builds on your CI server.

## Working on the plugin

Run `pnpm build && pnpm build:plugins` in the root. Then run `pnpm test` in this folder. The tests for all plugins are in [packages/core](../core).
