/** Plays a few animations with Bloddie and lottie-web in turns, and measures what a page can measure on a phone. */
import { Player, configure, stats } from './player/index.js'

// The shipped worker with a stopwatch around it.
configure({ workerUrl: 'probe.js', wasmUrl: 'player/engine.wasm' })

const PLAYERS = ['Bloddie', 'lottie svg', 'lottie canvas']
/** Before measuring: code gets compiled, and Bloddie finds its rhythm. */
const WARM_MS = 1500
const MEASURE_MS = 5000
const LOAD_MS = 12_000
/** The page counts as standing still from here on. */
const GAP_MS = 50

const $ = (id) => document.getElementById(id)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1]
const limit = (promise, ms, what) => Promise.race([promise, sleep(ms).then(() => Promise.reject(new Error(what)))])

/** Start times of all display refreshes the page took part in. */
let beats = []
/** Milliseconds of script in the callbacks of lottie-web. */
let script = 0
/** Refreshes in which lottie-web drew. */
let drawn = []
let beat = 0

const raf = window.requestAnimationFrame.bind(window)
raf(function next(now) {
  beat = now
  beats.push(now)
  raf(next)
})
window.requestAnimationFrame = (callback) =>
  raf((now) => {
    beat = now
    const began = performance.now()
    callback(now)
    script += performance.now() - began
  })

const channel = new BroadcastChannel('probe')
let asked = 0
function ask(take) {
  const id = ++asked
  return new Promise((resolve) => {
    const hear = ({ data }) => {
      if (data.id !== id) return
      channel.removeEventListener('message', hear)
      resolve(data)
    }
    channel.addEventListener('message', hear)
    channel.postMessage({ id, take })
  })
}

/** What to add to a time of the worker's clock to have it in the page's: the quickest of a few answers knows best. */
async function clockOffset() {
  let best = { trip: Infinity, offset: 0 }
  for (let i = 0; i < 8; i++) {
    const from = performance.now()
    const { now } = await ask(false)
    const to = performance.now()
    if (to - from < best.trip) best = { trip: to - from, offset: (from + to) / 2 - now }
  }
  return best.offset
}

/** The time between two refreshes while nothing plays. */
async function refresh(ms) {
  beats = []
  await sleep(ms)
  const list = beats
  // A mean, because Safari's clock has whole milliseconds, but without what disturbed it.
  const gaps = list.slice(1).map((t, i) => t - list[i])
  const usual = gaps.filter((gap) => Math.abs(gap - median(gaps)) < 3)
  return usual.reduce((sum, gap) => sum + gap, 0) / usual.length || 1000 / 60
}

/** Smallest step of the clock. */
function clockStep() {
  let step = Infinity
  for (let i = 0; i < 20; i++) {
    const from = performance.now()
    let to = from
    while (to === from) to = performance.now()
    step = Math.min(step, to - from)
  }
  return step
}

/** Shows `src` with one player. Answers how to stop it. */
async function open(player, src, stage) {
  if (player === 'Bloddie') {
    const canvas = stage.appendChild(document.createElement('canvas'))
    // Somebody who asked for less motion does want to measure it.
    const it = new Player(canvas, { src, autoplay: true, loop: true, reducedMotion: 'ignore' })
    await new Promise((resolve, reject) => {
      it.on('ready', resolve)
      it.on('error', reject)
    })
    return () => it.destroy()
  }
  const container = stage.appendChild(document.createElement('div'))
  const it = window.lottie.loadAnimation({ container, renderer: player.split(' ')[1], path: src, loop: true, autoplay: true })
  it.addEventListener('enterFrame', () => drawn.at(-1) !== beat && drawn.push(beat))
  await new Promise((resolve, reject) => {
    it.addEventListener('DOMLoaded', resolve)
    it.addEventListener('data_failed', () => reject(new Error('could not be loaded')))
  })
  return () => it.destroy()
}

