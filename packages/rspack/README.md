# @bloddie/rspack

An Rspack plugin that puts Lottie animations into the page when it is built: as elements that only CSS moves, without any
script, where the animation allows it, and else played by [bloddie](../player), with a picture of the first frame in the page from
the start. It does what [@bloddie/vite](../vite) does, whose README has all attributes and options. Also runs in webpack 5 and Rsbuild.

```js
// rspack.config.js
import { rspack } from '@rspack/core'
import { BloddiePlugin } from '@bloddie/rspack'

export default { plugins: [new rspack.HtmlRspackPlugin({ template: './index.html' }), new BloddiePlugin()] }
```

```html
<bloddie-player src="./hero.json" autoplay loop fit="cover"></bloddie-player>
```

That is all: the page needs no script. The build says what became of each animation. The development server does the same as the
build, as Rspack knows all scripts of a page there, too.

`src` is relative to the template, or with a `/` at its start to the project or its `public` folder. Tags are found in:

| | |
|---|---|
| Rspack | templates of `HtmlRspackPlugin` |
| webpack | templates of `html-webpack-plugin`, and HTML files as entries (`entry: './index.html'`, tested with 5.114) |
| Rsbuild | its `html.template`, with `tools: { rspack: { plugins: [new BloddiePlugin()] } }` |

A tag that a template only makes when it runs, say with a loop in EJS, is found as well. But then the page has to bring the player itself, with
`import 'bloddie/element'`; a warning says so.

## From JavaScript

```js
import 'bloddie/element'
import { markup } from '@bloddie/rspack/markup'
import hero from './hero.json?bloddie&loop'
import logo from './logo.json?bloddie&render=css'

element.innerHTML = markup(hero, { autoplay: true, loop: true }) + markup(logo, { autoplay: true, loop: true })
```

Add `/// <reference types="@bloddie/rspack/types" />` for TypeScript. Files are named by `output.assetModuleFilename`.

## Working on it

`pnpm build && pnpm build:plugins`, then in this folder `pnpm example`. The tests are those of all adapters: `pnpm test` in
[packages/core](../core).
