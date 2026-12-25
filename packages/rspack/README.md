# @bloddie/rspack

An Rspack plugin that puts Lottie animations into the page when it is built: as elements that only CSS moves, without any
script, or compiled into small files for a player without an engine. What allows neither is played by [bloddie](../player). All that has a player has a
picture of the first frame in the page from the start. It does what [@bloddie/vite](../vite) does, whose README has all attributes and options. Also runs in webpack 5 and Rsbuild.

```js
// rspack.config.js
import { rspack } from '@rspack/core'
import { BloddiePlugin } from '@bloddie/rspack'

export default { plugins: [new rspack.HtmlRspackPlugin({ template: './index.html' }), new BloddiePlugin()] }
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
| Rsbuild | its `html.template`, with `tools: { rspack: { plugins: [new BloddiePlugin()] } }` |

A tag that a template only makes when it runs, say with a loop in EJS, is found as well. But then the page has to bring the player itself, with
`import 'bloddie/element'`; a warning says so.

## Images

With `sharp` in the project, PNG and JPEG images in animations get smaller in the build, mostly by two thirds: see [@bloddie/vite](../vite#images). Without it the build says what that
would save.

Text in a font that is not in the animation needs the option [`fonts`](../vite#fonts) to be compiled.

## React, Vue and other scripts

```jsx
// Hero.jsx
import { markup } from '@bloddie/rspack/markup'
import hero from './hero.json?bloddie&render=raster'

// Outside of the component: React would start the animation again for every new object.
const html = { __html: markup(hero, { autoplay: true, loop: true, fit: 'cover' }) }

export const Hero = () => <div dangerouslySetInnerHTML={html} />
```

That is all: the import brings the player. [@bloddie/vite](../vite#react-vue-and-other-scripts) has the rest, which is the same here: what else an import can become, other
frameworks, and why a page can only have one player. Add `/// <reference types="@bloddie/rspack/types" />` for TypeScript. Files are named by
`output.assetModuleFilename`. A page with compiled animations in its HTML and in its scripts loads one script of the player twice, 4.5 KB, as
these bundlers have no way to share it.

## Hot reload

A page loads again when one of its animations is edited, also if only its HTML has it. With HTML files as entries,
`webpack-dev-server` 5.2 fails unless `hot` and `client` are `false`, with or without this plugin.

## Working on it

`pnpm build && pnpm build:plugins`, then in this folder `pnpm example`. The tests are those of all adapters: `pnpm test` in
[packages/core](../core).
