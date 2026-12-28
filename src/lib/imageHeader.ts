export type PixelSize = { width: number; height: number }

export function imageDimensions(bytes: Uint8Array): PixelSize | null {
  return png(bytes) ?? jpeg(bytes) ?? gif(bytes) ?? webp(bytes) ?? bmp(bytes)
}

function png(b: Uint8Array): PixelSize | null {
  if (b.length < 24 || b[0] !== 0x89 || !ascii(b, 1, 'PNG') || !ascii(b, 12, 'IHDR')) return null
  return valid(u32be(b, 16), u32be(b, 20))
}

const SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
])

function jpeg(b: Uint8Array): PixelSize | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null
  let pos = 2
  let orientation = 1
  let size: PixelSize | null = null
  const oriented = (): PixelSize | null =>
    size === null ? null : orientation >= 5 ? valid(size.height, size.width) : size
  while (pos + 3 < b.length) {
    if (b[pos] !== 0xff) return null
    const marker = b[pos + 1]
    if (marker === 0xff) {
      pos += 1
      continue
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2
      continue
    }
    if (marker === 0xd9 || marker === 0xda) return oriented()
    if (SOF_MARKERS.has(marker)) {
      if (pos + 8 >= b.length) return oriented()
      size ??= valid(u16be(b, pos + 7), u16be(b, pos + 5))
    }
    const length = u16be(b, pos + 2)
    if (length < 2) return oriented()
    if (marker === 0xe1 && ascii(b, pos + 4, 'Exif\0\0')) {
      orientation = exifOrientation(b, pos + 10, pos + 2 + length) ?? orientation
    }
    pos += 2 + length
  }
  return oriented()
}

function exifOrientation(b: Uint8Array, tiff: number, end: number): number | null {
  if (tiff + 8 > end) return null
  const little = ascii(b, tiff, 'II')
  if (!little && !ascii(b, tiff, 'MM')) return null
  const u16 = (at: number): number => (little ? u16le(b, at) : u16be(b, at))
  const u32 = (at: number): number => (little ? u32le(b, at) : u32be(b, at))
  if (u16(tiff + 2) !== 42) return null
  const ifd = tiff + u32(tiff + 4)
  if (ifd + 2 > end) return null
  const count = u16(ifd)
  for (let index = 0; index < count; index += 1) {
    const entry = ifd + 2 + index * 12
    if (entry + 12 > end) return null
    if (u16(entry) !== 0x0112) continue
    if (u16(entry + 2) !== 3 || u32(entry + 4) !== 1) return null
    const value = u16(entry + 8)
    return value >= 1 && value <= 8 ? value : null
  }
  return null
}

function gif(b: Uint8Array): PixelSize | null {
  if (b.length < 10 || !ascii(b, 0, 'GIF8')) return null
  return valid(u16le(b, 6), u16le(b, 8))
}

function webp(b: Uint8Array): PixelSize | null {
  if (b.length < 30 || !ascii(b, 0, 'RIFF') || !ascii(b, 8, 'WEBP')) return null
  if (ascii(b, 12, 'VP8 ')) return valid(u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff)
  if (ascii(b, 12, 'VP8L')) {
    const [b0, b1, b2, b3] = [b[21], b[22], b[23], b[24]]
    return valid(1 + (((b1 & 0x3f) << 8) | b0), 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | (b1 >> 6)))
  }
  if (ascii(b, 12, 'VP8X')) return valid(1 + u24le(b, 24), 1 + u24le(b, 27))
  return null
}

function bmp(b: Uint8Array): PixelSize | null {
  if (b.length < 26 || !ascii(b, 0, 'BM')) return null
  return valid(u32le(b, 18) | 0, Math.abs(u32le(b, 22) | 0))
}

function valid(width: number, height: number): PixelSize | null {
  return width > 0 && height > 0 ? { width, height } : null
}

function ascii(b: Uint8Array, offset: number, text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    if (b[offset + index] !== text.charCodeAt(index)) return false
  }
  return true
}

function u16be(b: Uint8Array, at: number): number {
  return (b[at] << 8) | b[at + 1]
}
function u32be(b: Uint8Array, at: number): number {
  return ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0
}
function u16le(b: Uint8Array, at: number): number {
  return b[at] | (b[at + 1] << 8)
}
function u24le(b: Uint8Array, at: number): number {
  return b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)
}
function u32le(b: Uint8Array, at: number): number {
  return (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0
}
