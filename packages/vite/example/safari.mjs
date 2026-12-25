/**
 * Writes safari.html: one file to open in a real Safari, on a Mac and on an iPhone, since no other WebKit moves
 * layers the way Safari does. `pnpm build && pnpm build:vite && node example/safari.mjs`
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { convert } from '../src/convert.ts'
import { write } from '../src/elements.ts'
import { dataUri } from '../src/prepare.ts'

const styles = new Set()
const files = {}
for (const name of ['orbit', 'cards', 'windows', 'hero']) {
  const source = readFileSync(new URL(`${name}.json`, import.meta.url))
  const { elements, elementsProblem, firstFrame, lastFrame } = await convert(source, { elements: [] })
  if (!elements) throw new Error(`${name}: ${elementsProblem}`)
  // What the engine draws at the moment at which the page can be stopped.
  const { still } = await convert(source, { still: { frame: firstFrame + (lastFrame - firstFrame) * elements.rests[0] } })
  files[name] = { elements, still }
}
const css = (name, attributes = {}, style = '') => {
  const all = { loop: '', ...attributes }
  const it = write(files[name].elements, all)
  it.styles.forEach((each) => styles.add(each))
  return `<bloddie-player data-css style="${style}">${it.html}</bloddie-player>`
}
const pair = (name) => {
  const { elements: { width, height }, still } = files[name]
  return `<figure>${css(name)}<figcaption>moving, CSS only</figcaption></figure><figure><img src="${dataUri(still.svg)}" width="${width}" height="${height}" alt=""><figcaption>picture, does not move</figcaption></figure>`
}

const body = `<header>
<h1>Does Safari keep these moving?</h1>
<p><b>Press “Block for 2 seconds”.</b> The grey square on the bar stops, because a script moves it. <b>All animations below must keep moving smoothly.</b> If one of them stops or jumps, tell us which.</p>
</header>
<div class="bar"><button id="block">Block for 2 seconds</button><button id="stop">Stand still</button><span class="track"><i id="square"></i></span></div>
<main>
<h2>1. Moving and pictures</h2>
<p>Press “Stand still”. Then left and right must look the same. Press it again to go on.</p>
<p>In the third, waves and ball must never leave the round edges, and the two discs turn orange where they meet.</p>
<section class="pairs">${['orbit', 'cards', 'windows', 'hero'].map(pair).join('')}</section>
<h2>2. One file, any size</h2>
<p>Turn the phone or resize the window. Nothing may be blurred, cut off or in the wrong place: the first is 48 px wide, the second fills its box and is cut on purpose, the third fits in with space around it.</p>
<section class="sizes">${css('orbit', {}, 'width:48px')}${css('hero', { fit: 'cover' }, 'width:34%;height:220px')}${css('hero', {}, 'width:40%;height:220px;background:#e7eaf1')}</section>
<h2>3. Plays once, when you get there</h2>
<p>Scroll down slowly to the next animation.</p>
<div class="gap">keep scrolling</div>
<section class="once">${css('cards', { loop: 'false' }, 'width:min(100%,400px)')}</section>
<p>In Safari 26 and later the cards must fly in only now. In older versions they are gone already, which is known.</p>
<div class="gap"></div>
</main>`
// Standing still is what somebody with "Reduce Motion" sees; the elements are new so that they start there.
const script = `const square = document.querySelector('#square'), main = document.querySelector('main'), block = document.querySelector('#block'), stop = document.querySelector('#stop')
const move = (now) => { square.style.left = 50 + 46 * Math.sin(now / 300) + '%'; requestAnimationFrame(move) }
requestAnimationFrame(move)
block.onclick = () => { block.textContent = 'Blocked …'; setTimeout(() => { const end = performance.now() + 2000; while (performance.now() < end); block.textContent = 'Block for 2 seconds' }, 100) }
stop.onclick = () => { stop.textContent = document.body.classList.toggle('still') ? 'Go on' : 'Stand still'; for (const each of document.querySelectorAll('bloddie-player')) each.innerHTML = each.innerHTML }`
const page = `*{box-sizing:border-box}body{margin:0 auto;max-width:60rem;padding:1rem;font:1rem/1.5 system-ui,sans-serif;color:#1c2333;background:#fff}h1{margin:.5rem 0}h2{margin:2rem 0 0}figure{margin:0}img{display:block;width:100%;height:auto}figcaption{color:#5b6478;font-size:.85rem}
.bar{position:sticky;top:0;z-index:9;display:flex;gap:.5rem;align-items:center;padding:.5rem 0;background:#fff}button{font:inherit;padding:.6rem .8rem;border:0;border-radius:.5rem;background:#1c2333;color:#fff}.track{position:relative;flex:1;height:2rem;overflow:hidden}.track i{position:absolute;top:.25rem;width:1.5rem;height:1.5rem;margin-left:-.75rem;background:#8a93a6}
.pairs{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:1rem}.sizes{display:flex;gap:1rem;align-items:flex-start}.gap{height:160vh;color:#5b6478}
.still bloddie-player>div>div>div div{animation-play-state:paused!important;animation-delay:calc(var(--t)*-1*var(--s))!important}`
writeFileSync(new URL('safari.html', import.meta.url), `<!doctype html>
<!-- Made by safari.mjs. -->
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bloddie in Safari</title>
<style>${page}${[...styles].join('')}</style></head><body>${body}<script>${script}</script></body></html>
`)
for (const [name, { elements }] of Object.entries(files)) console.log(name, elements.count, 'elements')
