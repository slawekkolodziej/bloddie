/** Writes `_headers` and `_redirects` into the built site, which is where Cloudflare reads them from: the same that serve.ts does for the tests. */
import { writeFileSync } from 'node:fs'
import { cached, headers, loose } from './serve.ts'

const lines = (all: Record<string, string>) => Object.entries(all).map(([name, value]) => `  ${name}: ${value}\n`).join('')
// What two rules say about a header is joined, so the second one has to take the first back.
writeFileSync(new URL('../dist/_headers', import.meta.url), `/*\n${lines({ ...headers, 'cache-control': cached.other })}\n/_astro/*\n  ! cache-control\n${lines({ 'cache-control': cached.hashed })}\n/bench/*\n  ! content-security-policy\n${lines({ 'content-security-policy': loose['content-security-policy'] })}`)
// A first visit in the benchmark has a path of its own, so that no cache knows it.
writeFileSync(new URL('../dist/_redirects', import.meta.url), '/bench/fresh/:visit/* /bench/:splat 200\n')
