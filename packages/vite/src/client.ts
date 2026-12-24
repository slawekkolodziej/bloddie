/**
 * Goes into pages with animations instead of the player. That is worth its download once an animation is
 * near the viewport, and no picture is waiting for anything but idle time.
 */
const all = [...document.querySelectorAll('bloddie-player:not([data-css])')]
const load = () => import('./element.js' as string)

function watch() {
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      // Safari has no requestIdleCallback.
      if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: 3000 })
      else setTimeout(load, 200)
    },
    { rootMargin: '300px' },
  )
  for (const element of all) observer.observe(element)
}

if (all.some((element) => !element.querySelector(':scope>img[data-still]'))) load()
else if (document.readyState === 'complete') watch()
else addEventListener('load', watch)

export {}
