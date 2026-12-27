/** The same app for each framework, as somebody would write it there. Tests change it from outside with `set()`. */

export interface Framework {
  /** A plugin of Vite, if it takes one. */
  plugin?: () => Promise<any>
  /** Of the module with the app. */
  file: string
  app: string
  /** Shows the app, or takes over what a server wrote. */
  client: string
  /** Exports `html()`. */
  server: string
}

/** What a test reads: all that the app has heard, and what its ref is. */
const start = `{ name: 'first', shown: true, title: '0', autoplay: true, loop: true }`
const heard = `const hear = (type) => (detail) => globalThis.heard?.push([type, type === 'ready' ? detail.width : type === 'frame' ? 'frame' : type === 'error' ? detail.message : detail])`

export const frameworks: Record<string, Framework> = {
  react: {
    file: 'App.jsx',
    app: `import { StrictMode, useRef, useState } from 'react'
import { Bloddie } from 'bloddie/react'
import { sources, size } from './sources.js'
${heard}
function Page() {
  const [{ name, shown, frames, ...props }, change] = useState(${start})
  const hero = useRef(null)
  globalThis.window && Object.assign(window, { set: (next) => change((all) => ({ ...all, ...next })), hero: () => hero.current })
  return <main>{shown && <Bloddie src={sources[name]} {...size} {...props} ref={hero} id="hero" className="big" style={{ width: 200 }}
    onReady={hear('ready')} onLoop={hear('loop')} onComplete={hear('complete')} onError={hear('error')} onStateMachineError={hear('machine')} onFrame={frames && hear('frame')} onClick={() => hear('click')(1)} />}<p>below</p></main>
}
export const App = () => <StrictMode><Page /></StrictMode>`,
    client: `import { createElement } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { App } from './App.jsx'
const root = document.querySelector('#app')
// A test can let the framework come late.
await globalThis.held
root.firstChild ? hydrateRoot(root, createElement(App)) : createRoot(root).render(createElement(App))`,
    server: `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { App } from './App.jsx'
export const html = () => renderToString(createElement(App))`,
  },
  vue: {
    plugin: async () => (await import('@vitejs/plugin-vue')).default(),
    file: 'App.vue',
    app: `<script setup>
import { computed, ref } from 'vue'
import { Bloddie } from 'bloddie/vue'
import { sources, size } from './sources.js'
${heard}
const all = ref(${start})
const props = computed(() => { const { name, shown, frames, ...rest } = all.value; return rest })
const hero = ref()
globalThis.window && Object.assign(window, { set: (next) => Object.assign(all.value, next), hero: () => hero.value && { player: hero.value.player, element: hero.value.$el } })
</script>
<template><main><Bloddie v-if="all.shown" :src="sources[all.name]" v-bind="{ ...size, ...props }" ref="hero" id="hero" class="big" :style="{ width: '200px' }"
  @ready="hear('ready')($event)" @loop="hear('loop')($event)" @complete="hear('complete')()" @error="hear('error')($event)" @state-machine-error="hear('machine')($event)" v-on="all.frames ? { frame: hear('frame') } : {}" @click="hear('click')(1)" /><p>below</p></main></template>`,
    client: `import { createApp, createSSRApp } from 'vue'
import App from './App.vue'
const root = document.querySelector('#app')
// A test can let the framework come late.
await globalThis.held
;(root.firstChild ? createSSRApp : createApp)(App).mount(root)`,
    server: `import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import App from './App.vue'
export const html = () => renderToString(createSSRApp(App))`,
  },
  svelte: {
    plugin: async () => (await import('@sveltejs/vite-plugin-svelte')).svelte({ configFile: false }),
    file: 'App.svelte',
    app: `<script>
import { Bloddie } from 'bloddie/svelte'
import { sources, size } from './sources.js'
${heard}
let all = $state(${start})
let hero = $state()
const props = $derived.by(() => { const { name, shown, frames, ...rest } = all; return rest })
globalThis.window && Object.assign(window, { set: (next) => Object.assign(all, next), hero: () => hero })
</script>
<main>{#if all.shown}<Bloddie src={sources[all.name]} {...size} {...props} bind:element={hero} id="hero" class="big" style="width:200px"
  onready={hear('ready')} onloop={hear('loop')} oncomplete={hear('complete')} onerror={hear('error')} onstateMachineError={hear('machine')} onframe={all.frames && hear('frame')} onclick={() => hear('click')(1)} />{/if}<p>below</p></main>`,
    client: `import { hydrate, mount } from 'svelte'
import App from './App.svelte'
const target = document.querySelector('#app')
// A test can let the framework come late.
await globalThis.held
target.firstChild ? hydrate(App, { target }) : mount(App, { target })`,
    server: `import { render } from 'svelte/server'
import App from './App.svelte'
export const html = () => render(App).body`,
  },
}

export interface Case {
  sources: string
  becomes: 'compiled' | 'engine' | 'css' | 'riv'
  /** A script moves the CSS. */
  controlled?: boolean
  /** Without the plugin of the bundler. */
  bare?: boolean
}

const imports = (first: string, second: string) => `import first from './line.json?bloddie${first}'\nimport second from './orbit.json?bloddie${second}'\nexport const sources = { first, second }, size = {}`
/** What an app may have that only the engine can play, next to imports that do not say what plays them. */
export const needy: Record<string, { sources: string; says: RegExp }> = {
  'a URL': { sources: `import first from './line.json?bloddie'\nexport const sources = { first, second: './orbit.json' }, size = { width: 200, height: 200 }`, says: /for a URL that may be an animation \(sources\.js:2/ },
  'a state machine': { sources: `${imports('', '')}\nexport const more = { stateMachine: 'button' }`, says: /for a state machine/ },
  'another src': { sources: `${imports('', '')}\nexport const change = (it) => (it.src = second.src)`, says: /for a new src/ },
}
/** For the engine, which can tell what it has loaded. */
const stats = `\nimport { stats } from 'bloddie'\nif (globalThis.window) window.stats = stats`

export const cases: Record<string, Case> = {
  // The build chooses for these.
  free: { becomes: 'compiled', sources: imports('', '') },
  compiled: { becomes: 'compiled', sources: imports('&render=raster', '&render=raster') },
  engine: { becomes: 'engine', sources: imports('', '') + stats },
  css: { becomes: 'css', sources: `import first from './orbit.json?bloddie&render=css'\nimport second from './orbit.json?bloddie&render=css&segment=10,40'\nexport const sources = { first, second }, size = {}` },
  controlled: { becomes: 'css', controlled: true, sources: imports('', '').replace('line', 'small') },
  url: { becomes: 'engine', bare: true, sources: `export const sources = { first: './line.json', second: './orbit.json' }, size = { width: 200, height: 200 }${stats.replace("'bloddie'", "'bloddie/optimized'")}` },
  riv: { becomes: 'riv', sources: `import first from './slide.riv?bloddie'\nimport second from './wide.riv?bloddie'\nexport const sources = { first, second }, size = {}` },
}
