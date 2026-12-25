/** The pages that all adapters have to make the same of. */

export interface Item {
  file: string
  attributes: Record<string, string>
  /** CSS or the player, in a build. */
  becomes: 'css' | 'player'
}

export interface Case {
  /** A module of the page. */
  script?: string
  /** What else is in the page. */
  body?: string
  items: Item[]
}

const item = (file: string, becomes: Item['becomes'], attributes: Record<string, string> = {}): Item => ({ file, becomes, attributes: { autoplay: '', loop: '', style: 'width:200px', ...attributes } })
const { loop: _, ...once } = item('orbit', 'css', { id: 'once', render: 'css' }).attributes

export const cases: Record<string, Case> = {
  css: { items: [item('orbit', 'css', { id: 'a' }), item('orbit', 'css', { id: 'b', fit: 'cover', align: '0 1', segment: '10,40' })] },
  mixed: {
    script: `document.querySelector('#script')?.pause?.(); document.querySelector('.named')?.pause?.(); document.querySelector('bloddie-player#script')`,
    items: [
      item('orbit', 'css', { id: 'a' }),
      item('line', 'player', { id: 'line' }),
      item('orbit', 'player', { id: 'script' }),
      item('orbit', 'player', { id: 'class', class: 'other named' }),
      item('orbit', 'player', { id: 'asked', render: 'engine' }),
      item('orbit', 'player', { id: 'onclick', onclick: 'this.pause()' }),
    ],
  },
  handler: { body: `<button onclick="document.getElementById('held').pause()">x</button>`, items: [item('orbit', 'player', { id: 'held' })] },
  forced: { items: [{ file: 'orbit', becomes: 'css', attributes: once }] },
  segment: { items: [item('line', 'player', { id: 'part', segment: '12,30' })] },
  priority: { items: [item('blur', 'player', { id: 'first', priority: '', render: 'engine' })] },
  imports: {
    script: `import 'bloddie/element'
import { markup } from 'MARKUP'
import line from './line.json?bloddie'
import orbit from './orbit.json?bloddie&render=css'
document.querySelector('#here').innerHTML = markup(line, { id: 'line', autoplay: true, loop: true }) + markup(orbit, { id: 'orbit', autoplay: true, loop: true })`,
    body: '<div id="here" style="width:200px"></div>',
    items: [],
  },
}

export const attributesText = (attributes: Record<string, string>) => Object.entries(attributes).map(([name, value]) => (value ? ` ${name}="${value}"` : ` ${name}`)).join('')

export const tag = ({ file, attributes }: Item) => `<bloddie-player src="./${file}.json"${attributesText(attributes)}></bloddie-player>`

/** `script`: how the bundler gets it. */
export const html = ({ items, body = '' }: Case, script = '') =>
  `<!doctype html><html><head><meta charset="utf-8"><title>test</title>${script}</head><body>${items.map(tag).join('\n')}${body}</body></html>`
