import bloddie from '@bloddie/astro'
import { defineConfig } from 'astro/config'
import { weigh } from './scripts/weigh.ts'

/** Where the site is on its host, such as "/bloddie". scripts/relative.ts makes one that works in any folder. */
const base = process.env.BASE ?? '/'

export default defineConfig({
  base,
  site: process.env.SITE,
  trailingSlash: 'ignore',
  build: { format: 'file', inlineStylesheets: 'always' },
  devToolbar: { enabled: false },
  integrations: [bloddie(), weigh()],
})
