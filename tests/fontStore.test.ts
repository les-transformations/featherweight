import { describe, expect, it } from 'vitest'

import {
  findStored,
  fitsWithin,
  fontStorageKey,
  formatBytes,
  legacyFontStorageKey,
  remainingBytes,
  removeFont,
  upsertFont,
  usedBytes
} from '../src/lib/fontStore'
import { CLIENT_STORAGE_LIMIT, StoredFont } from '../src/lib/types'

function stored(family: string, style: string, weight: number, byteLength: number): StoredFont {
  return {
    family,
    style,
    weight,
    italic: false,
    byteLength,
    numGlyphs: 3555,
    codePoints: 2913,
    fileName: `${family}-${style}.ttf`
  }
}

const MB = 1024 * 1024

describe('fontStorageKey', () => {
  it('encodes family and style as they are', () => {
    expect(fontStorageKey({ family: 'Pretendard Variable', style: 'SemiBold' })).toBe(
      'sheaf.font.Pretendard%20Variable|SemiBold'
    )
  })

  it('separates names that collided under the old key', () => {
    expect(fontStorageKey({ family: 'Nanum Gothic', style: 'Bold' })).not.toBe(
      fontStorageKey({ family: 'NanumGothic', style: 'Bold' })
    )
    expect(fontStorageKey({ family: '游ゴシック', style: 'Regular' })).not.toBe(
      fontStorageKey({ family: 'ヒラギノ角ゴ', style: 'Regular' })
    )
    expect(legacyFontStorageKey({ family: '游ゴシック', style: 'Regular' })).toBe(
      legacyFontStorageKey({ family: 'ヒラギノ角ゴ', style: 'Regular' })
    )
  })

  it('the old key keeps the 2.4 format, for reading earlier saves', () => {
    expect(legacyFontStorageKey({ family: 'Pretendard Variable', style: 'SemiBold' })).toBe(
      'sheaf.font.PretendardVariable.SemiBold'
    )
  })

  it('separators and dots inside names do not mix keys', () => {
    expect(fontStorageKey({ family: 'A|B', style: 'C' })).not.toBe(
      fontStorageKey({ family: 'A', style: 'B|C' })
    )
    expect(fontStorageKey({ family: 'A.B', style: 'C' })).not.toBe(
      fontStorageKey({ family: 'A', style: 'B.C' })
    )
  })

  it('different family or style, different key', () => {
    const a = fontStorageKey({ family: 'Pretendard Variable', style: 'Bold' })
    const b = fontStorageKey({ family: 'Pretendard', style: 'Variable Bold' })
    expect(a).not.toBe(b)
  })
})

describe('upsertFont', () => {
  it('overwrites the same family and style', () => {
    const before = [stored('Pretendard Variable', 'Bold', 700, 100)]
    const after = upsertFont(before, stored('Pretendard Variable', 'Bold', 700, 200))
    expect(after).toHaveLength(1)
    expect(after[0].byteLength).toBe(200)
  })

  it('adds a different style and sorts by weight', () => {
    const after = upsertFont(
      [stored('Pretendard Variable', 'Bold', 700, 1)],
      stored('Pretendard Variable', 'Regular', 400, 1)
    )
    expect(after.map((f) => f.weight)).toEqual([400, 700])
  })
})

describe('removeFont / findStored', () => {
  it('a deleted font is not found', () => {
    const before = [stored('Pretendard Variable', 'Bold', 700, 1)]
    const ref = { family: 'Pretendard Variable', style: 'Bold' }
    expect(findStored(before, ref)).toBeDefined()
    expect(findStored(removeFont(before, ref), ref)).toBeUndefined()
  })
})

describe('usedBytes / remainingBytes', () => {
  it('adds up the bytes', () => {
    const fonts = [stored('P', 'Regular', 400, 600_000), stored('P', 'Bold', 700, 610_000)]
    expect(usedBytes(fonts)).toBe(1_210_000)
    expect(remainingBytes(fonts)).toBe(CLIENT_STORAGE_LIMIT - 1_210_000)
  })

  it('remaining space never goes negative', () => {
    expect(remainingBytes([stored('P', 'Regular', 400, 6 * MB)])).toBe(0)
  })
})

describe('fitsWithin', () => {
  it('fits within 5MB: four subset fonts (610KB each)', () => {
    const fonts = [
      stored('P', 'Regular', 400, 606_536),
      stored('P', 'SemiBold', 600, 607_400),
      stored('P', 'Bold', 700, 610_020)
    ]
    expect(fitsWithin(fonts, { family: 'P', style: 'ExtraBold' }, 618_740)).toBe(true)
  })

  it('four full originals (3.1MB each) do not fit', () => {
    const fonts = [stored('P', 'Regular', 400, 3_122_100)]
    expect(fitsWithin(fonts, { family: 'P', style: 'Bold' }, 3_147_588)).toBe(false)
  })

  it('overwriting a slot subtracts its old bytes first', () => {
    const fonts = [stored('P', 'Regular', 400, 4 * MB)]
    expect(fitsWithin(fonts, { family: 'P', style: 'Regular' }, 4 * MB)).toBe(true)
    expect(fitsWithin(fonts, { family: 'P', style: 'Bold' }, 4 * MB)).toBe(false)
  })
})

describe('formatBytes', () => {
  it('reads units correctly', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(606_536)).toBe('592 KB')
    expect(formatBytes(2_442_696)).toBe('2.3 MB')
    expect(formatBytes(CLIENT_STORAGE_LIMIT)).toBe('5.0 MB')
  })
})
