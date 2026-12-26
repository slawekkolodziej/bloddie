/** Text in fonts. Whether it goes where the engine puts it is in packages/vite/test/compiled.spec.ts. */
import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from '../src/compiled.ts'
import { convertHere } from '../src/compiler.ts'
import { fontFiles, missingFonts, systemFonts, type Letters } from '../src/fonts.ts'
import { collection, font, sign } from './font.ts'

test.skip(({ browserName }) => browserName !== 'chromium', 'needs no browser')

const json = (it: object) => Buffer.from(JSON.stringify(it))
const uri = (data: Buffer) => `data:font/ttf;base64,${data.toString('base64')}`

test('text gets the same outlines from every kind of file, and pairs are close', async ({}, info) => {
  const root = info.outputPath('fonts')
  const made = async (kind: 'ttf' | 'woff' | 'woff2', letters = {}) => {
    mkdirSync(join(root, kind), { recursive: true })
    writeFileSync(join(root, kind, `sample.${kind}`), font(letters, kind))
    const { film, filmProblem, fonts } = await convertHere(json(sign('AV x')), { film: true, fonts: fontFiles(kind, root) })
    expect(filmProblem).toBeUndefined()
    expect(fonts!.map(({ path }) => path)).toEqual([join(root, kind, `sample.${kind}`)])
    return Buffer.from(film!.data).toString('hex')
  }
  const all = await made('ttf')
  expect(await made('woff')).toBe(all)
  expect(await made('woff2')).toBe(all)
  expect(await made('ttf', { pairs: {} })).not.toBe(all)
})

test('a file has to be of the very font, or the report says what is missing', async ({}, info) => {
  const root = info.outputPath('fonts')
  mkdirSync(join(root, 'deep/er'), { recursive: true })
  const why = async (it: object) => (await convertHere(json(it), { film: true, fonts: fontFiles(root, '/') })).filmProblem
  expect(await why(sign('A'))).toBe('it has text in the font "Sample Regular", and there is no file for it')
  expect(await why(sign('A', { font: { fPath: 'https://example.com/a.ttf', origin: 3 } }))).toMatch(/and there is no file for it: builds do not download https:\/\/example\.com\/a\.ttf$/)

  writeFileSync(join(root, 'other.ttf'), font({ family: 'Sampler' }))
  writeFileSync(join(root, 'bold.ttf'), font({ style: 'Bold', weight: 700 }))
  expect(await why(sign('A'))).toMatch(/there are only other styles of it: 700$/)
  // As Google names the styles that it makes of one file.
  writeFileSync(join(root, 'deep/er/x.ttf'), font({ family: 'Sample Thin', style: 'SemiBold', weight: 600 }))
  expect(await why(sign('A', { font: { fName: 'Sample-SemiBold', fStyle: 'SemiBold' } }))).toBeUndefined()
  expect(await why(sign('A'))).toMatch(/other styles of it: 700, 600$/)
  writeFileSync(join(root, 'regular.woff'), font({}, 'woff'))
  expect(await why(sign('A'))).toBeUndefined()
  expect(await why(sign('AB'))).toMatch(/regular\.woff has no "B" \(U\+0042\)$/)
  expect(await why(sign('שלום'))).toMatch(/only a browser can put "ש" \(U\+05E9\) next to other characters$/)
  // Nobody sees it.
  expect(await why({ ...sign('B'), layers: [...sign('A').layers, { ...sign('B').layers[0], hd: true }] })).toBeUndefined()
  // What one file lacks can be in another of the same font, as for the alphabets of the web.
  writeFileSync(join(root, 'regular-2.woff2'), font({ letters: { B: [[0, 0], [0, 500], [500, 0]] } }, 'woff2'))
  expect(await why(sign('AB'))).toBeUndefined()
  expect(() => fontFiles('nowhere', root)).toThrow('the option "fonts" names "nowhere", but there is no such file or folder')
})

