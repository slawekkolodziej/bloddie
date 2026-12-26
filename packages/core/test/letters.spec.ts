/** Letters that go from a font into the animation, and the question whether they should. */
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { clean } from '../src/words.ts'
import { ask, embedding, facts, isEditable, type Terminal } from '../src/ask.ts'
import { convertHere } from '../src/compiler.ts'
import { fontFiles } from '../src/fonts.ts'
import { archive, entries, packed, unpack } from '../src/images.ts'
import type { Lettered } from '../src/letters.ts'
import { font, sign } from './font.ts'

const json = (it: object) => Buffer.from(JSON.stringify(it))
const zip = (files: Record<string, object>) => archive(Object.entries(files).map(([name, it]) => ({ name, flags: 0, time: 0, ...packed(json(it)) })))
const LOTTIE_WEB = new URL('../../visual/node_modules/lottie-web/build/player/lottie_svg.js', import.meta.url)

test.describe('in files', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'needs no browser')

  /** What a file becomes with a font that nobody else has. */
  async function saved(source: Buffer, root: string, letters: Parameters<typeof font>[0] = {}) {
    mkdirSync(root, { recursive: true })
    writeFileSync(join(root, 'a.ttf'), font(letters))
    return (await convertHere(source, { film: true, letters: true, fonts: fontFiles(root, '/') })).lettered!
  }

  test('a file with its letters needs no font, looks the same, and is otherwise as before', async ({}, info) => {
    // As people have it, and with the mark that some editors put in front.
    const source = Buffer.from(`\uFEFF${JSON.stringify(sign('AVA x\rAxV'), null, 2)}\n`)
    const { data, problem } = await saved(source, info.outputPath('fonts'), { says: { 0: '© Nobody', 13: 'Take it', 14: 'https://example.com' }, embedding: 4 })
    expect(problem).toBeUndefined()
    const text = Buffer.from(data!).toString('utf8')
    const added = text.slice(text.indexOf(',"chars":['), text.lastIndexOf(']') + 1)
    expect(text.replace(added, '')).toBe(source.toString('utf8'))
    const { chars } = JSON.parse(`{${added.slice(1)}}`)
    expect(chars.map(({ ch, w, style, fFamily, 'bloddie:kern': kern }: Record<string, unknown>) => [ch, w, style, fFamily, kern])).toEqual([[' ', 60, 'Regular', 'Sample', undefined], ['A', 60, 'Regular', 'Sample', [86, -20]], ['V', 60, 'Regular', 'Sample', undefined], ['x', 60, 'Regular', 'Sample', undefined]])
    expect(chars[1].data.shapes[0].it[0].ks.k).toMatchObject({ v: [[5, 0], [5, -70], [55, -70], [55, 0]], c: true })
    // It has said so only if the compiler agrees, and without what is ours it would not.
    const { film, fonts } = await convertHere(data!, { film: true })
    expect(film && fonts).toBeUndefined()
    expect(film).toBeTruthy()
    const { film: others } = await convertHere(Buffer.from(text.replace(/,"bloddie:kern":\[[^\]]*\]/, '')), { film: true })
    expect(others!.data).not.toEqual(film!.data)
  })

  test('words, looks and fonts that only an expression gives are written, too', async ({}, info) => {
    const root = info.outputPath('fonts')
    const by = async (x: string, fName?: string) => {
      const file = sign('.', { font: fName ? { fName, fFamily: fName } : {} } as Parameters<typeof sign>[1])
      const { d } = file.layers[0]!.t
      return saved(json({ ...file, layers: [{ ...file.layers[0], t: { ...file.layers[0]!.t, d: { ...d, x } } }] }), root)
    }
    const { data } = await by('var $bm_rt = text.sourceText.style.setText(`A${"x"}`).setFontSize(30);')
    expect(JSON.parse(Buffer.from(data!).toString()).chars.map(({ ch }: { ch: string }) => ch)).toEqual(['A', 'x'])
    // A font in no list stays one, but it is looked for and does no harm.
    expect((await by("var $bm_rt = style.setText('AV').setFont('Sample-Regular');", 'Other')).problem).toBeTruthy()
  })

  test('an archive keeps everything else, and has to have one animation', async ({}, info) => {
    const files = { 'manifest.json': { version: '2', animations: [{ id: 'one' }] }, 'a/one.json': sign('AV'), 't/x.json': { rules: [] } }
    const { data } = await saved(zip(files), info.outputPath('fonts'))
    const made = entries(Buffer.from(data!))
    expect(made.map(({ name }) => name)).toEqual(Object.keys(files))
    expect(JSON.parse(unpack(made[1]!).toString()).chars).toHaveLength(2)
    expect(unpack(made[2]!)).toEqual(json({ rules: [] }))
    expect((await convertHere(data!, { film: true })).film).toBeTruthy()
    expect((await saved(zip({ ...files, 'a/two.json': sign('A') }), info.outputPath('fonts'))).problem).toMatch(/more than one animation/)
  })

  test('a letter that is not among them needs the font again', async ({}, info) => {
    const { data } = await saved(json(sign('AV')), info.outputPath('fonts'))
    const it = JSON.parse(Buffer.from(data!).toString())
    it.layers[0].t.d.k[0].s.t = 'AxV'
    const { film, filmProblem } = await convertHere(json(it), { film: true })
    expect(film).toBeUndefined()
    expect(filmProblem).toMatch(/text in the font "Sample Regular"/)
    // That one letter goes to the others.
    const more = await saved(json(it), info.outputPath('fonts'))
    expect(JSON.parse(Buffer.from(more.data!).toString()).chars.map(({ ch }: { ch: string }) => ch)).toEqual(['A', 'V', 'x'])
  })

  test('fonts that nobody can tell apart, or that are in no list, stay fonts', async ({}, info) => {
    const two = sign('A')
    two.fonts.list.push({ ...two.fonts.list[0]!, fName: 'Other' })
    two.layers.push(structuredClone(two.layers[0]!))
    two.layers[1]!.t.d.k[0]!.s.f = 'Other'
    expect((await saved(json(two), info.outputPath('fonts'))).problem).toMatch(/two fonts that are both called "Sample Regular"/)
    const none = sign('A')
    none.fonts.list = []
    expect((await saved(json(none), info.outputPath('fonts'))).problem).toMatch(/not in its list of fonts/)
  })
})

