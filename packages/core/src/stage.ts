/** The styles of what moves. Next to nothing else, as browsers get them with packages/tiny/src/sheet.ts. */

/**
 * For all of them, once in a page. An empty picture gives the size, as the canvas does for the player: unlike a `<div>`, it can also be
 * narrower than what is in it, say in a grid. The box over it is what `fit` and `align` refer to, and the stage in that follows them.
 *
 * All that moves takes its timing from the stage, so whoever writes that there changes all of it. None of it reads what the page may
 * have set for everything: the stage has its own value for each name that is read there.
 */
export const common = (outer: string) =>
  `${outer}{position:relative;width:100%;height:100%}` +
  `${outer}>div{position:absolute;inset:0;overflow:hidden;container-type:size}` +
  `${outer}>div>div{--w:min(100cqw,100cqh*var(--r));--x:.5;--y:.5;--n:infinite;--d:normal;--p:running;--s:0;position:absolute;overflow:hidden;container-type:inline-size;aspect-ratio:var(--r);width:var(--w);left:calc((100cqw - var(--w))*var(--x));top:calc((100cqh - var(--w)/var(--r))*var(--y));animation:var(--t) linear var(--n) var(--d) both var(--p)}` +
  `${outer}>div>div div{position:absolute;animation-duration:inherit;animation-timing-function:linear;animation-iteration-count:inherit;animation-direction:inherit;animation-play-state:inherit;animation-delay:inherit;animation-fill-mode:both}` +
  `${outer}>div>div svg{position:absolute;width:100%;height:100%}`

/** What a script plays has it in its shadow root, where only that says when it moves: see packages/tiny/src/sheet.ts. */
export const inShadow = common(':host>div')
