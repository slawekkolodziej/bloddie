/** `npx bloddie optimize`, as somebody types it. */
import { expect, test } from '@playwright/test'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { photo } from './adapters.ts'

test.skip(({ browserName }) => browserName !== 'chromium', 'needs no browser')

const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url))
const run = (cwd: string, ...args: string[]) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '--disable-warning=ExperimentalWarning' } })
  return { status, stdout, stderr }
}
const base = { v: '5.9.0', fr: 60, ip: 0, op: 60, w: 100, h: 100 }
const flat = JSON.stringify({ ...base, layers: [{ ty: 4, ip: 0, op: 60, st: 0, ks: {}, shapes: [{ ty: 'rc', p: { a: 0, k: [50, 50] }, s: { a: 0, k: [40, 40] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0, 0] }, o: { a: 0, k: 100 } }] }] })
const picture = (asset: object) => JSON.stringify({ ...base, layers: [{ ty: 2, ip: 0, op: 60, st: 0, refId: 'a', ks: {} }], assets: [{ id: 'a', w: 300, h: 300, ...asset }] })
const files = { 'hero.json': picture({ u: '', e: 1, p: `data:image/png;base64,${photo.toString('base64')}` }), 'sub/flat.json': flat, 'sub/next.json': picture({ u: 'images/', p: 'a.png' }), 'sub/images/a.png': photo }

function folder(at: string, all: Record<string, string | Buffer> = files) {
  for (const [name, data] of Object.entries(all)) {
    mkdirSync(dirname(join(at, name)), { recursive: true })
    writeFileSync(join(at, name), data)
  }
  return at
}

test('one file gets a smaller one next to it, and a table says how much', ({}, info) => {
  const at = folder(info.outputPath('in'))
  const { status, stdout } = run(at, 'optimize', 'hero.json')
  expect(stdout).toMatch(/^File +Before +After +Saved\nhero\.json +[\d.]+ KB +[\d.]+ KB +\d\d% +hero\.min\.json\n/)
  expect(status).toBe(0)
  expect(readFileSync(join(at, 'hero.json'), 'utf8')).toBe(files['hero.json'])
  expect(readFileSync(join(at, 'hero.min.json'), 'utf8')).toContain('data:image/webp')
  // It has nothing that could get smaller, so there is nothing to write.
  expect(run(at, 'optimize', 'sub/flat.json').stdout).toContain('Try --format compiled')
  expect(existsSync(join(at, 'sub/flat.min.json'))).toBe(false)
})

test('a folder keeps its structure, and files that fail do not stop the others', ({}, info) => {
  const at = folder(info.outputPath('in'), { ...files, 'bad.json': '<html>', 'lost.json': picture({ u: '', p: 'gone.png' }), 'done.min.json': flat })
  const { status, stdout } = run(at, 'optimize', '.', '-o', '../out', '--format', 'compiled')
  expect(stdout).toMatch(/bad\.json .* - .*not a Lottie file/)
  expect(stdout).toMatch(/lost\.json .* - .*not compiled: .*gone\.png/)
  expect(stdout).toMatch(/Total of 3 /)
  expect(stdout).not.toContain('done.min.json')
  expect(status).toBe(1)
  for (const name of ['hero.bin', 'sub/flat.bin', 'sub/next.bin']) expect(existsSync(info.outputPath('out', name)), name).toBe(true)
  for (const name of ['bad.bin', 'lost.bin', 'lost.json']) expect(existsSync(info.outputPath('out', name)), name).toBe(false)
})

test('it writes where it is told, but never over the original', ({}, info) => {
  const at = folder(info.outputPath('in'))
  expect(run(at, 'optimize', 'sub/flat.json', '-o', 'new/still.svg', '--format', 'svg').status).toBe(0)
  expect(readFileSync(join(at, 'new/still.svg'), 'utf8')).toMatch(/^<svg/)
  const over = run(at, 'optimize', 'hero.json', '-o', 'hero.json')
  expect([over.status, readFileSync(join(at, 'hero.json'), 'utf8')]).toEqual([1, files['hero.json']])
  expect(over.stdout).toContain('would replace the original')
  expect(run(at, 'optimize', '.', '-o', '.').stdout).toContain('would replace the original')
})

test('mistakes get an answer that helps', ({}, info) => {
  const at = folder(info.outputPath('in'))
  for (const [args, words] of [[['optimize'], 'Which file'], [['optimize', 'none.json'], '"none.json" does not exist'], [['optimize', 'hero.json', '--format', 'gif'], 'lottie, compiled, svg'], [['shrink'], 'Unknown command "shrink"'], [['optimize', 'hero.json', '--quality', '3'], '--quality'], [['optimize', 'sub/images'], 'no .json or .lottie files']] as const) {
    const { status, stderr } = run(at, ...args)
    expect(stderr).toContain(words)
    expect(stderr).toContain('--help')
    expect(status).toBe(2)
  }
  for (const args of [['--help'], ['optimize', '-h'], []]) expect(run(at, ...args)).toMatchObject({ status: 0, stdout: expect.stringContaining('npx bloddie optimize hero.json') })
})

test('it serves a folder to try things out', async ({}, info) => {
  const at = folder(info.outputPath('in'))
  writeFileSync(info.outputPath('secret.json'), flat)
  const port = 20_000 + Math.floor(Math.random() * 20_000)
  const server = spawn(process.execPath, [cli, 'optimize', '.', '--serve', `${port}`], { cwd: at })
  try {
    await new Promise((done) => server.stdout.once('data', done))
    const get = (query: string) => fetch(`http://localhost:${port}/?${query}`)
    const answer = await get('file=sub/next.json&format=compiled&v=1')
    expect([answer.status, answer.headers.get('x-bloddie')]).toEqual([200, 'compiled'])
    expect((await get('file=../secret.json')).status).toBe(400)
    expect((await get('file=none.json')).status).toBe(404)
  } finally {
    server.kill()
  }
})