/** Which refresh each frame was for, given the start of every one that the page saw. */
function slots(times, every) {
  const found = new Set()
  // Those that the page missed are filled in.
  const index = [0]
  for (let i = 1; i < beats.length; i++) index.push(index[i - 1] + Math.max(1, Math.round((beats[i] - beats[i - 1]) / every)))
  let i = 0
  for (const time of times) {
    // Worker and page start a refresh at nearly the same time, so what comes slightly early belongs to the next one.
    while (i + 1 < beats.length && beats[i + 1] - every / 4 <= time) i++
    found.add(index[i] + Math.max(0, Math.floor((time - beats[i] + every / 4) / every)))
  }
  return [...found].sort((a, b) => a - b)
}

async function measure(player, src, stage) {
  const every = await refresh(500)
  const worker = player === 'Bloddie'
  const close = await limit(open(player, src, stage), LOAD_MS, 'took too long to load')
  try {
    await sleep(WARM_MS)
    const offset = worker ? await clockOffset() : 0
    const before = worker && (await stats())
    if (worker) await ask(true)
    beats = [beat]
    drawn = []
    script = 0
    const began = performance.now()
    await sleep(MEASURE_MS)
    // The page may come back late.
    const seconds = (performance.now() - began) / 1000
    const ms = script
    const seen = beats
    const after = worker && (await stats())
    const times = worker ? (await ask(true)).shown.map((time) => time + offset) : drawn
    const end = began + seconds * 1000
    const all = slots(times.filter((time) => time >= began && time <= end), every)
    const steps = all.slice(1).map((slot, i) => slot - all[i])
    const counts = {}
    for (const step of steps) counts[step] = (counts[step] ?? 0) + 1
    const gaps = seen.slice(1).map((time, i) => time - seen[i]).filter((_, i) => seen[i + 1] <= end)
    const long = gaps.filter((gap) => gap > GAP_MS)
    return {
      hz: 1000 / every,
      fps: all.length / seconds,
      even: (100 * Math.max(0, ...Object.values(counts))) / (steps.length || 1),
      worker: worker ? (after.busy - before.busy) / (after.renders - before.renders) : undefined,
      page: ms / (all.length || 1),
      gaps: long.length,
      longest: Math.max(0, ...gaps),
      frames: times.length,
      counts,
    }
  } finally {
    close()
    stage.replaceChildren()
  }
}

let lock
async function stayAwake() {
  try {
    lock = await navigator.wakeLock.request('screen')
  } catch {
    lock = undefined
  }
  return !!lock
}

const round = (value, digits = 0) => (value === undefined || !isFinite(value) ? '–' : value.toFixed(digits))

function row(cells, tag = 'td') {
  const tr = document.createElement('tr')
  for (const cell of cells) tr.appendChild(document.createElement(tag)).textContent = cell
  return tr
}

function report(results, facts) {
  const table = $('table')
  table.replaceChildren(row(['', 'fps', 'even', 'worker', 'page', 'gaps'], 'th'))
  const lines = [...facts, '', 'file | player | fps | even % | worker ms | page ms | long gaps | longest gap ms | refresh Hz | frames | refreshes per frame: count']
  let last
  for (const { file, player, error, ...r } of results) {
    if (file.name !== last) {
      const tr = table.appendChild(row([`${file.name} (${file.kind})`]))
      tr.className = 'file'
      tr.firstChild.colSpan = 6
      last = file.name
    }
    if (error) {
      const tr = table.appendChild(row([player, error]))
      tr.lastChild.colSpan = 5
      lines.push([file.name, player, `failed: ${error}`].join(' | '))
      continue
    }
    table.append(row([player, round(r.fps), `${round(r.even)}%`, round(r.worker, 1), round(r.page, 1), r.gaps ? `${r.gaps} (${round(r.longest)})` : '0']))
    const spread = Object.entries(r.counts).map(([step, count]) => `${step}:${count}`).join(' ')
    lines.push([file.name, player, round(r.fps, 1), round(r.even), round(r.worker, 2), round(r.page, 2), r.gaps, round(r.longest), round(r.hz), r.frames, spread].join(' | '))
  }
  $('text').value = lines.join('\n')
}

