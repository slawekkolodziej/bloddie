/** The guides of this repository for language models: /llms.txt links to a copy of each in /docs. */
import { posix } from 'node:path'
import { repository } from './links.ts'
import readme from '../../../../README.md?raw'
import optimize from '../../../../docs/optimize.md?raw'
import machines from '../../../../docs/state-machines.md?raw'
import expressions from '../../../../docs/expressions.md?raw'
import support from '../../../../docs/support.md?raw'
import fonts from '../../../../docs/fonts.md?raw'
import astro from '../../../astro/README.md?raw'
import bun from '../../../esbuild/bun/README.md?raw'
import esbuild from '../../../esbuild/README.md?raw'
import player from '../../../player/README.md?raw'
import rive from '../../../rive/README.md?raw'
import rspack from '../../../rspack/README.md?raw'
import vite from '../../../vite/README.md?raw'

interface Guide { name: string; path: string; text: string; about: string }

export const front = { path: 'README.md', text: readme }
export const guides: Record<string, Guide[]> = {
  'Build tools': [
    { name: 'vite', path: 'packages/vite/README.md', text: vite, about: 'the main guide, with what the build does, React, Vue and Svelte, colors, fonts, images and all options' },
    { name: 'rspack', path: 'packages/rspack/README.md', text: rspack, about: 'Rspack, Rsbuild and webpack 5' },
    { name: 'esbuild', path: 'packages/esbuild/README.md', text: esbuild, about: 'esbuild 0.17 or later' },
    { name: 'bun', path: 'packages/esbuild/bun/README.md', text: bun, about: 'Bun 1.4 or later' },
    { name: 'astro', path: 'packages/astro/README.md', text: astro, about: 'Astro 7' },
  ],
  'The player': [
    { name: 'player', path: 'packages/player/README.md', text: player, about: 'the `<bloddie-player>` tag with its attributes, methods and events, sound, state machines, and use without a build tool' },
    { name: 'rive', path: 'packages/rive/README.md', text: rive, about: 'which `.riv` files play, and how' },
  ],
  'Files from a CMS or from users': [
    { name: 'optimize', path: 'docs/optimize.md', text: optimize, about: 'optimize Lottie and `.riv` files on a server or on the command line' },
  ],
  Optional: [
    { name: 'support', path: 'docs/support.md', text: support, about: 'which features of Lottie and Rive files work, next to other players' },
    { name: 'state-machines', path: 'docs/state-machines.md', text: machines, about: 'how state machines of `.lottie` files run' },
    { name: 'expressions', path: 'docs/expressions.md', text: expressions, about: 'which After Effects expressions work' },
    { name: 'fonts', path: 'docs/fonts.md', text: fonts, about: 'which font the build uses' },
  ],
}

/** `text` of the file `path` with links that work from anywhere: to a guide where `at` (an address that ends with a slash) has it, otherwise to the repository. */
export function linked({ path, text }: { path: string; text: string }, at: string) {
  const all = Object.values(guides).flat()
  // Examples stay as they are: the first alternative takes whole blocks of code.
  return text.replace(/^ *```[^]*?^ *```|\]\((?![\w+.-]+:|#)([^)#\s]+)/gm, (whole, to?: string) => {
    if (!to) return whole
    const target = posix.join(posix.dirname(path), to).replace(/\/$/, '')
    const guide = all.find((it) => it.path === target || it.path === `${target}/README.md`)
    return `](${guide ? `${at}docs/${guide.name}.md` : `${repository}/${/\.\w+$|LICENSE$/.test(target) ? 'blob' : 'tree'}/main/${target}`}`
  })
}

/** Where the site is, as far as the build knows. */
export const home = (site: URL | undefined) => {
  const base = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/`
  return site ? new URL(base, site).href : base
}
