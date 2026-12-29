/** The menu on phones. Its animation opens it, moves a little as long as it is open, and closes it by playing backwards. */
import type { Player } from 'bloddie'
import { MENU_END as END, MENU_OPEN as OPEN } from '../../animations/menu-times.ts'

const button = document.getElementById('menu')!, nav = button.parentElement!, blood = document.getElementById('blood') as HTMLElement & { player?: Player }
const still = matchMedia('(prefers-reduced-motion: reduce)')
let rests = false

function show(open: boolean) {
  const { player } = blood
  button.ariaExpanded = `${open}`
  button.ariaLabel = open ? 'close the menu' : 'menu'
  nav.classList.toggle('open', open)
  // Without its file, it has nothing to draw yet.
  nav.classList.toggle('plain', open && !player?.info)
  if (still.matches) return player?.seek(open ? OPEN : 0)
  player?.set({ segment: [0, OPEN], loop: false, direction: open ? 1 : -1, speed: open ? 1 : 2 })
  // It may be somewhere behind that.
  if (rests) player?.seek(OPEN)
  rests = false
  player?.play()
}
const isOpen = () => nav.classList.contains('open')
blood.addEventListener('complete', () => {
  if (!isOpen() || still.matches) return
  rests = true
  blood.player!.set({ segment: [OPEN, END], loop: true })
  blood.player!.play()
})
button.onclick = () => show(!isOpen())
addEventListener('keydown', ({ key }) => {
  if (key !== 'Escape' || !isOpen()) return
  show(false)
  button.focus()
})
// Whoever goes on elsewhere does not need it any more.
for (const type of ['pointerdown', 'focusin'] as const) addEventListener(type, ({ target }) => { if (isOpen() && !(target as Element).closest('#menu, #links')) show(false) })
// The page comes first. Whoever is faster gets the links on a plain drop.
const rest = () => setTimeout(() => nav.classList.add('rested'), 1000)
if (document.readyState === 'complete') rest()
else addEventListener('load', rest)
