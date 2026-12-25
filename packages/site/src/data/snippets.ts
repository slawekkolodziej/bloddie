/**
 * What to write once everything is one package, `bloddie`, with subpaths. Until the packages are joined, what is here as
 * `bloddie/vite`, `bloddie/webpack`, `bloddie/rsbuild` and `bloddie/astro` is `@bloddie/vite`, `@bloddie/rspack` and
 * `@bloddie/astro` in this repository. Check these examples then: nothing else on the page names a package.
 */
export const how = {
  html: {
    name: 'html',
    say: 'an element and one line of script. the full engine comes when the first animation is near.',
    code: `<script type="module">
  import 'bloddie/element'
</script>

<bloddie-player src="hello.json"
  width="400" height="300" autoplay loop></bloddie-player>`,
  },
  vite: {
    name: 'vite',
    say: 'a plugin, and no script at all. it turns each file into the smallest thing that looks the same.',
    code: `// vite.config.js
import bloddie from 'bloddie/vite'
export default { plugins: [bloddie()] }

<!-- index.html -->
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
  webpack: {
    name: 'webpack',
    say: 'the same for rspack. rsbuild has its own, from bloddie/rsbuild. they do what the one for vite does.',
    code: `// webpack.config.js
import { BloddiePlugin } from 'bloddie/webpack'
export default { plugins: [new BloddiePlugin()] }

<!-- index.html -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>`,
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
