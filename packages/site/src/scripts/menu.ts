/** The menu on phones. Its animation opens it, and closes it by playing backwards. */
import type { Player } from 'bloddie'

const button = document.getElementById('menu')!, nav = button.parentElement!, puddle = document.getElementById('puddle') as HTMLElement & { player?: Player }
const still = matchMedia('(prefers-reduced-motion: reduce)')

function show(open: boolean) {
  const { player } = puddle
  button.ariaExpanded = `${open}`
  button.ariaLabel = open ? 'close the menu' : 'menu'
  nav.classList.toggle('open', open)
  nav.classList.toggle('plain', open && !player)
  if (still.matches) return player?.seek(open ? 43 : 0)
  player?.set({ direction: open ? 1 : -1, speed: open ? 1 : 1.6 })
  player?.play()
}
const isOpen = () => nav.classList.contains('open')
button.onclick = () => show(!isOpen())
addEventListener('keydown', ({ key }) => {
  if (key !== 'Escape' || !isOpen()) return
  show(false)
  button.focus()
})
// Whoever goes on elsewhere does not need it any more.
for (const type of ['pointerdown', 'focusin'] as const) addEventListener(type, ({ target }) => { if (isOpen() && !(target as Element).closest('#menu, #links')) show(false) })
