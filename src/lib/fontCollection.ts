const TTCF = 0x74746366 // 'ttcf'
const CHECKSUM_MAGIC = 0xb1b0afba
const MAX_FACES = 256
const MAX_TABLES = 512

function readU16(bytes: Uint8Array, at: number): number {
  return (bytes[at] << 8) | bytes[at + 1]
}

function readU32(bytes: Uint8Array, at: number): number {
  return ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0
}

function writeU16(bytes: Uint8Array, at: number, value: number): void {
  bytes[at] = (value >>> 8) & 0xff
  bytes[at + 1] = value & 0xff
}

function writeU32(bytes: Uint8Array, at: number, value: number): void {
  bytes[at] = (value >>> 24) & 0xff
  bytes[at + 1] = (value >>> 16) & 0xff
  bytes[at + 2] = (value >>> 8) & 0xff
  bytes[at + 3] = value & 0xff
}

function pad4(length: number): number {
  return (length + 3) & ~3
}

function checksum(bytes: Uint8Array): number {
  let sum = 0
  for (let at = 0; at + 4 <= bytes.length; at += 4) sum = (sum + readU32(bytes, at)) >>> 0
  return sum
}

function reject(message: string): never {
  throw new RangeError(`font collection: ${message}`)
}

export function isFontCollection(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && readU32(bytes, 0) === TTCF
}

export function collectionFaceCount(bytes: Uint8Array): number {
  if (!isFontCollection(bytes)) return 0
  const count = readU32(bytes, 8)
  if (count === 0 || count > MAX_FACES) return 0
  if (12 + count * 4 > bytes.length) return 0
  return count
}

type TableEntry = { tag: Uint8Array; checksum: number; offset: number; length: number }

export function extractFace(bytes: Uint8Array, index: number): Uint8Array {
  const count = collectionFaceCount(bytes)
  if (count === 0) reject('not a collection or the header is truncated')
  if (!Number.isInteger(index) || index < 0 || index >= count)
    reject(`no face ${index} (${count} faces)`)

  const base = readU32(bytes, 12 + index * 4)
  if (base + 12 > bytes.length) reject('face header lies outside the file')
  const sfntVersion = readU32(bytes, base)
  const numTables = readU16(bytes, base + 4)
  if (numTables === 0 || numTables > MAX_TABLES) reject(`face has ${numTables} tables`)
  const directoryStart = base + 12
  if (directoryStart + numTables * 16 > bytes.length)
    reject('table directory lies outside the file')

  const entries: TableEntry[] = []
  let size = 12 + numTables * 16
  for (let i = 0; i < numTables; i += 1) {
    const at = directoryStart + i * 16
    const entry: TableEntry = {
      tag: bytes.subarray(at, at + 4),
      checksum: readU32(bytes, at + 4),
      offset: readU32(bytes, at + 8),
      length: readU32(bytes, at + 12)
    }
    if (entry.offset + entry.length > bytes.length) {
      reject(`table ${tagOf(entry.tag)} lies outside the file`)
    }
    for (const byte of entry.tag) if (byte < 0x20 || byte > 0x7e) reject('table tag is not ASCII')
    entries.push(entry)
    size += pad4(entry.length)
  }
  if (size > bytes.length + 12 + numTables * 20) reject('tables add up to more than the file')

  const out = new Uint8Array(size)
  const entrySelector = Math.floor(Math.log2(numTables))
  const searchRange = 2 ** entrySelector * 16
  writeU32(out, 0, sfntVersion)
  writeU16(out, 4, numTables)
  writeU16(out, 6, searchRange)
  writeU16(out, 8, entrySelector)
  writeU16(out, 10, numTables * 16 - searchRange)

  let cursor = 12 + numTables * 16
  let headAt = -1
  entries.forEach((entry, i) => {
    const dir = 12 + i * 16
    out.set(entry.tag, dir)
    writeU32(out, dir + 4, entry.checksum)
    writeU32(out, dir + 8, cursor)
    writeU32(out, dir + 12, entry.length)
    out.set(bytes.subarray(entry.offset, entry.offset + entry.length), cursor)
    if (tagOf(entry.tag) === 'head' && entry.length >= 12) headAt = cursor
    cursor += pad4(entry.length)
  })

  if (headAt >= 0) {
    writeU32(out, headAt + 8, 0)
    writeU32(out, headAt + 8, (CHECKSUM_MAGIC - checksum(out)) >>> 0)
  }
  return out
}

function tagOf(tag: Uint8Array): string {
  return String.fromCharCode(tag[0], tag[1], tag[2], tag[3])
}

export function fileChecksum(bytes: Uint8Array): number {
  if (bytes.length % 4 === 0) return checksum(bytes)
  const padded = new Uint8Array(pad4(bytes.length))
  padded.set(bytes)
  return checksum(padded)
}
