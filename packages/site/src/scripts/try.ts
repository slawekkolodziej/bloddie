/** Plays what is dropped on the page. This is all it takes with the live player. */
import { stats, type AnimationInfo, type Stats } from 'bloddie'
import 'bloddie/element'

const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const patient = document.querySelector<HTMLElementTagNameMap['bloddie-player']>('bloddie-player')!
const bed = by('bed'), said = by('said'), frame = by<HTMLInputElement>('frame'), toggle = by('toggle'), paper = by('paper')

let current = 0
let counters = stats
async function admit(file: File) {
  const id = ++current
  said.textContent = ''
  if (file.size > 60e6) return void (said.textContent = 'That is too much blood. Up to 60 MB, please.')
  const rive = /\.riv$/i.test(file.name)
  let bytes: ArrayBuffer
  try {
    bytes = await file.arrayBuffer()
    if (rive && new TextDecoder().decode(bytes.slice(0, 4)) !== 'RIVE') throw new Error('This is not a Rive file.')
    const read = rive ? (await import('bloddie/riv')).stats : stats
    if (id !== current) return
    counters = read
    before = undefined
  } catch (error) {
    if (id === current) said.textContent = (error as Error).message
    return
  }
  by('name').textContent = file.name
  patient.removeAttribute('width')
  patient.removeAttribute('height')
  patient.src = bytes
  play(true)
}
let playing = true
const play = (on: boolean) => {
  playing = on
  toggle.textContent = on ? 'pause' : 'play'
  if (on) patient.play()
  else patient.pause()
}

patient.addEventListener('ready', (event) => {
  const { width, height, duration, frameRate, firstFrame, lastFrame, warnings } = (event as CustomEvent<AnimationInfo>).detail
  by('info').textContent = `${width} × ${height}, ${duration.toFixed(1)} s, ${Math.round(frameRate)} fps`
  Object.assign(frame, { min: firstFrame, max: lastFrame })
  const others = warnings.filter((it) => !/^Image \d+ was skipped/.test(it)), images = warnings.length - others.length
  // Most often they are files next to it, which this page cannot know.
  if (images) others.push(`${images === 1 ? 'an image' : `${images} images`} could not be loaded. A .lottie file, or a JSON with images inside, has them all`)
  if (others.length) said.textContent = `It plays, but: ${others.join(', ')}.`
})
patient.addEventListener('error', (event) => { said.textContent = `No luck: ${(event as CustomEvent<Error>).detail.message}` })
patient.addEventListener('frame', (event) => { if (document.activeElement !== frame || playing) frame.value = `${(event as CustomEvent<number>).detail}` })
toggle.onclick = () => play(!playing)
frame.oninput = () => { play(false); patient.player?.seek(Number(frame.value)) }
// It says what it would do.
paper.onclick = () => { paper.textContent = bed.classList.toggle('paper') ? 'on black' : 'on white' }

by<HTMLInputElement>('file').onchange = ({ target }) => { const file = (target as HTMLInputElement).files?.[0]; if (file) admit(file) }
addEventListener('dragover', (event) => { event.preventDefault(); bed.classList.add('over') })
addEventListener('dragleave', (event) => { if (!event.relatedTarget) bed.classList.remove('over') })
addEventListener('drop', (event) => {
  event.preventDefault()
  bed.classList.remove('over')
  const file = event.dataTransfer?.files[0]
  if (file) admit(file)
})

let before: [Stats, number] | undefined
setInterval(async () => {
  const read = counters
  const now = document.hidden ? undefined : await read(), time = performance.now()
  if (read !== counters) return
  if (!now) return
  if (before && now.renders > before[0].renders) {
    const frames = now.renders - before[0].renders
    by('rate').textContent = `${Math.round((frames * 1000) / (time - before[1]))}`
    by('busy').textContent = ((now.busy - before[0].busy) / frames).toFixed(2)
  }
  before = [now, time]
}, 1000)
