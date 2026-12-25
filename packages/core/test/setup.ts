/** Builds the site of each adapter, serves it, and starts its development server. ONLY=astro,vite leaves out the others. */
import { adapters } from './adapters.ts'
import { serve } from './serve.ts'

export interface Made {
  build: string
  folder: string
  said: string
  dev: string
}

export default async function setup() {
  process.env.ASTRO_TELEMETRY_DISABLED = '1'
  const made: Record<string, Made> = {}
  const ends: (() => unknown)[] = []
  const only = process.env.ONLY?.split(',')
  for (const [name, start] of Object.entries(adapters)) {
    if (only && !only.includes(name)) continue
    const adapter = start()
    const { folder, said } = await adapter.build()
    const host = await serve(folder)
    const dev = await adapter.dev()
    ends.push(host.close, dev.close)
    made[name] = { build: host.url, folder, said, dev: dev.url }
  }
  process.env.BLODDIE_MADE = JSON.stringify(made)
  return async () => {
    await Promise.race([Promise.allSettled(ends.map((end) => end())), new Promise((done) => setTimeout(done, 3000))])
  }
}
