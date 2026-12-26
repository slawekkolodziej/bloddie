/** Offers in the terminal to save the letters of system fonts in the animations that show them. */
import { execFileSync } from 'node:child_process'
import { accessSync, chmodSync, constants, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import type { Lettered, Terms } from './letters.ts'

/** Seconds that a question waits for. */
const PATIENCE = 30

export interface Terminal {
  input: NodeJS.ReadStream
  output: { isTTY?: boolean; write(text: string): unknown }
}
const own = (): Terminal => ({ input: process.stdin, output: process.stdout })
export const canAsk = ({ input, output } = own()) => !!input.isTTY && !!output.isTTY && !process.env.CI

/** An animation, how it is called in messages, and the fonts it takes from the system. */
export interface Offer { path: string; name: string; fonts: string[] }

/** Whether a file is one that somebody writes by hand: in the project, and part of it. */
export function isEditable(path: string, root: string) {
  const inside = relative(root, path)
  if (/^\.\.|^\/|^\w:/.test(inside) || inside.split(sep).some((part) => part === 'node_modules' || part[0] === '.')) return false
  try {
    accessSync(path, constants.W_OK)
  } catch {
    return false
  }
  try {
    // What Git ignores was made by something else, and gets lost.
    execFileSync('git', ['check-ignore', '-q', '--', path], { cwd: root, stdio: 'ignore', timeout: 2000 })
    return false
  } catch {
    return true
  }
}

/** Names and licenses are what strangers write: no control characters, nothing that turns text around, and not too much. */
export function clean(text: string, most = 200) {
  const all = [...text.replace(/[\p{C}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()]
  return all.length > most ? `${all.slice(0, most - 1).join('').trimEnd()}…` : all.join('')
}

/** `fsType` in words. Without any of the first bits a font can be installed, and of several the friendliest counts. */
export function embedding(bits: number | undefined) {
  if (bits === undefined) return 'the font doesn\'t say'
  const how = bits & 8 ? 'editable' : bits & 4 ? 'preview and print' : bits & 2 ? 'restricted, you need the permission of the owner' : 'installable'
  return [how, ...(bits & 0x100 ? ['no subsetting'] : []), ...(bits & 0x200 ? ['bitmaps only'] : [])].join(', ')
}

/** What a font says about itself, without a word on what that allows. */
export function facts({ name, copyright, license, url, embedding: bits }: Terms) {
  const [text, at] = [clean(license), clean(url)]
  return [
    `  "${clean(name, 80)}"${copyright && `: ${clean(copyright)}`}`,
    `  License: ${text ? `${text}${at && !text.includes(at) ? ` (${at})` : ''}` : at || 'the font doesn\'t name one'}`,
    `  Embedding in documents: ${embedding(bits)}`,
  ].join('\n')
}

const list = (all: string[]) => (all.length < 2 ? all.join() : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`)

/** One line of what somebody types, or nothing after a while. Whoever else listens goes on doing so. */
function line({ input }: Terminal, seconds: number) {
  const flowing = input.readableFlowing === true
  return new Promise<string | undefined>((resolve) => {
    let text = ''
    const done = (line?: string) => {
      clearTimeout(timer)
      input.off('data', hear).off('end', end)
      if (!flowing) input.pause()
      resolve(line)
    }
    const end = () => done()
    const hear = (data: Buffer | string) => {
      text += data
      if (/[\r\n]/.test(text)) done(text.trim())
    }
    const timer = setTimeout(end, seconds * 1000)
    // Once paused, a listener alone does not wake it.
    input.on('data', hear).on('end', end).resume()
  })
}

/** Puts `data` in place of `source`, as a whole or not at all. False if the file is not `source` any more. */
export function replace(path: string, source: Buffer, data: Uint8Array) {
  const file = realpathSync(path)
  const next = join(dirname(file), `.${basename(file)}.${process.pid}`)
  try {
    writeFileSync(next, data, { flag: 'wx' })
    chmodSync(next, statSync(file).mode)
    if (!readFileSync(file).equals(source)) return false
    renameSync(next, file)
    return true
  } finally {
    rmSync(next, { force: true })
  }
}

/** What is there once in a process: a development server that starts again reads the plugin again, too. */
export function session<T>(name: string, make: () => T): T {
  const all = ((globalThis as Record<symbol, Record<string, unknown>>)[Symbol.for('bloddie.session')] ??= {})
  return (all[name] ??= make()) as T
}

/** One after the other, whoever asks. */
const queue = session('queue', () => ({ last: Promise.resolve() }))

/** Asks for each file. No answer is a no to all of them. */
export function ask(offers: Offer[], letters: (path: string, source: Buffer) => Promise<Lettered>, terminal = own(), seconds = PATIENCE) {
  const run = async () => {
    const say = (text: string) => terminal.output.write(text)
    for (const { path, name, fonts } of offers) {
      try {
        const source = readFileSync(path)
        const { data, problem, terms } = await letters(path, source)
        if (!data) {
          say(`\nThe letters of ${list(fonts.map((font) => `"${font}"`))} can't be saved in ${name}: ${problem}.\n`)
          continue
        }
        say(`\n${terms.map(facts).join('\n')}\nSave the letters of ${list(fonts.map((font) => `"${font}"`))} in ${name}? The build won't need the font${fonts.length < 2 ? '' : 's'} any more. [y/N] `)
        const answer = await line(terminal, seconds)
        if (answer === undefined) return void say('\n')
        if (!/^y(es)?$/i.test(answer)) continue
        say(replace(path, source, data) ? `The letters are in ${name} now.\n` : `The letters were not saved, because ${name} has changed in the meantime.\n`)
      } catch (error) {
        say(`\nThe letters were not saved in ${name}: ${clean((error as Error).message)}\n`)
      }
    }
  }
  return (queue.last = queue.last.then(run))
}

/** Runs it when a process has nothing else to do, unless something went wrong. Watching never ends, so it never runs there. */
export function atEnd(run: () => Promise<unknown>) {
  process.once('beforeExit', (code) => void (code || process.exitCode || run()))
}
