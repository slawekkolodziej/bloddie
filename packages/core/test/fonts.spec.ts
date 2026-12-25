/** Text in fonts. Whether it goes where the engine puts it is in packages/vite/test/compiled.spec.ts. */
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from '../src/compiled.ts'
import { convertHere } from '../src/convert.ts'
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
  expect(() => fontFiles('nowhere', root)).toThrow('there is no "nowhere", which the option "fonts" names')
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
  const made = (it: object) => compile(json(it), info.outputPath('cache'), () => undefined, fontFiles(root, '/'))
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
  const place = (root: string, more = {}) => ({ fonts: { allowSystemFonts: true }, root, cwd: root, platform: 'linux' as const, call: 'bloddie', ...more })
  const letters = (path?: string, more = {}): Letters => ({ name: 'hero.json', font: 'Inter SemiBold', ...(path && { path, system: true }), ...more })

  test('one font of the system', ({}, info) => {
    const root = info.outputPath('project')
    mkdirSync(join(root, 'src'), { recursive: true })
    expect(systemFonts([letters('/usr/share/fonts/inter/Inter-SemiBold.otf')], place(root))).toBe(`hero.json: text in the system font "Inter SemiBold" (/usr/share/fonts/inter/Inter-SemiBold.otf).
A machine without it, CI for example, gives the pages of such an animation the full engine instead.
To get the same result everywhere, add the font to the project. If its license allows copies (those of fonts that come with Windows or macOS usually do not):
  mkdir -p src/fonts && cp "/usr/share/fonts/inter/Inter-SemiBold.otf" src/fonts/
  bloddie({ fonts: { path: 'src/fonts', allowSystemFonts: true } })`)
    expect(systemFonts([letters('/a.otf', { system: undefined }), letters()], place(root))).toBeUndefined()
  })

  test('the command works, whatever files are called, and overwrites nothing', ({}, info) => {
    const root = info.outputPath('project')
    mkdirSync(join(root, 'my fonts'), { recursive: true })
    writeFileSync(join(root, 'my fonts/Inter.ttf'), 'mine')
    const names = ['Inter.ttf', 'x/Inter.ttf', 'Mont[wght].ttf', "It's $HOME `a` \\ \"b\".ttc"]
    mkdirSync(join(root, 'system/x'), { recursive: true })
    for (const name of names) writeFileSync(join(root, 'system', name), name)
    const all = names.flatMap((name) => [letters(join(root, 'system', name), { font: name }), letters(join(root, 'system', name), { font: name, name: 'b.json', strict: true })])
    const text = systemFonts(all, place(root, { fonts: { path: './my fonts', allowSystemFonts: true }, cwd: join(root, 'system') }))!
    expect(text).toContain('in hero.json and b.json')
    expect(text).toContain('and fails to build b.json, because its import asks for a compiled file.')
    expect(text).not.toContain('bloddie(')
    execFileSync('sh', ['-c', text.split('\n').at(-1)!], { cwd: join(root, 'system') })
    const made = Object.fromEntries(readdirSync(join(root, 'my fonts')).map((name) => [name, readFileSync(join(root, 'my fonts', name), 'utf8')]))
    expect(made).toEqual({ 'Inter.ttf': 'mine', 'Inter-2.ttf': names[0], 'Inter-3.ttf': names[1], [names[2]!]: names[2], [names[3]!]: names[3] })
  })

  test('on Windows', ({}, info) => {
    const root = info.outputPath('project')
    mkdirSync(root, { recursive: true })
    const text = systemFonts([letters('C:\\Windows\\Fonts\\arial.ttf'), letters("C:\\it's\\b[x].ttf", { font: 'B' })], place(root, { platform: 'win32', root: '.', cwd: '.' }))
    expect(text).toContain("usually do not), in PowerShell:\n  New-Item -ItemType Directory -Force ")
    expect(text).toContain(" | Out-Null; Copy-Item -LiteralPath 'C:\\Windows\\Fonts\\arial.ttf', 'C:\\it''s\\b[x].ttf' ")
  })

  test('no file for a font', ({}, info) => {
    const root = info.outputPath('project')
    mkdirSync(join(root, 'type'), { recursive: true })
    expect(missingFonts([letters()], place(root, { fonts: { path: 'type', allowSystemFonts: true } }))).toBe(`hero.json: text in the font "Inter SemiBold". No file for it was found in type or on this system, so only the full engine can show it.
To have it compiled, put the font file (TTF, OTF, WOFF or WOFF2) into type.
Where the font is installed, a build says which file it is, with a command that copies it.`)
    const text = missingFonts([letters(), letters(undefined, { font: 'B', url: 'https://example.com/b.ttf' })], place(root, { fonts: undefined, call: 'new BloddiePlugin' }))
    expect(text).toContain('No file for these fonts is in or next to the animation, so only the full engine can show them:\n  "Inter SemiBold" in hero.json\n  "B" in hero.json, which the animation has at https://example.com/b.ttf\n')
    expect(text).toContain("  new BloddiePlugin({ fonts: 'fonts' })\n")
    expect(text).toContain('"allowSystemFonts: true"')
  })
})
