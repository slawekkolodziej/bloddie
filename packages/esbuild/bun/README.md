# The plugin for Bun

This plugin makes your Lottie animations lighter when you build your page. It works like the [Vite plugin](../../vite) and has the same options. It needs Bun 1.4 or later.

## Set it up

```sh
bun add bloddie
```

```js
// build.mjs
import bloddie from 'bloddie/bun'

await Bun.build({
  entrypoints: ['./index.html'],
  outdir: './dist',
  plugins: [bloddie()],
})
```

```html
<!-- index.html -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>
```

Run `bun build.mjs`. You don't need a script in your page.

`src` is relative to the page. If it starts with `/`, it is relative to the project or its `public` folder.

[The build chooses the lightest version](../../vite#what-the-build-does) of each animation that looks the same: CSS, a compiled file, or the full engine. It tells you what it chose. Most people don't need any option.

## The development server

Add the plugin to `bunfig.toml`:

```toml
# bunfig.toml
[serve.static]
plugins = ["bloddie/bun"]
```

```js
// serve.mjs
import page from './index.html'

const server = Bun.serve({ routes: { '/': page }, development: true })
console.log(`${server.url}`)
```

This server plays all animations with the full engine, except those with `render="css"`. `.riv` files have their own player. So they look the same, but the page is larger than after a build.

For options, export the plugin from a file of your own, and use `plugins = ["./bloddie.js"]`:

```js
// bloddie.js
import bloddie from 'bloddie/bun'

export default bloddie({ images: false })
```

## A server with its pages

Build the server before you deploy it. Then its pages are as light as others:

```js
await Bun.build({
  entrypoints: ['./server.js'],
  outdir: './dist',
  target: 'bun',
  plugins: [bloddie()],
})
```

If you start `server.js` without a build, the pages work, but as in development.

## React, Vue and Svelte

Use the component together with the plugin:

```jsx
// Hero.jsx
import { Bloddie } from 'bloddie/react'
import hero from './hero.json?bloddie'

export const Hero = () => <Bloddie src={hero} autoplay loop />
```

For Vue and Svelte, import `Bloddie` from `bloddie/vue` or `bloddie/svelte`. They need their own plugin next to this one. We tested `unplugin-vue/bun` and `bun-plugin-svelte`.

The build also chooses what plays an import. [The README for esbuild](..#set-it-up) says how to choose yourself. It also explains TypeScript, and `markup()` for all other frameworks.

## Rive files

The plugin also plays some Rive files (`.riv`). Use them like a Lottie file, in a tag or in an import. [Rive files](../../rive) says which ones play.

## Options

`bloddie()` takes [the options of the Vite plugin](../../vite#options-of-the-plugin).

## What doesn't work

- **`bun build` on the command line** runs no plugins. Use `Bun.build()` in a script, as above.
- **Changed animations in HTML:** the development server reloads the page when you change an animation that a script imports. If only your HTML names the animation, save the HTML file, too. Bun doesn't let plugins watch files.
- **Tags that a script or a server creates** are not found. Import the animation there.
- **Your other plugins run twice in each build.** The first time, this plugin reads your whole app to choose the player. This makes the build slower. It also matters if another plugin does more than change your code. For example, a plugin that writes files or counts modules in `onLoad` does so twice. What it does in `onEnd` happens only once.

## Details

- **One player for each page.** Don't combine `render=raster` or `render=canvas` with something that needs the full engine. The build stops if a page has both. CSS works with everything.
- **File names** follow `naming`, and URLs follow `publicPath`.
- **A server and its scripts** use the same file names if both builds have the same `publicPath`.
- **Cache:** later builds use `node_modules/.cache/bloddie`. Keep that folder between builds on your CI server.
