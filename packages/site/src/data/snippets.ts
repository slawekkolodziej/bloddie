/**
 * What to write once everything is one package, `bloddie`, with subpaths. Until the packages are joined, what is here as
 * `bloddie/vite`, `bloddie/rsbuild`, `bloddie/rspack` and `bloddie/astro` is `@bloddie/vite`, `@bloddie/rspack` (twice) and
 * `@bloddie/astro` in this repository. Check these examples then: nothing else on the page names a package.
 */
export const how = {
  html: {
    name: 'html',
    say: 'one element and one line of script. the full engine loads when an animation is about to be visible.',
    code: `<script type="module">
  import 'bloddie/element'
</script>

<bloddie-player src="hello.json"
  width="400" height="300" autoplay loop></bloddie-player>`,
  },
  vite: {
    name: 'vite',
    say: 'a plugin, and no script to add. it turns each file into the smallest version that looks the same.',
    code: `// vite.config.js
import bloddie from 'bloddie/vite'
export default { plugins: [bloddie()] }

<!-- index.html -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>`,
  },
  rsbuild: {
    name: 'rsbuild',
    say: 'the same plugin, for rsbuild.',
    code: `// rsbuild.config.js
import { BloddiePlugin } from 'bloddie/rsbuild'
export default { tools: { rspack: { plugins: [new BloddiePlugin()] } } }

<!-- the html template -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>`,
  },
  rspack: {
    name: 'rspack',
    say: 'the same plugin, for rspack. it works in webpack 5, too.',
    code: `// rspack.config.js
import { BloddiePlugin } from 'bloddie/rspack'
export default { plugins: [new BloddiePlugin()] }

<!-- the html template -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>`,
  },
  astro: {
    name: 'astro',
    say: 'works like an image. this page is made with it.',
    code: `---
import Bloddie from 'bloddie/astro/Bloddie.astro'
import hero from './hero.json?bloddie'
---
<Bloddie src={hero} autoplay loop />`,
  },
  react: {
    name: 'react',
    say: '18 and 19, server components too. the import brings the player that the file needs.',
    code: `import { Bloddie } from 'bloddie/react'
import hero from './hero.json?bloddie&render=raster'

<Bloddie src={hero} autoplay loop onComplete={() => next()} />`,
  },
  vue: {
    name: 'vue',
    say: '3.5 and later.',
    code: `<script setup>
import { Bloddie } from 'bloddie/vue'
import hero from './hero.json?bloddie&render=raster'
</script>

<template>
  <Bloddie :src="hero" autoplay loop @complete="next" />
</template>`,
  },
  svelte: {
    name: 'svelte',
    say: '5 and later.',
    code: `<script>
  import { Bloddie } from 'bloddie/svelte'
  import hero from './hero.json?bloddie&render=raster'
</script>

<Bloddie src={hero} autoplay loop oncomplete={next} />`,
  },
  js: {
    name: 'just js',
    say: 'a canvas, and options you can change while it plays.',
    code: `import { Player } from 'bloddie'

const player = new Player(canvas, { src: 'hello.lottie', autoplay: true })
player.on('complete', () => player.set({ segment: [60, 120], loop: true }))`,
  },
}
