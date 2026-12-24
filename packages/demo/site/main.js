import { stats } from '/bloddie/index.js'
import '/bloddie/element.js'
import { files, folder } from './files.js'

const $ = (id) => document.getElementById(id)
const url = (name) => `${folder}${encodeURIComponent(name)}.json`

// --- the grid

const tiles = files.map((name) => {
  const tile = document.createElement('div')
  tile.className = 'tile'
  const player = document.createElement('bloddie-player')
  player.setAttribute('src', url(name))
  player.setAttribute('autoplay', '')
  player.setAttribute('loop', '')
  const label = document.createElement('p')
  label.textContent = name.replaceAll('_', ' ').trim()
  player.addEventListener('error', ({ detail }) => (label.textContent = `${name}: ${detail.message}`))
  tile.append(player, label)
  return tile
})
$('grid').append(...tiles)

// --- the hero and its controls

const hero = $('hero')
const scrubber = $('frame')
let playing = !matchMedia('(prefers-reduced-motion:reduce)').matches
let scrubbing = false

const show = () => {
  $('toggle').textContent = playing ? 'Pause' : 'Play'
  $('toggle').setAttribute('aria-pressed', playing)
}
show()

hero.addEventListener('ready', ({ detail }) => {
  scrubber.min = detail.firstFrame
  scrubber.max = detail.lastFrame
})
hero.addEventListener('frame', ({ detail }) => {
  if (!scrubbing) scrubber.value = detail
})
hero.setAttribute('src', url('jolly_walker'))

$('toggle').onclick = () => {
  playing = !playing
  if (playing) hero.play()
  else hero.pause()
  show()
}
scrubber.oninput = () => {
  if (!scrubbing) hero.pause()
  scrubbing = true
  hero.player.seek(+scrubber.value)
}
scrubber.onchange = () => {
  scrubbing = false
  if (playing) hero.play()
}
$('speed').onchange = ({ target }) => hero.setAttribute('speed', target.value)
$('reverse').onchange = ({ target }) => hero.setAttribute('direction', target.checked ? '-1' : '1')
$('bounce').onchange = ({ target }) => hero.toggleAttribute('bounce', target.checked)

// --- the statistics

let blocked = 0
if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
  // Everything above 50 ms counts as blocking, as in Total Blocking Time.
  new PerformanceObserver((list) => {
    for (const { duration } of list.getEntries()) blocked += duration - 50
    $('blocked').textContent = `${Math.round(blocked)} ms`
  }).observe({ type: 'longtask', buffered: true })
} else $('blocked').textContent = 'not measured here'

let before
let beforeAt = 0
setInterval(async () => {
  if (document.hidden) return
  const now = await stats()
  if (!now) return
  const at = performance.now()
  if (before) {
    const wakeups = now.wakeups - before.wakeups
    $('busy').textContent = wakeups ? `${((now.busy - before.busy) / wakeups).toFixed(2)} ms` : 'asleep'
    $('refresh').textContent = `${Math.round((wakeups * 1000) / (at - beforeAt))} / s`
  }
  $('playing').textContent = `${now.playing} of ${now.visible} visible`
  $('loaded').textContent = `${now.loaded} of ${files.length + 1}`
  $('memory').textContent = `${(now.memory / 2 ** 20).toFixed(0)} MB`
  before = now
  beforeAt = at
}, 500)
