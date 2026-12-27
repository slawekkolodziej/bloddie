/** Styles that are the same for all animations. Not next to the code that writes animations, which browsers get, too. */
import { common } from './stage.ts'

/** The size of the element is that of the picture, as later that of the canvas, and both follow the page. */
export const css =
  ':where(bloddie-player:not([hidden])){display:block}' +
  'bloddie-player>img[data-still]{display:block;width:100%;height:100%;max-width:none;object-fit:contain}' +
  ['cover', 'fill', 'none', 'scale-down'].map((fit) => `bloddie-player[fit=${fit}]>img[data-still]{object-fit:${fit}}`).join('')

/** The same as code, for projects without a rule for stylesheets. */
export const inject = `if(globalThis.document&&!document.getElementById('bloddie-still')){const s=document.createElement('style');s.id='bloddie-still';s.textContent=${JSON.stringify(css)};document.head.prepend(s)}`

const outer = 'bloddie-player[data-css]>div'
/**
 * Off screen, `content-visibility` stops the work but not the time. Where there are view timelines, everything
 * pauses at once, as in the player. All that has a name here has one that no page uses.
 */
export const base =
  ':where(bloddie-player:not([hidden])){display:block}' +
  common(outer) +
  `${outer}>svg{display:block;width:100%;height:100%}` +
  `${outer}>div{content-visibility:auto}` +
  `@supports(animation-timeline:view()){${outer}>div{--bloddie-seen:1;container-name:bloddie;animation:bloddie-seen linear both;animation-timeline:view()}` +
  `@container bloddie style(--bloddie-seen:0){${outer}>div>div div{animation-play-state:paused}}}` +
  '@keyframes bloddie-seen{0%,100%{--bloddie-seen:0}.1%,99.9%{--bloddie-seen:1}}' +
  `@media(prefers-reduced-motion:reduce){bloddie-player[data-css]:not([reduced-motion=ignore])>div>div>div{animation-play-state:paused;animation-delay:calc(var(--t)*-1*var(--s))}}`
