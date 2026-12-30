/**
 * What a build makes of the whole corpus: `node scripts/count.ts [AT ONCE]`. The product page quotes the result, `packages/site/src/data/corpus.json`.
 * It takes the files that nobody chose for what is in them (`pick` is `broad`), and all Rive files. Holdout files are only counted: nothing here names a file.
 */
import { type ChildProcess, fork } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Answer, Job } from '../server/builder.ts'
import { fileOf } from '../server/paths.ts'

const list = (name: string) => {
  const [head, ...rows] = readFileSync(new URL(`../../../scripts/${name}.tsv`, import.meta.url), 'utf8').trim().split('\n').map((line) => line.split('\t'))
  return rows.map((row) => Object.fromEntries(head!.map((key, i) => [key, row[i] ?? ''])) as Record<string, string>)
}
interface One { path: string; format: 'lottie' | 'rive'; website: boolean }
const all: One[] = [
  // The plugin does not take stickers of Telegram and packed folders.
  ...list('corpus').filter((it) => it.kind === 'real' && it.pick === 'broad' && /\.(json|lottie)$/.test(it.path!)).map((it) => ({ path: it.path!, format: 'lottie' as const, website: it.category === 'website' })),
  ...list('rive-corpus').map((it) => ({ path: it.path!, format: 'rive' as const, website: false })),
].filter(({ path }) => existsSync(fileOf(path)))

/** A build gives up on a file after 60 seconds, too. This is for one that hangs. */
const LIMIT = 150_000
const kinds = { css: 0, compiled: 0, engine: 0, refused: 0, failed: 0 }
type Sum = typeof kinds & { files: number }
const sums: Record<string, Sum> = {}
/** Of the compiled Lottie files, how many need a player of so many KB on a page of their own. */
const players = new Map<number, number>()
const why = new Map<string, number>()

const temp = mkdtempSync(join(tmpdir(), 'count-')), total = all.length
let done = 0
function add({ format, website }: One, answer: Answer) {
  const made = 'made' in answer ? answer.made : undefined
  const kind = !made ? (format === 'rive' ? 'refused' : 'failed') : made.kind === 'css' || (made as { as?: string }).as === 'css' ? 'css' : made.kind === 'engine' ? 'engine' : 'compiled'
  if (!made || kind === 'engine') {
    // Without what is particular to one file.
    const text = (made ? made.report.join(' ') : (answer as { problem: string }).problem).replace(/.*not compiled: /s, '').split(/[;\n]/)[0]!.replace(/["'`].*?["'`]|\S+\.\w{2,5}\b|\d+/g, '…').slice(0, 90)
    why.set(`${format}: ${text}`, (why.get(`${format}: ${text}`) ?? 0) + 1)
  }
  if (kind === 'compiled' && made && 'player' in made && made.player) {
    const kb = Math.round(made.player / 1024)
    players.set(kb, (players.get(kb) ?? 0) + 1)
  }
  for (const name of [format, ...(website ? ['website'] : [])]) {
    const sum = (sums[name] ??= { files: 0, ...kinds })
    sum.files++
    sum[kind]++
  }
  if (++done % 250 === 0) console.log(`${done} of ${total}`, JSON.stringify(sums))
}

async function work(n: number) {
  let child: ChildProcess | undefined
  for (let one = all.pop(); one; one = all.pop()) {
    child ??= fork(new URL('../server/builder.ts', import.meta.url), { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], env: { ...process.env, TMPDIR: temp } })
    const to = join(temp, `.${n}`), process_ = child
    mkdirSync(to, { recursive: true })
    const answer = await new Promise<Answer>((tell) => {
      const end = (it: Answer) => { clearTimeout(timer); process_.removeAllListeners(); tell(it) }
      const lost = (problem: string) => { process_.kill('SIGKILL'); child = undefined; end({ problem }) }
      const timer = setTimeout(() => lost('it takes too long'), LIMIT)
      process_.once('message', (it) => end(it as Answer)).once('exit', () => lost('the build crashed'))
      process_.send({ path: one.path, way: 'auto', bloddie: '', to } satisfies Job)
    })
    add(one, answer)
    rmSync(to, { recursive: true, force: true })
  }
  child?.removeAllListeners().kill()
}
// The large ones of the end would else be alone at the end.
all.sort((a, b) => statSync(fileOf(a.path)).size - statSync(fileOf(b.path)).size)
await Promise.all(Array.from({ length: Number(process.argv[2] ?? 12) }, (_, n) => work(n)))
rmSync(temp, { recursive: true, force: true })
writeFileSync(new URL('../../site/src/data/corpus.json', import.meta.url), JSON.stringify({ date: new Date().toISOString().slice(0, 10), ...sums, players: Object.fromEntries([...players].sort((a, b) => a[0] - b[0])) }, null, 2) + '\n')
console.log(sums)
for (const [text, n] of [...why].sort((a, b) => b[1] - a[1]).slice(0, 60)) console.log(`${n}`.padStart(5), text)