test('lottie-web finds the letters, too, and puts them where they go', async ({ page }, info) => {
  mkdirSync(info.outputPath('fonts'))
  writeFileSync(info.outputPath('fonts/a.ttf'), font())
  const it = sign('Ax xA')
  const { lettered } = await convertHere(json(it), { film: true, letters: true, fonts: fontFiles(info.outputPath('fonts'), '/') })
  const said: string[] = []
  page.on('console', (message) => said.push(message.text()))
  page.on('pageerror', (error) => said.push(error.message))
  await page.setContent('<body style="margin:0"><div id="at" style="width:200px;height:200px"></div>')
  await page.addScriptTag({ content: readFileSync(LOTTIE_WEB, 'utf8') })
  const boxes = await page.evaluate(async (animationData) => {
    const it = (window as any).lottie.loadAnimation({ container: document.querySelector('#at'), renderer: 'svg', loop: false, autoplay: false, animationData })
    await new Promise<void>((done) => (it.isLoaded ? done() : it.addEventListener('DOMLoaded', done)))
    it.goToAndStop(0, true)
    return [...document.querySelectorAll('svg g path')].map((path) => path.getBoundingClientRect()).filter(({ width }) => width).map(({ left, top, width, height }) => [left, top, width, height])
  }, JSON.parse(Buffer.from(lettered!.data!).toString()))
  expect(said).toEqual([])
  // At 60 px from 10, 100 on: the corners of each letter in font.ts, 36 px apart.
  const at = (i: number, [x, y, w, h]: number[]) => [10 + i * 36 + x!, 100 - y!, w, h]
  const [A, x] = [[3, 42, 30, 42], [3, 30, 30, 30]]
  const wanted = [at(0, A), at(1, x), at(3, x), at(4, A)]
  // It may draw all of them as one.
  if (boxes.length === 1) expect(boxes[0]!.map(Math.round)).toEqual([13, 58, 174, 42])
  else for (const [i, box] of boxes.entries()) for (const k of [0, 1, 2, 3]) expect(Math.abs(box[k]! - wanted[i]![k]!), `${i} ${k}`).toBeLessThan(0.6)
})

