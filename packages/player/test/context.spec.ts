/** Which kind of canvas the worker asks for. */
import type * as Parts from './parts.ts'
import { expect, test } from './helpers.ts'

const safari = 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15'
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const browsers: [name: string, platform: string, agent: string, cpu: boolean][] = [
  ['Safari on a Mac', 'MacIntel', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${safari}`, false],
  ['Safari on an iPad', 'iPad', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${safari}`, false],
  ['Safari on an iPhone', 'iPhone', `${iphone} Version/27.2 Mobile/15E148 Safari/604.1`, false],
  ['Chrome on an iPhone', 'iPhone', `${iphone} CriOS/149.0.0.0 Mobile/15E148 Safari/604.1`, false],
  ['Firefox on an iPhone', 'iPhone', `${iphone} FxiOS/151.0 Mobile/15E148 Safari/605.1.15`, false],
  ['WebKitGTK', 'Linux x86_64', `Mozilla/5.0 (X11; Linux x86_64) ${safari}`, true],
  ['WebKitGTK that calls itself a Mac', 'Linux x86_64', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${safari}`, true],
  ['Chrome on Linux', 'Linux x86_64', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36', false],
  ['Chrome on Android', 'Linux armv81', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36', false],
  ['Firefox on Linux', 'Linux x86_64', 'Mozilla/5.0 (X11; Linux x86_64; rv:151.0) Gecko/20100101 Firefox/151.0', false],
]

test('only WebKit on Linux gets a canvas for the processor', async () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!
  try {
    for (const [name, platform, userAgent, cpu] of browsers) {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { platform, userAgent } })
      const { cpuCanvas }: typeof Parts = await import(`${new URL('.build/parts.js', import.meta.url)}?${encodeURIComponent(name)}`)
      expect(cpuCanvas, name).toBe(cpu)
    }
  } finally {
    Object.defineProperty(globalThis, 'navigator', before)
  }
})
