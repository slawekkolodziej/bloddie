/** Has files built when somebody wants to see them, a few at a time, and keeps what came out as long as there is room. */
import { type ChildProcess, fork } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Answer, Job } from './builder.ts'
import type { Made, Way } from './files.ts'
import { fileOf, STATE } from './paths.ts'

const FOLDER = join(STATE, 'built')
const MOST_BYTES = Number(process.env.MOST_BYTES ?? 1.5 * 2 ** 30)
const BUILDERS = Number(process.env.BUILDERS ?? 4)
const MOST_MS = 90_000

interface Waiting {
  key: string
  job: Omit<Job, 'to'>
  /** How many still want it. Nobody does once they have scrolled on. */
  wanted: number
  begun: boolean
  done: Promise<Made>
  settle(answer: Made | Error): void
}

const waiting = new Map<string, Waiting>()
const idle: ChildProcess[] = []
let running = 0
let total = 0

mkdirSync(FOLDER, { recursive: true })
for (const name of readdirSync(FOLDER)) {
  if (name.startsWith('.')) rmSync(join(FOLDER, name), { recursive: true, force: true })
  else total += sizeOf(name)
}

function sizeOf(name: string): number {
  return readdirSync(join(FOLDER, name), { recursive: true, withFileTypes: true }).filter((it) => it.isFile()).reduce((sum, it) => sum + statSync(join(it.parentPath, it.name)).size, 0)
}

const keyOf = ({ path, way, bloddie }: Omit<Job, 'to'>) => {
  const { size, mtimeMs } = statSync(fileOf(path))
  return createHash('sha256').update(JSON.stringify([path, way, bloddie, size, mtimeMs])).digest('hex').slice(0, 24)
}

function kept(key: string): Made | undefined {
  try {
    const made = JSON.parse(readFileSync(join(FOLDER, key, 'made.json'), 'utf8'))
    utimesSync(join(FOLDER, key), new Date(), new Date())
    return made
  } catch {
    return
  }
}

export const builtFile = (path: string) => join(FOLDER, path)

/** `gone` is for whoever does not want it any more. */
export async function made(path: string, way: Way, bloddie: string, gone: AbortSignal): Promise<Made> {
  const job = { path, way, bloddie }
  const key = keyOf(job)
  const known = kept(key)
  if (known) return known
  let it = waiting.get(key)
  if (!it) {
    const { promise, resolve, reject } = Promise.withResolvers<Made>()
    // Nobody may be left to hear that it failed.
    promise.catch(() => {})
    it = { key, job, wanted: 0, begun: false, done: promise, settle: (answer) => (waiting.delete(key), answer instanceof Error ? reject(answer) : resolve(answer)) }
    waiting.set(key, it)
  }
  const mine = it
  mine.wanted++
  gone.addEventListener('abort', () => {
    if (!--mine.wanted && !mine.begun) mine.settle(new Error('nobody wants it any more'))
  }, { once: true })
  next()
  return mine.done
}

function next() {
  // What came last is what is on the screen.
  const it = [...waiting.values()].findLast(({ begun }) => !begun)
  if (!it || running >= BUILDERS) return
  it.begun = true
  running++
  void run(it).finally(() => {
    running--
    next()
  })
  next()
}

async function run({ key, job, settle }: Waiting) {
  const half = join(FOLDER, `.${key}`)
  mkdirSync(half, { recursive: true })
  const child = idle.pop() ?? fork(join(import.meta.dirname, 'builder.ts'), { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
  const answer = await new Promise<Answer>((resolve) => {
    const timer = setTimeout(() => resolve({ problem: `it takes more than ${MOST_MS / 1000} s to build` }), MOST_MS)
    child.once('message', (answer: Answer) => {
      clearTimeout(timer)
      resolve(answer)
      idle.push(child)
    })
    child.once('exit', () => {
      clearTimeout(timer)
      resolve({ problem: 'the build has crashed' })
    })
    child.send({ ...job, to: half } satisfies Job)
  })
  child.removeAllListeners('message').removeAllListeners('exit')
  // Those that did not answer are still busy.
  if (!idle.includes(child)) child.kill('SIGKILL')
  if ('problem' in answer) {
    rmSync(half, { recursive: true, force: true })
    return settle(new Error(answer.problem))
  }
  const { file_, ...rest } = answer.made
  const made: Made = { ...rest, url: `/built/${key}/${file_}` }
  writeFileSync(join(half, 'made.json'), JSON.stringify(made))
  rmSync(join(FOLDER, key), { recursive: true, force: true })
  renameSync(half, join(FOLDER, key))
  total += sizeOf(key)
  if (total > MOST_BYTES) sweep()
  settle(made)
}

/** Makes room for a while, by what nobody has looked at for the longest time. */
function sweep() {
  const all = readdirSync(FOLDER).filter((name) => !name.startsWith('.')).map((name) => ({ name, at: statSync(join(FOLDER, name)).mtimeMs })).sort((a, b) => a.at - b.at)
  for (const { name } of all) {
    if (total < MOST_BYTES * 0.8) return
    total -= sizeOf(name)
    rmSync(join(FOLDER, name), { recursive: true, force: true })
  }
}
