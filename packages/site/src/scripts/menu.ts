/** The menu on phones. Its animation opens it, and closes it by playing backwards. */
import type { Player } from 'bloddie'

const button = document.getElementById('menu')!, nav = button.parentElement!, blood = document.getElementById('blood') as HTMLElement & { player?: Player }
const still = matchMedia('(prefers-reduced-motion: reduce)')

function show(open: boolean) {
  const { player } = blood
  button.ariaExpanded = `${open}`
  button.ariaLabel = open ? 'close the menu' : 'menu'
  nav.classList.toggle('open', open)
  // Without its file, it has nothing to draw yet.
  nav.classList.toggle('plain', open && !player?.info)
  if (still.matches) return player?.seek(open ? 77 : 0)
  player?.set({ direction: open ? 1 : -1, speed: open ? 1.15 : 2 })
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
// The page comes first. Whoever is faster gets the links on plain red.
const rest = () => setTimeout(() => nav.classList.add('rested'), 1000)
if (document.readyState === 'complete') rest()
else addEventListener('load', rest)
