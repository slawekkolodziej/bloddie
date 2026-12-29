/** How to use it with each tool. packages/release tests the same imports with the packed package: change both together. Nothing else on the page names a package. */
export const how = {
  vite: {
    name: 'vite',
    say: 'Add the plugin. It turns each file into the smallest version that looks the same, and adds the player if one is needed.',
    code: `// vite.config.js
import bloddie from 'bloddie/vite'
export default { plugins: [bloddie()] }

<!-- index.html -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>`,
  },
  rspack: {
    name: 'rspack, rsbuild',
    say: 'The same plugin, for Rspack and Rsbuild. It works in webpack 5 too.',
    code: `import { BloddiePlugin } from 'bloddie/rspack'

// rspack.config.js
export default { plugins: [new BloddiePlugin()] }

// rsbuild.config.js
export default { tools: { rspack: { plugins: [new BloddiePlugin()] } } }

<!-- the html template -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>`,
  },
  esbuild: {
    name: 'esbuild',
    say: 'esbuild does not read HTML, so you add the animation from JavaScript.',
    code: `// build.mjs
import * as esbuild from 'esbuild'
import bloddie from 'bloddie/esbuild'
await esbuild.build({ entryPoints: ['main.js'], bundle: true,
  format: 'esm', outdir: 'dist', plugins: [bloddie()] })

// main.js
import { markup } from 'bloddie/markup'
import hero from './hero.json?bloddie'
document.querySelector('#hero').innerHTML =
  markup(hero, { autoplay: true, loop: true })`,
  },
  bun: {
    name: 'bun',
    say: 'Bun 1.4 and later. The plugin finds the animations in your HTML and in your scripts.',
    code: `// build.mjs
import bloddie from 'bloddie/bun'
await Bun.build({ entrypoints: ['./index.html'],
  outdir: './dist', plugins: [bloddie()] })

<!-- index.html -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>`,
  },
  astro: {
    name: 'astro',
    say: 'Works like an image. This page is made with it.',
    code: `---
import Bloddie from 'bloddie/astro/Bloddie.astro'
import hero from './hero.json?bloddie'
---
<Bloddie src={hero} autoplay loop />`,
  },
  react: {
    name: 'react',
    say: 'React 18 and 19, with server components. The import brings only the player that the file needs.',
    code: `import { Bloddie } from 'bloddie/react'
import hero from './hero.json?bloddie'

<Bloddie src={hero} autoplay loop onComplete={() => next()} />`,
  },
  vue: {
    name: 'vue',
    say: 'Vue 3.5 and later.',
    code: `<script setup>
import { Bloddie } from 'bloddie/vue'
import hero from './hero.json?bloddie'
</script>

<template>
  <Bloddie :src="hero" autoplay loop @complete="next" />
</template>`,
  },
  svelte: {
    name: 'svelte',
    say: 'Svelte 5 and later.',
    code: `<script>
  import { Bloddie } from 'bloddie/svelte'
  import hero from './hero.json?bloddie'
</script>

<Bloddie src={hero} autoplay loop oncomplete={next} />`,
  },
  html: {
    name: 'html',
    say: 'One element and one line of script, without a build. The full engine loads when an animation is about to be visible.',
    code: `<script type="module">
  import 'bloddie/element'
</script>

<bloddie-player src="hello.json"
  width="400" height="300" autoplay loop></bloddie-player>`,
  },
  js: {
    name: 'js api',
    say: 'Play on a canvas, and change the options at any time. For files outside of your build, run optimize() on your server.',
    code: `import { Player } from 'bloddie'

const player = new Player(canvas, { src: 'hello.lottie', autoplay: true })
player.on('complete', () => player.set({ segment: [60, 120], loop: true }))

// This runs in Node.js, not in the page
import { optimize } from 'bloddie/optimize'

// A small file and its first frame
const hero = await optimize('https://cms.example.com/hero.json',
  { allow: ['cms.example.com'] })`,
  },
}