test.describe('the question', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'needs no browser')

  function terminal() {
    const input = Object.assign(new PassThrough(), { isTTY: true }) as unknown as Terminal['input'] & PassThrough
    let text = ''
    const waiting: (() => void)[] = []
    const output = { isTTY: true, write: (more: string) => { text += more; if (/\[y\/N\] $/.test(text)) waiting.splice(0).forEach((go) => go()) } }
    return { input, output, text: () => text, asked: () => new Promise<void>((go) => waiting.push(go)) }
  }
  const terms = [{ name: 'Inter SemiBold', copyright: 'Copyright 2020 The Inter Project Authors', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org', embedding: 0 }]
  const letters = async (_: string, source: Buffer): Promise<Lettered> => ({ data: Buffer.concat([source, Buffer.from('+')]), terms })
  const files = (root: string, ...names: string[]) => names.map((name) => { writeFileSync(join(root, name), name, { mode: 0o640 }); return { path: join(root, name), name, fonts: ['Inter SemiBold'] } })
  const root = (info: { outputPath(name: string): string }) => { const root = info.outputPath('project'); mkdirSync(root, { recursive: true }); return root }

  test('yes writes the file, and anything else does not', async ({}, info) => {
    const at = root(info)
    const io = terminal()
    const offers = files(at, 'a.json', 'b.json', 'c.json')
    let asked = io.asked()
    const done = ask(offers, letters, io, 5)
    for (const answer of ['y\n', '\n', 'YES\r\n']) {
      await asked
      asked = io.asked()
      io.input.write(answer)
    }
    await done
    expect(io.text()).toContain(`
  "Inter SemiBold": Copyright 2020 The Inter Project Authors
  License: SIL Open Font License 1.1 (https://openfontlicense.org)
  Embedding in documents: installable
Save the letters of "Inter SemiBold" in a.json? The build won't need the font any more. [y/N] The letters are in a.json now.
`)
    expect(['a.json', 'b.json', 'c.json'].map((name) => readFileSync(join(at, name), 'utf8'))).toEqual(['a.json+', 'b.json', 'c.json+'])
    expect(readdirSync(at)).toHaveLength(3)
  })

  test('no answer is a no to all, and whoever else reads goes on reading', async ({}, info) => {
    const io = terminal()
    const heard: string[] = []
    io.input.on('data', (data) => heard.push(`${data}`))
    await ask(files(root(info), 'a.json', 'b.json'), letters, io, 0.05)
    expect(io.text().match(/\[y\/N\]/g)).toHaveLength(1)
    io.input.write('r\n')
    await new Promise((go) => setTimeout(go, 20))
    expect(heard).toEqual(['r\n'])
    expect(readFileSync(info.outputPath('project/a.json'), 'utf8')).toBe('a.json')
  })

  test('a file that has changed meanwhile stays, and a link stays a link', async ({}, info) => {
    const at = root(info)
    const io = terminal()
    const offers = files(at, 'a.json', 'b.json')
    symlinkSync(join(at, 'b.json'), join(at, 'link.json'))
    let asked = io.asked()
    const done = ask([offers[0]!, { ...offers[1]!, path: join(at, 'link.json') }], letters, io, 5)
    await asked
    writeFileSync(join(at, 'a.json'), 'edited')
    asked = io.asked()
    io.input.write('y\n')
    await asked
    io.input.write('y\n')
    await done
    expect(io.text()).toContain('The letters were not saved, because a.json has changed in the meantime.')
    expect(readFileSync(join(at, 'a.json'), 'utf8')).toBe('edited')
    expect(readFileSync(join(at, 'b.json'), 'utf8')).toBe('b.json+')
    expect(readdirSync(at, { withFileTypes: true }).filter((it) => it.isSymbolicLink())).toHaveLength(1)
    expect(readdirSync(at)).toHaveLength(3)
  })

  test('what cannot be done is said and not asked', async ({}, info) => {
    const io = terminal()
    await ask(files(root(info), 'a.json'), async () => ({ problem: 'it would look different', terms }), io, 5)
    expect(io.text()).toBe('\nThe letters of "Inter SemiBold" can\'t be saved in a.json: it would look different.\n')
  })

  test('fonts only say what they say, and nothing that a terminal would obey', () => {
    expect(clean('\x1b]0;evil\x07\x1b[2Jred\u202Eder\u2028\u0085\t\n  x\u200B')).toBe(']0;evil [2Jred der x')
    expect(clean('ä'.repeat(300), 10)).toBe(`${'ä'.repeat(9)}…`)
    expect(facts({ name: 'A', copyright: '', license: '', url: '', embedding: 2 })).toBe(`  "A"\n  License: the font doesn't name one\n  Embedding in documents: restricted, you need the permission of the owner`)
    expect(facts({ name: 'A', copyright: '', license: 'See https://a.b', url: 'https://a.b' })).toContain('License: See https://a.b\n  Embedding in documents: the font doesn\'t say')
    expect([0, 2, 4, 8, 6, 0x104, 0x200].map(embedding)).toEqual(['installable', expect.stringMatching(/^restricted/), 'preview and print', 'editable', 'preview and print', 'preview and print, no subsetting', 'installable, bitmaps only'])
  })

  test('only files that somebody edits are offered', ({}, info) => {
    const at = root(info)
    for (const folder of ['src', 'node_modules/x', '.cache', 'made']) mkdirSync(join(at, folder), { recursive: true })
    const paths = ['src/a.json', 'node_modules/x/a.json', '.cache/a.json', 'made/a.json', '../a.json'].map((path) => join(at, path))
    paths.forEach((path) => writeFileSync(path, '{}'))
    execFileSync('git', ['init', '-q'], { cwd: at })
    writeFileSync(join(at, '.gitignore'), 'made\n')
    expect(paths.map((path) => isEditable(path, at))).toEqual([true, false, false, false, false])
  })
})
