/** What the page needs of `.lottie` archives: to read the small files in them, and to put another in place of one. They are downloads from strangers. */

const MOST_FILES = 4096

interface Entry {
  path: string
  /** Where its record in the directory starts and ends. */
  from: number
  to: number
  method: number
  packed: number
  header: number
}

export class Zip {
  #bytes: Uint8Array<ArrayBuffer>
  #view: DataView
  #start: number
  #end: number
  #files = new Map<string, Entry>()

  constructor(buffer: ArrayBuffer) {
    const view = (this.#view = new DataView(buffer))
    const bytes = (this.#bytes = new Uint8Array(buffer))
    let end = bytes.length - 22
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
    if (end < 0) throw new Error('This is no archive')
    // The directory is right before the end record, whose word for its place can be wrong.
    let at = end - view.getUint32(end + 12, true)
    if (at < 0 || view.getUint32(at, true) !== 0x02014b50) at = view.getUint32(end + 16, true)
    this.#start = at
    while (at + 46 <= end && view.getUint32(at, true) === 0x02014b50 && this.#files.size < MOST_FILES) {
      const name = at + 46
      const length = view.getUint16(at + 28, true)
      const to = name + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
      const path = new TextDecoder().decode(bytes.subarray(name, name + length))
      this.#files.set(path, { path, from: at, to, method: view.getUint16(at + 10, true), packed: view.getUint32(at + 20, true), header: view.getUint32(at + 42, true) })
      at = to
    }
    this.#end = at
  }

  get paths() {
    return [...this.#files.keys()]
  }

  /** The text of a file, or `undefined` if there is none. */
  async text(path: string, most: number): Promise<string | undefined> {
    const data = await this.data(path, most)
    return data && new TextDecoder().decode(data)
  }

  async data(path: string, most: number): Promise<Uint8Array<ArrayBuffer> | undefined> {
    const it = this.#files.get(path)
    if (!it) return
    const start = it.header + 30 + this.#view.getUint16(it.header + 26, true) + this.#view.getUint16(it.header + 28, true)
    const data = this.#bytes.subarray(start, start + it.packed)
    if (it.method === 0) return data
    if (it.method !== 8) throw new Error(`${path} is packed with method ${it.method}`)
    let size = 0
    const all = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(part, to) {
        if ((size += part.length) > most) throw new Error(`${path} is too large`)
        to.enqueue(part)
      },
    }))
    return new Uint8Array(await new Response(all).arrayBuffer())
  }

  /** The same archive with other text in one of its files. That goes to the end, and all else stays where it is. */
  with(path: string, text: string): ArrayBuffer {
    const it = this.#files.get(path)
    if (!it) throw new Error(`There is no ${path} in the archive`)
    const data = new TextEncoder().encode(text)
    const name = new TextEncoder().encode(path)
    const sum = crc(data)
    const local = new Uint8Array(30 + name.length)
    const head = new DataView(local.buffer)
    head.setUint32(0, 0x04034b50, true)
    head.setUint16(4, 20, true)
    head.setUint16(6, 0x800, true)
    head.setUint32(14, sum, true)
    head.setUint32(18, data.length, true)
    head.setUint32(22, data.length, true)
    head.setUint16(26, name.length, true)
    local.set(name, 30)
    const record = new Uint8Array(46 + name.length)
    const own = new DataView(record.buffer)
    own.setUint32(0, 0x02014b50, true)
    own.setUint16(4, 20, true)
    own.setUint16(6, 20, true)
    own.setUint16(8, 0x800, true)
    own.setUint32(16, sum, true)
    own.setUint32(20, data.length, true)
    own.setUint32(24, data.length, true)
    own.setUint16(28, name.length, true)
    own.setUint32(42, this.#start, true)
    record.set(name, 46)
    const before = this.#bytes.subarray(this.#start, it.from)
    const after = this.#bytes.subarray(it.to, this.#end)
    const end = new Uint8Array(22)
    const last = new DataView(end.buffer)
    last.setUint32(0, 0x06054b50, true)
    last.setUint16(8, this.#files.size, true)
    last.setUint16(10, this.#files.size, true)
    last.setUint32(12, before.length + record.length + after.length, true)
    last.setUint32(16, this.#start + local.length + data.length, true)
    const parts = [this.#bytes.subarray(0, this.#start), local, data, before, record, after, end]
    const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0))
    let at = 0
    for (const part of parts) {
      all.set(part, at)
      at += part.length
    }
    return all.buffer
  }
}

function crc(data: Uint8Array): number {
  let sum = -1
  for (const byte of data) {
    sum ^= byte
    for (let i = 0; i < 8; i++) sum = (sum >>> 1) ^ (sum & 1 && 0xedb88320)
  }
  return ~sum >>> 0
}
