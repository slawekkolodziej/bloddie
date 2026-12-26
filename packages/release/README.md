# bloddie

A Lottie player that stays off the main thread. One worker and one small WebAssembly engine draw every animation on the page, and nothing is
downloaded until one is about to scroll into view.

With a plugin for your bundler, most animations don't need the engine: those that only move and fade things become CSS without any script, and most others
small compiled files. All have a picture of their first frame in the page from the start.

```sh
npm install bloddie
```

## In a page

```html
<script type="module">
  import 'bloddie/element'
</script>

<bloddie-player src="/hello.json" autoplay loop width="400" height="300"></bloddie-player>
```

## With a plugin

No script is needed: the build puts the smallest thing into the page that looks the same.

```js
// vite.config.js
import bloddie from 'bloddie/vite'

export default { plugins: [bloddie()] }
```

```html
<!-- index.html -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>
```

| | |
|---|---|
| [Vite](repo:packages/vite) 6, 7, 8 | `import bloddie from 'bloddie/vite'`, `plugins: [bloddie()]` |
| [Rsbuild](repo:packages/rspack) 1.4 and later, 2 | `import { pluginBloddie } from 'bloddie/rsbuild'`, `plugins: [pluginBloddie()]` |
| [Rspack](repo:packages/rspack) 1.4 and later, 2, and webpack 5.61 and later | `import { BloddiePlugin } from 'bloddie/rspack'`, `plugins: [new BloddiePlugin()]` |
| [Astro](repo:packages/astro) 7 | `import bloddie from 'bloddie/astro'`, `integrations: [bloddie()]`, and the component `bloddie/astro/Bloddie.astro` |

They need Node NODE, and Astro a later one. Without a plugin, Vite 6 and 7 need `optimizeDeps: { exclude: ['bloddie'] }`.

## In React, Vue and Svelte

```jsx
import { Bloddie } from 'bloddie/react' // or bloddie/vue, bloddie/svelte
import hero from './hero.json?bloddie&render=raster'

<Bloddie src={hero} autoplay loop onComplete={() => next()} />
```

The import is what a plugin makes of the file, and brings its player. For TypeScript, add `/// <reference types="bloddie/types" />`. `src` can also be a URL; then
`import 'bloddie/element'` once.

## More

- [All options, methods and events](repo:packages/player), state machines, sound, themes, and `Player` for a canvas of your own
- [What an animation becomes, and why](repo:packages/vite#css-compiled-or-the-engine), smaller images, fonts
- [How it works](repo:docs/architecture.md)

Chrome 103, Firefox 114, Safari 16.4 and later. MIT License; what is from others is in `THIRD-PARTY-LICENSES.txt`.
