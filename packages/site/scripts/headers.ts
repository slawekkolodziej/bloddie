/** Writes `_headers` into the built site, which is where Cloudflare reads them from: the same that serve.ts sends to the tests. */
import { writeFileSync } from 'node:fs'
import { cached, headers } from './serve.ts'

const lines = (all: Record<string, string>) => Object.entries(all).map(([name, value]) => `  ${name}: ${value}\n`).join('')
// What two rules say about a header is joined, so the second one has to take the first back.
writeFileSync(new URL('../dist/_headers', import.meta.url), `/*\n${lines({ ...headers, 'cache-control': cached.other })}\n/_astro/*\n  ! cache-control\n${lines({ 'cache-control': cached.hashed })}`)
