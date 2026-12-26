/** Styles that are the same for all animations. Not next to the code that writes animations, which browsers get, too. */

/** The size of the element is that of the picture, as later that of the canvas, and both follow the page. */
export const css =
  ':where(bloddie-player:not([hidden])){display:block}' +
  'bloddie-player>img[data-still]{display:block;width:100%;height:100%;max-width:none;object-fit:contain}' +
  ['cover', 'fill', 'none', 'scale-down'].map((fit) => `bloddie-player[fit=${fit}]>img[data-still]{object-fit:${fit}}`).join('')

/** The same as code, for projects without a rule for stylesheets. */
export const inject = `if(globalThis.document&&!document.getElementById('bloddie-still')){const s=document.createElement('style');s.id='bloddie-still';s.textContent=${JSON.stringify(css)};document.head.prepend(s)}`

/**
 * For all of them, once in a page. An empty picture gives the size, as the canvas does for the player: unlike a `<div>`, it can also be
 * narrower than what is in it, say in a grid. The box over it is what `fit` and `align` refer to, and the stage in that follows them.
 *
 * All that moves takes its timing from the stage, so whoever writes that there changes all of it. None of it reads what the page may
 * have set for everything: the stage has its own value for each name that is read there.
 */
const common = (outer: string) =>
  `${outer}{position:relative;width:100%;height:100%}` +
  `${outer}>div{position:absolute;inset:0;overflow:hidden;container-type:size}` +
  `${outer}>div>div{--w:min(100cqw,100cqh*var(--r));--x:.5;--y:.5;--n:infinite;--d:normal;--p:running;--s:0;position:absolute;overflow:hidden;container-type:inline-size;aspect-ratio:var(--r);width:var(--w);left:calc((100cqw - var(--w))*var(--x));top:calc((100cqh - var(--w)/var(--r))*var(--y));animation:var(--t) linear var(--n) var(--d) both var(--p)}` +
  `${outer}>div>div div{position:absolute;animation-duration:inherit;animation-timing-function:linear;animation-iteration-count:inherit;animation-direction:inherit;animation-play-state:inherit;animation-delay:inherit;animation-fill-mode:both}` +
  `${outer}>div>div svg{position:absolute;width:100%;height:100%}`

/** What a script plays has it in its shadow root, where only that says when it moves: see packages/tiny/src/sheet.ts. */
export const inShadow = common(':host>div')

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
