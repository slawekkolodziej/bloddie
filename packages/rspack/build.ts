import { adapter, folder } from '../core/build.ts'

await adapter(folder(import.meta.url), ['index', 'loader'])
