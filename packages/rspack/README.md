# bloddie/rspack

An Rspack plugin that puts Lottie animations into the page when it is built: as elements that only CSS moves, without any
script, or compiled into small files for a player without an engine. What allows neither is played by [bloddie](../player). All that has a player has a
picture of the first frame in the page from the start. It does what [bloddie/vite](../vite) does, whose README has all attributes and options. Also runs in Rsbuild, which is
made of Rspack, and in webpack 5. For Rspack and Rsbuild from 1.4 on, and webpack from 5.61 on.

```js
// rspack.config.js
import { rspack } from '@rspack/core'
import { BloddiePlugin } from 'bloddie/rspack'

export default { plugins: [new rspack.HtmlRspackPlugin({ template: './index.html' }), new BloddiePlugin()] }
```

```js
// rsbuild.config.js
import { BloddiePlugin } from 'bloddie/rspack'

export default { html: { template: './index.html' }, tools: { rspack: { plugins: [new BloddiePlugin()] } } }
```

```html
<bloddie-player src="./hero.json" autoplay loop fit="cover"></bloddie-player>
```

That is all: the page needs no script. The build says what became of each animation, and the development server does the same.

Compiling a file for the first time takes half a second for most. Later builds take it from `node_modules/.cache/bloddie`, which is worth keeping between
builds on a server.

`src` is relative to the template, or with a `/` at its start to the project or its `public` folder. Tags are found in:

| | |
|---|---|
| Rspack | templates of `HtmlRspackPlugin` |
| webpack | templates of `html-webpack-plugin`, and HTML files as entries (`entry: './index.html'`, tested with 5.114) |
| Rsbuild | its `html.template` |

A tag that a template only makes when it runs, say with a loop in EJS, is found as well. But then the page has to bring the player itself, with
`import 'bloddie/element'`; a warning says so.

## Images

PNG and JPEG images in animations get smaller in the build, mostly by two thirds: see [bloddie/vite](../vite#images), and
`new BloddiePlugin({ images: false })` if they should stay.

## React, Vue, Svelte and other scripts

```jsx
import { Bloddie } from 'bloddie/react' // or bloddie/vue, bloddie/svelte
import hero from './hero.json?bloddie&render=raster'

<Bloddie src={hero} autoplay loop fit="cover" />
```

That is all: the import brings the player. [bloddie/vite](../vite#react-vue-svelte-and-other-scripts) has the rest, which is the same here: what else an import can become, other
frameworks (`markup` is in `bloddie/markup`), and why a page can only have one player. Add `/// <reference types="bloddie/types" />` for TypeScript. Files are named by
`output.assetModuleFilename`. A page with compiled animations in its HTML and in its scripts loads one script of the player twice, 4.5 KB, as
these bundlers have no way to share it.

## Rive files

Some `.riv` files play, too. Use them like a Lottie file. [This page](../rive) says which ones play.

## Hot reload

A page loads again when one of its animations is edited, also if only its HTML has it. With HTML files as entries,
`webpack-dev-server` 5.2 fails unless `hot` and `client` are `false`, with or without this plugin.

## Working on it

`pnpm build && pnpm build:plugins`, then in this folder `pnpm example`. The tests are those of all adapters: `pnpm test` in
[packages/core](../core).