test('what comes with the animation is first', async ({}, info) => {
  const root = info.outputPath('fonts')
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'a.ttf'), font({ letters: { A: [[0, 0], [0, 100], [100, 0]], V: [[0, 0], [0, 100], [100, 0]] } }))
  const fonts = fontFiles(root, '/')
  const film = async (it: object, more = {}) => {
    const made = await convertHere(json(it), { film: true, fonts, ...more })
    expect(made.filmProblem).toBeUndefined()
    return { text: Buffer.from(made.film!.data).toString('hex'), fonts: made.fonts }
  }
  const own = await film(sign('A', { font: { fPath: uri(font()), origin: 3 } }))
  expect(own.fonts).toEqual([])
  const near = await film(sign('A', { font: { fPath: 'fonts/a.woff2', origin: 3 } }), { load: (path: string) => (path === 'fonts/a.woff2' ? font({}, 'woff2') : undefined) })
  expect(near).toEqual(own)
  const given = await film(sign('A'))
  expect([given.text === own.text, given.fonts?.length]).toEqual([false, 1])
  // Outlines in the animation need none.
  const chars = [{ ch: 'A', fFamily: 'Sample', style: 'Regular', size: 60, w: 60, data: { shapes: [{ ty: 'gr', it: [{ ty: 'sh', ks: { a: 0, k: { c: true, v: [[0, 0], [50, 0], [0, -50]], i: [[0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0]] } } }] }] } }]
  expect((await film({ ...sign('A'), chars })).fonts).toBeUndefined()
  // Unless it has only some of them, as when somebody has changed the text later.
  expect((await convertHere(json({ ...sign('AV'), chars }), { film: true })).filmProblem).toMatch(/there is no file for it$/)
  expect((await film({ ...sign('AV'), chars })).fonts).toHaveLength(1)
})

test('fonts of the machine are only used if somebody says so', async () => {
  expect(fontFiles(undefined, '/')).toEqual([])
  expect(fontFiles({}, '/')).toEqual([])
  expect(fontFiles({ allowSystemFonts: false }, '/')).toEqual([])
  expect(fontFiles({ allowSystemFonts: true }, '/').every(({ system }) => system)).toBe(true)
})

test('damaged fonts are said to be damaged, and stop nothing', async () => {
  let seed = 1
  const some = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  const good = { ttf: font(), woff: font({}, 'woff'), woff2: font({}, 'woff2') }
  const seen = { fine: 0, refused: 0 }
  for (let i = 0; i < 600; i++) {
    const bad = Buffer.from(Object.values(good)[i % 3]!)
    for (let k = 0; k <= i % 4; k++) bad[some(bad.length)] = some(256)
    const { filmProblem } = await convertHere(json(sign('AV x', { font: { fPath: uri(bad.subarray(0, i % 9 ? bad.length : some(bad.length))), origin: 3 } })), { film: 'listing' })
    seen[filmProblem ? 'refused' : 'fine']++
    if (filmProblem) expect(filmProblem).toMatch(/^it has text in the font/)
  }
  expect(seen.fine).toBeGreaterThan(50)
  expect(seen.refused).toBeGreaterThan(50)
})

test('a build compiles text again when there are other fonts', async ({}, info) => {
  const root = info.outputPath('fonts')
  mkdirSync(root, { recursive: true })
  const made = (it: object) => compile(json(it), info.outputPath('cache'), { load: () => undefined }, fontFiles(root, '/'))
  expect((await made(sign('A'))).problem).toMatch(/Sample Regular/)
  writeFileSync(join(root, 'a.ttf'), font())
  const { film, fonts } = await made(sign('A'))
  expect(film).toBeTruthy()
  expect(fonts).toHaveLength(1)
  expect(await made(sign('A'))).toEqual({ film, fonts })
  writeFileSync(join(root, 'a.ttf'), font({ letters: { A: [[0, 0], [0, 100], [100, 0]] } }))
  expect((await made(sign('A'))).film!.data).not.toEqual(film!.data)
})

test('a collection is as good as the fonts in it', async ({}, info) => {
  const root = info.outputPath('fonts')
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'all.ttc'), collection(font({ family: 'Other' }), font()))
  const { film, fonts } = await convertHere(json(sign('AV x')), { film: true, fonts: fontFiles(root, '/') })
  expect(fonts).toEqual([{ font: 'Sample Regular', path: join(root, 'all.ttc') }])
  const alone = await convertHere(json(sign('AV x', { font: { fPath: uri(font()), origin: 3 } })), { film: true })
  expect(film!.data).toEqual(alone.film!.data)
})

