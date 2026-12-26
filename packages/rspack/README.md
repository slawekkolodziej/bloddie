# The plugin for Rspack, Rsbuild and webpack

This plugin makes your Lottie animations lighter when you build your page. It works like the [Vite plugin](../vite) and has the same options. It needs Rspack or Rsbuild 1.4 or later, or webpack 5.61 or later.

## Set it up

```sh
npm install bloddie
```

Rspack, and webpack with `html-webpack-plugin`:

```js
// rspack.config.js
import { rspack } from '@rspack/core'
import { BloddiePlugin } from 'bloddie/rspack'

export default { plugins: [new rspack.HtmlRspackPlugin({ template: './index.html' }), new BloddiePlugin()] }
```

Rsbuild:

```js
// rsbuild.config.js
import { BloddiePlugin } from 'bloddie/rspack'

export default { html: { template: './index.html' }, tools: { rspack: { plugins: [new BloddiePlugin()] } } }
```

Then add the tag to your HTML template. You don't need a script:

```html
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>
```

`src` is relative to the template. If it starts with `/`, it is relative to the project or its `public` folder.

[The build chooses the lightest version](../vite#what-the-build-does) of each animation that looks the same: CSS, a compiled file, or the full engine. It tells you what it chose. Most people don't need any option.

## React, Vue and Svelte

Use the plugin and the component together. The plugin makes the file small. The component shows it. Imports work [as with the Vite plugin](../vite#react-vue-and-svelte). That page has an example, and explains TypeScript and other frameworks. Only the config is different.

## Rive files

The plugin also plays some Rive files (`.riv`). Use them like a Lottie file. [Rive files](../rive) says which ones play.

## Options

`new BloddiePlugin()` takes [the options of the Vite plugin](../vite#options-of-the-plugin). For example, `new BloddiePlugin({ images: false })` doesn't make images smaller.

## Details

- **Where the plugin finds tags:** in the templates of `HtmlRspackPlugin`, `html-webpack-plugin` and Rsbuild's `html.template`. In webpack also in HTML files as entries (`entry: './index.html'`).
- **Tags from a loop:** if your template creates a tag with code, for example a loop in EJS, add `import 'bloddie/element'` to your script. The build warns you if it is missing.
- **Cache:** the first build takes longer. Later builds use `node_modules/.cache/bloddie`. Keep that folder between builds on your CI server.
- **File names** of imported animations follow `output.assetModuleFilename`.
- **Tags and imports on the same page** load one script of 4.5 KB twice.
- **Development:** the page reloads when you change an animation. With HTML files as entries, `webpack-dev-server` 5.2 fails unless `hot` and `client` are `false`. This also happens without Bloddie.

## Working on the plugin

Run `pnpm build && pnpm build:plugins` in the root. Then run `pnpm example` in this folder. The tests are in [packages/core](../core).
