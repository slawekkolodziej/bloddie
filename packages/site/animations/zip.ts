/** An archive, with texts compressed. */
import { crc32, deflateRawSync } from 'node:zlib'

export function zip(files: Record<string, string | Buffer>) {
  const parts: Buffer[] = [], list: Buffer[] = []
  let at = 0
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content as string), small = typeof content === 'string', packed = small ? deflateRawSync(data, { level: 9 }) : data
    // Version, flags, method, time, date, checksum, sizes, length of the name and of what else there is.
    const about = Buffer.alloc(26)
    about.writeUInt16LE(20)
    about.writeUInt16LE(small ? 8 : 0, 4)
    about.writeUInt16LE(33, 8)
    about.writeUInt32LE(crc32(data), 10)
    about.writeUInt32LE(packed.length, 14)
    about.writeUInt32LE(data.length, 18)
    about.writeUInt16LE(name.length, 22)
    const where = Buffer.alloc(14)
    where.writeUInt32LE(at, 10)
    list.push(Buffer.from('PK\x01\x02\x14\0'), about, where, Buffer.from(name))
    const part = Buffer.concat([Buffer.from('PK\x03\x04'), about, Buffer.from(name), packed])
    parts.push(part)
    at += part.length
  }
  const directory = Buffer.concat(list), end = Buffer.alloc(22)
  end.write('PK\x05\x06')
  end.writeUInt16LE(list.length / 4, 8)
  end.writeUInt16LE(list.length / 4, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, directory, end])
}
