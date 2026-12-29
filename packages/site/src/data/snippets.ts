/** How to use it with each tool. packages/release tests the same imports with the packed package: change both together. Nothing else on the page names a package. */
interface Way { name: string; say: string; code: string }
type Ways = Record<string, Way>

/** First: tell the bundler. */
export const bundlers: Ways = {
  vite: {
    name: 'vite',
    say: 'Vite 6 and later.',
    code: `// vite.config.js
import bloddie from 'bloddie/vite'

export default { plugins: [bloddie()] }`,
  },
  rspack: {
    name: 'rspack, webpack',
    say: 'The same plugin for Rspack, Rsbuild and webpack 5.',
    code: `// rspack.config.js
import { BloddiePlugin } from 'bloddie/rspack'

export default { plugins: [new BloddiePlugin()] }

// or rsbuild.config.js
export default { tools: { rspack: { plugins: [new BloddiePlugin()] } } }`,
  },
  esbuild: {
    name: 'esbuild',
    say: 'esbuild 0.17 and later.',
    code: `// build.mjs
import * as esbuild from 'esbuild'
import bloddie from 'bloddie/esbuild'

await esbuild.build({ entryPoints: ['main.js'], bundle: true,
  format: 'esm', outdir: 'dist', plugins: [bloddie()] })`,
  },
  bun: {
    name: 'bun',
    say: 'Bun 1.4 and later.',
    code: `// build.mjs
import bloddie from 'bloddie/bun'

await Bun.build({ entrypoints: ['./index.html'],
  outdir: './dist', plugins: [bloddie()] })`,
  },
  astro: {
    name: 'astro',
    say: 'Astro 7. This page is made with it.',
    code: `// astro.config.mjs
import bloddie from 'bloddie/astro'

export default { integrations: [bloddie()] }`,
  },
}

/** Then: show the animation. */
export const frameworks: Ways = {
  html: {
    name: 'html',
    say: 'The build finds the tag. You need no script.',
    code: `<!-- index.html -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>`,
  },
  react: {
    name: 'react',
    say: 'React 18 and 19, with server components.',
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
  astro: {
    name: 'astro',
    say: 'Works like an image.',
    code: `---
import Bloddie from 'bloddie/astro/Bloddie.astro'
import hero from './hero.json?bloddie'
---
<Bloddie src={hero} autoplay loop />`,
  },
  js: {
    name: 'js',
    say: 'Without a framework. Also for esbuild, which does not read HTML.',
    code: `import { markup } from 'bloddie/markup'
import hero from './hero.json?bloddie'

document.querySelector('#hero').innerHTML =
  markup(hero, { autoplay: true, loop: true })`,
  },
}

/** Or instead of both. */
export const direct: Ways = {
  server: {
    name: 'on your server',
    say: 'For animations from your CMS, or before you put them on your CDN. optimize() returns a small file and its first frame.',
    code: `// In Node.js
import { optimize } from 'bloddie/optimize'
import { markup } from 'bloddie/markup'

const how = { autoplay: true, loop: true }
const hero = await optimize('https://cms.example.com/hero.json',
  { allow: ['cms.example.com'], attributes: how })
const html = markup(hero, how)

// In the page
import 'bloddie/optimized'`,
  },
  browser: {
    name: 'in the browser',
    say: 'Plays the file as it is, on your own canvas. You can change the options at any time.',
    code: `import { Player } from 'bloddie'

const player = new Player(canvas, { src: 'hello.lottie', autoplay: true })
player.on('complete', () => player.set({ segment: [60, 120], loop: true }))`,
  },
  tag: {
    name: 'only html',
    say: 'One tag and one line of script. It plays the file as it is, too.',
    code: `<script type="module">
  import 'bloddie/element'
</script>

<bloddie-player src="hello.json"
  width="400" height="300" autoplay loop></bloddie-player>`,
  },
}
