/** Styles that are the same for all animations. Not next to the code that writes animations, which browsers get, too. */

/** The size of the element is that of the picture, as later that of the canvas, and both follow the page. */
export const css =
  ':where(bloddie-player:not([hidden])){display:block}' +
  'bloddie-player>img[data-still]{display:block;width:100%;height:100%;max-width:none;object-fit:contain}' +
  ['cover', 'fill', 'none', 'scale-down'].map((fit) => `bloddie-player[fit=${fit}]>img[data-still]{object-fit:${fit}}`).join('')

/** The same as code, for projects without a rule for stylesheets. */
export const inject = `if(globalThis.document&&!document.getElementById('bloddie-still')){const s=document.createElement('style');s.id='bloddie-still';s.textContent=${JSON.stringify(css)};document.head.prepend(s)}`

const outer = 'bloddie-player[data-css]>div'
const box = `${outer}>div`
const stage = `${box}>div`
/**
 * For all of them, once in a page. An empty picture gives the size, as the canvas does for the player: unlike a `<div>`, it can also be
 * narrower than what is in it, say in a grid. The box over it is what `fit` and `align` refer to, and the stage in
 * that follows them.
 *
 * Off screen, `content-visibility` stops the work but not the time. Where there are view timelines, everything
 * pauses at once, as in the player. All that has a name here has one that no page uses.
 */
export const base =
  ':where(bloddie-player:not([hidden])){display:block}' +
  `${outer}{position:relative;width:100%;height:100%}` +
  `${outer}>svg{display:block;width:100%;height:100%}` +
  `${box}{position:absolute;inset:0;overflow:hidden;container-type:size;content-visibility:auto}` +
  `${stage}{--w:min(100cqw,100cqh*var(--r));--x:.5;--y:.5;--n:infinite;--d:normal;--p:running;--s:0;position:absolute;overflow:hidden;container-type:inline-size;aspect-ratio:var(--r);width:var(--w);left:calc((100cqw - var(--w))*var(--x));top:calc((100cqh - var(--w)/var(--r))*var(--y))}` +
  `${stage} div{position:absolute;animation-duration:var(--t);animation-timing-function:linear;animation-iteration-count:var(--n);animation-direction:var(--d);animation-play-state:var(--p);animation-fill-mode:both}` +
  `${stage} svg{position:absolute;width:100%;height:100%}` +
  `@supports(animation-timeline:view()){${box}{animation:bloddie-seen linear both;animation-timeline:view()}}` +
  '@keyframes bloddie-seen{0%,100%{--bloddie-seen:0}.1%,99.9%{--bloddie-seen:1}}' +
  `@container style(--bloddie-seen:0){${stage} div{animation-play-state:paused}}` +
  `@media(prefers-reduced-motion:reduce){bloddie-player[data-css]:not([reduced-motion=ignore])>div>div>div div{animation-play-state:paused;animation-delay:calc(var(--t)*-1*var(--s))}}`
