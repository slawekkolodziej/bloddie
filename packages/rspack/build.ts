import { adapter, folder } from '../core/adapter.ts'

await adapter(folder(import.meta.url), ['index', 'loader', 'app'])