test('only files that letters come from count', async ({}, info) => {
  const root = info.outputPath('fonts')
  mkdirSync(root, { recursive: true })
  for (const [name, letters] of Object.entries({ a: {}, b: {}, c: { letters: { B: [[0, 0], [0, 500], [500, 0]] as [number, number][] } } })) writeFileSync(join(root, `${name}.ttf`), font(letters))
  const used = async (text: string) => (await convertHere(json(sign(text)), { film: true, fonts: fontFiles(root, '/') })).fonts!.map(({ path }) => path!.at(-5))
  expect(await used('A')).toEqual(['a'])
  expect(await used('AB')).toEqual(['a', 'c'])
})

test.describe('the advice about fonts', () => {
  const place = (root: string, more = {}) => ({ fonts: { allowSystemFonts: true }, root, call: 'bloddie', ...more })
  const letters = (path?: string, more = {}): Letters => ({ name: 'hero.json', font: 'Inter SemiBold', ...(path && { path, system: true }), ...more })

  test('fonts of the system', ({}, info) => {
    const root = info.outputPath('project')
    mkdirSync(join(root, 'src'), { recursive: true })
    const one = [letters('/usr/share/fonts/inter/Inter-SemiBold.otf')]
    const start = `hero.json: text in the system font "Inter SemiBold" (/usr/share/fonts/inter/Inter-SemiBold.otf).
Other computers, such as your CI server, may not have this font. There, the page gets the engine.
To get the same result everywhere, `
    const end = `put the font file into src/fonts, if its license allows that, and add the folder to your config:
  bloddie({ fonts: { path: 'src/fonts', allowSystemFonts: true } })`
    expect(systemFonts(one, place(root))).toBe(start + end)
    expect(systemFonts(one, place(root), 'end')).toBe(`${start}let this build save the letters in the animation (it asks at the end), or ${end}`)
    expect(systemFonts(one, place(root), 'build')).toBe(`${start}run a build in a terminal and let it save the letters in the animation, or ${end}`)
    expect(systemFonts(one, place(root), 'key')).toBe(`${start}${end}\nOr press g + enter to save its letters in hero.json.`)
    expect(systemFonts([letters('/a.otf', { system: undefined }), letters()], place(root))).toBeUndefined()

    mkdirSync(join(root, 'my fonts'))
    const text = systemFonts([letters('/a.otf', { font: 'A' }), letters('/b.otf', { font: 'B', name: 'b.json', strict: true })], place(root, { fonts: { path: './my fonts', allowSystemFonts: true } }), 'key')!
    expect(text).toContain('  "A" (/a.otf) in hero.json\n  "B" (/b.otf) in b.json\n')
    expect(text).toContain('and the build of b.json fails, because the import asks for a compiled file.')
    expect(text).toContain('put the font file into ./my fonts, if its license allows that.\nOr press g + enter to save their letters in hero.json and b.json.')
  })

  test('no file for a font', ({}, info) => {
    const root = info.outputPath('project')
    mkdirSync(join(root, 'type'), { recursive: true })
    expect(missingFonts([letters()], place(root, { fonts: { path: 'type', allowSystemFonts: true } }))).toBe(`hero.json: text in the font "Inter SemiBold". No file for it was found in type or on this system, so only the engine can show it.
To compile the text, put the font file (TTF, OTF, WOFF or WOFF2) into type.
Or run the build on a computer that has the font. It then offers to save the letters in the animation.`)
    const text = missingFonts([letters(), letters(undefined, { font: 'B', url: 'https://example.com/b.ttf' })], place(root, { fonts: undefined, call: 'new BloddiePlugin' }))
    expect(text).toContain('No file for these fonts is in or next to the animation, so only the engine can show them:\n  "Inter SemiBold" in hero.json\n  "B" in hero.json (the animation links to https://example.com/b.ttf)\n')
    expect(text).toContain("  new BloddiePlugin({ fonts: 'fonts' })\n")
    expect(text).toContain('"allowSystemFonts: true"')
  })
})