$('copy').onclick = async () => {
  const text = $('text')
  try {
    await navigator.clipboard.writeText(text.value)
  } catch {
    // Without HTTPS there is no clipboard, but copying a selection works.
    text.hidden = false
    text.focus()
    text.setSelectionRange(0, text.value.length)
    if (!document.execCommand('copy')) return void ($('copy').textContent = 'Copy the marked text below')
  }
  $('copy').textContent = 'Copied. Now paste it into the chat'
}

const files = await (await fetch('files.json')).json()
const LOW_POWER = 'The display runs at 30 Hz only. Is Low Power Mode on? Please turn it off in Settings > Battery first.'

if ((await refresh(700)) > 25) $('status').textContent = LOW_POWER
// Since iOS 27 WebKit runs pages without HTTPS in an interpreter, 13 to 50 times slower here, so nothing measured there
// means anything (https://bugs.webkit.org/show_bug.cgi?id=324968).
if (!isSecureContext) {
  $('status').textContent = 'Please open this page over HTTPS. Without it, the phone does not compile scripts and every number is wrong.'
  $('go').disabled = true
}

$('go').onclick = async () => {
  const started = Date.now()
  const say = (text) => ($('status').textContent = text)
  const stage = $('stage')
  // First of all, so that a second tap does nothing.
  $('go').hidden = $('intro').hidden = $('done').hidden = true
  // It may still be among the old results.
  $('status').before($('go'))
  $('copy').textContent = 'Copy all results'
  const awake = await stayAwake()
  scrollTo(0, 0)
  const results = []
  let left = document.hidden
  const watchHidden = () => (left ||= document.hidden)
  document.addEventListener('visibilitychange', watchHidden)
  try {
    // So that the network is out of the way later.
    for (const [i, { src, more }] of files.entries()) {
      say(`Downloading ${i + 1} of ${files.length} …`)
      for (const url of [src, ...more]) await (await fetch(url)).arrayBuffer()
    }
    const hz = 1000 / (await refresh(700))
    stage.hidden = false
    const total = files.length * PLAYERS.length
    for (const [i, file] of files.entries()) {
      stage.style.aspectRatio = `${file.w} / ${file.h}`
      stage.style.background = file.background
      for (let k = 0; k < PLAYERS.length; k++) {
        // Another one goes first each time: the phone gets warmer and slower.
        const player = PLAYERS[(i + k) % PLAYERS.length]
        say(`${results.length + 1} of ${total}: ${file.name}, ${player}${awake ? '' : '. Touch the screen now and then, or it turns off'}`)
        try {
          results.push({ file, player, ...(await measure(player, file.src, stage)) })
        } catch (error) {
          results.push({ file, player, error: error.message })
        }
        if (left) return say('The page was not on the screen all the time, so the numbers would be wrong. Please start again.')
      }
    }
    results.sort((a, b) => files.indexOf(a.file) - files.indexOf(b.file) || PLAYERS.indexOf(a.player) - PLAYERS.indexOf(b.player))
    const isolated = window.crossOriginIsolated ? ', isolated' : ''
    report(results, [
      `Bloddie ${window.BUILD ?? ''} on a phone, ${new Date().toISOString()}, took ${Math.round((Date.now() - started) / 1000)} s`,
      navigator.userAgent,
      `screen ${screen.width}x${screen.height} at ${devicePixelRatio}x, animations ${document.documentElement.clientWidth} wide, ${round(hz)} Hz at rest, clock step ${round(clockStep(), 3)} ms${isolated}${awake ? '' : ', no wake lock'}`,
    ])
    $('done').hidden = false
    // Out of the way of the button that is next.
    $('done').append($('go'))
    $('go').className = 'second'
    say(hz < 40 ? `Done. ${LOW_POWER} Then run it again.` : 'Done. Please copy the results and paste them into the chat.')
  } catch (error) {
    say(`That did not work: ${error.message}. Please start again.`)
  } finally {
    document.removeEventListener('visibilitychange', watchHidden)
    lock?.release()
    stage.hidden = true
    $('go').hidden = false
    $('go').textContent = results.length ? 'Run it again' : 'Start'
  }
}
