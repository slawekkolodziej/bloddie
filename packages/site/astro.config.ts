import bloddie from '@bloddie/astro'
import { defineConfig } from 'astro/config'
import { weigh } from './scripts/weigh.ts'

/** Where the site is on its host, such as "/site" for the preview. */
const base = process.env.BASE ?? '/'

export default defineConfig({
  base,
  site: process.env.SITE,
  outDir: process.env.OUT ?? './dist',
  trailingSlash: 'ignore',
  build: { format: 'file', inlineStylesheets: 'always' },
  devToolbar: { enabled: false },
  integrations: [bloddie(), weigh()],
})
