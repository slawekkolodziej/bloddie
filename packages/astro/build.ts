import { copyFileSync } from 'node:fs'
import { adapter, folder } from '../core/build.ts'

const root = folder(import.meta.url)
await adapter(root, ['index', 'render', 'check'], ['astro', 'virtual:*'])
copyFileSync(root + 'src/Bloddie.astro', root + 'dist/Bloddie.astro')
