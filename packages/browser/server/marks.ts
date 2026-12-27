/** What the user has said about files, in a JSON file that people and agents can read. Hold-out files have one of their own. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { VERDICTS, type Mark, type Verdict } from './files.ts'
import { STATE } from './paths.ts'

type Marks = Record<string, Mark>

const files = { open: join(STATE, 'marks.json'), exam: join(STATE, 'marks-holdout.json') }

function load(file: string): Marks {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    // Better no server than one that writes over the only copy.
    throw new Error(`${file} cannot be read: ${(error as Error).message}`)
  }
}

mkdirSync(STATE, { recursive: true })
const marks = { open: load(files.open), exam: load(files.exam) }

export const marksOf = (exam: boolean): Marks => marks[exam ? 'exam' : 'open']

const text = (it: unknown, most: number) => (typeof it === 'string' ? it.trim().slice(0, most) || undefined : undefined)

/** Takes what a page has sent. Neither a verdict nor a note takes the mark away. */
export function setMark(path: string, exam: boolean, it: any): Mark | undefined {
  const verdict = VERDICTS.includes(it?.verdict) ? (it.verdict as Verdict) : undefined
  const note = text(it?.note, 4000)
  const which = exam ? 'exam' : 'open'
  const all = marks[which]
  if (verdict || note) all[path] = { verdict, note, player: text(it.player, 40), frame: Number.isFinite(it.frame) ? it.frame : undefined, bloddie: text(it.bloddie, 40), at: new Date().toISOString() }
  else delete all[path]
  writeFileSync(`${files[which]}.new`, JSON.stringify(all, null, 2) + '\n')
  renameSync(`${files[which]}.new`, files[which])
  return all[path]
}
