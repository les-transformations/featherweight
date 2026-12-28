import { describe, expect, it } from 'vitest'

import { imageDimensions } from '../src/lib/imageHeader'

function bytes(...parts: Array<number[] | string>): Uint8Array {
  const out: number[] = []
  for (const part of parts) {
    if (typeof part === 'string') for (const ch of part) out.push(ch.charCodeAt(0))
    else out.push(...part)
  }
  return Uint8Array.from(out)
}
const be16 = (n: number): number[] => [(n >> 8) & 0xff, n & 0xff]
const be32 = (n: number): number[] => [
  (n >>> 24) & 0xff,
  (n >> 16) & 0xff,
  (n >> 8) & 0xff,
  n & 0xff
]
const le16 = (n: number): number[] => [n & 0xff, (n >> 8) & 0xff]
const le24 = (n: number): number[] => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff]
const le32 = (n: number): number[] => [...le24(n), (n >>> 24) & 0xff]

describe('imageDimensions', () => {
  it('PNG: width and height from IHDR', () => {
    const png = bytes(
      [0x89],
      'PNG',
      [0x0d, 0x0a, 0x1a, 0x0a],
      be32(13),
      'IHDR',
      be32(4032),
      be32(3024),
      [8, 6, 0, 0, 0]
    )
    expect(imageDimensions(png)).toEqual({ width: 4032, height: 3024 })
  })

  it('JPEG: skips APP and DQT and reads SOF0', () => {
    const app0 = [
      0xff,
      0xe0,
      ...be16(16),
      ...'JFIF'.split('').map((c) => c.charCodeAt(0)),
      0,
      1,
      1,
      0,
      0,
      1,
      0,
      1,
      0,
      0
    ]
    const dqt = [0xff, 0xdb, ...be16(4), 0, 0]
    const sof0 = [
      0xff,
      0xc0,
      ...be16(17),
      8,
      ...be16(1080),
      ...be16(1920),
      3,
      1,
      0x22,
      0,
      2,
      0x11,
      1,
      3,
      0x11,
      1
    ]
    const jpg = bytes([0xff, 0xd8], app0, dqt, sof0, [0xff, 0xda])
    expect(imageDimensions(jpg)).toEqual({ width: 1920, height: 1080 })
  })

  it('JPEG: reads progressive (SOF2) and fill bytes', () => {
    const sof2 = [0xff, 0xff, 0xff, 0xc2, ...be16(11), 8, ...be16(600), ...be16(800), 1, 1, 0x11, 0]
    expect(imageDimensions(bytes([0xff, 0xd8], sof2))).toEqual({ width: 800, height: 600 })
  })

  it('JPEG: unknown when the scan starts without an SOF', () => {
    expect(imageDimensions(bytes([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBeNull()
  })

  it('GIF', () => {
    expect(imageDimensions(bytes('GIF89a', le16(320), le16(240), [0, 0, 0]))).toEqual({
      width: 320,
      height: 240
    })
  })

  it('WebP: VP8 (lossy)', () => {
    const vp8 = bytes(
      'RIFF',
      le32(100),
      'WEBP',
      'VP8 ',
      le32(90),
      [0, 0, 0, 0x9d, 0x01, 0x2a],
      le16(1280),
      le16(720)
    )
    expect(imageDimensions(vp8)).toEqual({ width: 1280, height: 720 })
  })

  it('WebP: VP8L (lossless) stores two 14-bit values minus 1', () => {
    const w = 1024 - 1
    const h = 768 - 1
    const packed = [
      w & 0xff,
      ((w >> 8) & 0x3f) | ((h & 0x03) << 6),
      (h >> 2) & 0xff,
      (h >> 10) & 0x0f
    ]
    const vp8l = bytes('RIFF', le32(100), 'WEBP', 'VP8L', le32(90), [0x2f], packed, [0, 0, 0, 0, 0])
    expect(imageDimensions(vp8l)).toEqual({ width: 1024, height: 768 })
  })

  it('WebP: VP8X (extended) stores canvas size minus 1 in 24 bits', () => {
    const vp8x = bytes(
      'RIFF',
      le32(100),
      'WEBP',
      'VP8X',
      le32(10),
      [0, 0, 0, 0],
      le24(2559),
      le24(1439),
      [0, 0, 0, 0]
    )
    expect(imageDimensions(vp8x)).toEqual({ width: 2560, height: 1440 })
  })

  it('BMP: absolute value for a negative height', () => {
    const bmp = bytes(
      'BM',
      le32(0),
      le32(0),
      le32(54),
      le32(40),
      le32(64),
      le32(-48 >>> 0),
      [0, 0, 0, 0]
    )
    expect(imageDimensions(bmp)).toEqual({ width: 64, height: 48 })
  })

  it('null for unknown formats and empty bytes', () => {
    expect(imageDimensions(new Uint8Array(0))).toBeNull()
    expect(imageDimensions(bytes('hello world, not an image at all'))).toBeNull()
    expect(
      imageDimensions(
        bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a], be32(13), 'IHDR', be32(0), be32(10))
      )
    ).toBeNull()
  })
})

describe('JPEG EXIF orientation: a photo turned by its tag reports the visible size', () => {
  const sof0 = [
    0xff,
    0xc0,
    ...be16(17),
    8,
    ...be16(3024),
    ...be16(4032),
    3,
    1,
    0x22,
    0,
    2,
    0x11,
    1,
    3,
    0x11,
    1
  ]
  function app1(orientation: number, little = false): number[] {
    const u16 = little ? le16 : be16
    const u32 = little ? le32 : be32
    const tiff = [
      ...(little ? 'II' : 'MM').split('').map((c) => c.charCodeAt(0)),
      ...u16(42),
      ...u32(8),
      ...u16(1),
      ...u16(0x0112),
      ...u16(3),
      ...u32(1),
      ...u16(orientation),
      0,
      0,
      ...u32(0)
    ]
    return [
      0xff,
      0xe1,
      ...be16(2 + 6 + tiff.length),
      ...'Exif\0\0'.split('').map((c) => c.charCodeAt(0)),
      ...tiff
    ]
  }

  it('orientations 6 and 8 swap width and height, in both byte orders', () => {
    expect(imageDimensions(bytes([0xff, 0xd8], app1(6), sof0))).toEqual({
      width: 3024,
      height: 4032
    })
    expect(imageDimensions(bytes([0xff, 0xd8], app1(8, true), sof0))).toEqual({
      width: 3024,
      height: 4032
    })
    for (const orientation of [5, 7]) {
      expect(imageDimensions(bytes([0xff, 0xd8], app1(orientation), sof0))).toEqual({
        width: 3024,
        height: 4032
      })
    }
  })

  it('orientations 1 and 3 keep them, and a missing or broken tag gives the raw size', () => {
    expect(imageDimensions(bytes([0xff, 0xd8], app1(1), sof0))).toEqual({
      width: 4032,
      height: 3024
    })
    expect(imageDimensions(bytes([0xff, 0xd8], app1(3), sof0))).toEqual({
      width: 4032,
      height: 3024
    })
    expect(imageDimensions(bytes([0xff, 0xd8], sof0))).toEqual({ width: 4032, height: 3024 })
    const xmp = [0xff, 0xe1, ...be16(2 + 5), ...'http:'.split('').map((c) => c.charCodeAt(0))]
    expect(imageDimensions(bytes([0xff, 0xd8], xmp, sof0))).toEqual({ width: 4032, height: 3024 })
    const broken = [
      0xff,
      0xe1,
      ...be16(2 + 6 + 4),
      ...'Exif\0\0MM\0\x2a'.split('').map((c) => c.charCodeAt(0))
    ]
    expect(imageDimensions(bytes([0xff, 0xd8], broken, sof0))).toEqual({
      width: 4032,
      height: 3024
    })
  })
})

describe('JPEG EXIF position: read even after SOF', () => {
  const sof0 = [
    0xff,
    0xc0,
    ...be16(17),
    8,
    ...be16(120),
    ...be16(80),
    3,
    1,
    0x22,
    0,
    2,
    0x11,
    1,
    3,
    0x11,
    1
  ]
  const sos = [0xff, 0xda, ...be16(2), 0x12, 0x34]
  const str = (text: string): number[] => text.split('').map((c) => c.charCodeAt(0))
  function app1(orientation: number, type = 3, count = 1): number[] {
    const tiff = [
      ...str('MM'),
      ...be16(42),
      ...be32(8),
      ...be16(1),
      ...be16(0x0112),
      ...be16(type),
      ...be32(count),
      ...be16(orientation),
      0,
      0,
      ...be32(0)
    ]
    return [0xff, 0xe1, ...be16(2 + 6 + tiff.length), ...str('Exif\0\0'), ...tiff]
  }

  it('the same size with APP1 before or after SOF: raw 80×120 at orientation 6 shows as 120×80', () => {
    expect(imageDimensions(bytes([0xff, 0xd8], app1(6), sof0, sos))).toEqual({
      width: 120,
      height: 80
    })
    expect(imageDimensions(bytes([0xff, 0xd8], sof0, app1(6), sos))).toEqual({
      width: 120,
      height: 80
    })
    expect(imageDimensions(bytes([0xff, 0xd8], sof0, sos, app1(6)))).toEqual({
      width: 80,
      height: 120
    })
  })

  it('does not trust an orientation tag that is not a single SHORT', () => {
    expect(imageDimensions(bytes([0xff, 0xd8], app1(6, 4, 1), sof0, sos))).toEqual({
      width: 80,
      height: 120
    })
    expect(imageDimensions(bytes([0xff, 0xd8], app1(6, 3, 2), sof0, sos))).toEqual({
      width: 80,
      height: 120
    })
  })
})
