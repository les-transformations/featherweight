import { describe, expect, it } from 'vitest'

import {
  FontFileNames,
  looksLikeFamily,
  normalizeName,
  pickFontFile,
  rankFontFiles,
  staticFamily
} from '../src/lib/fontFolder'

const file = (
  fileName: string,
  family: string,
  subfamily: string,
  weightClass?: number,
  italic?: boolean
): FontFileNames => ({ fileName, family, subfamily, weightClass, italic })

const HEAVY = { family: 'SUIT', style: 'Heavy', weight: 900, italic: false }

describe('looksLikeFamily', () => {
  it('a file whose name contains the family is a candidate, ignoring case and separators', () => {
    expect(looksLikeFamily('SUIT-Heavy.ttf', 'SUIT')).toBe(true)
    expect(looksLikeFamily('suit_heavy.TTF', 'SUIT')).toBe(true)
    expect(looksLikeFamily('Pretendard-Bold.ttf', 'SUIT')).toBe(false)
  })

  it('drops the suffix of variable family names', () => {
    expect(staticFamily('Pretendard Variable')).toBe('Pretendard')
    expect(looksLikeFamily('Pretendard-SemiBold.ttf', 'Pretendard Variable')).toBe(true)
  })
})

describe('pickFontFile', () => {
  it('a file that matches family and style exactly', () => {
    const pick = pickFontFile(HEAVY, [
      file('SUIT-Bold.ttf', 'SUIT', 'Bold', 700, false),
      file('SUIT-Heavy.ttf', 'SUIT', 'Heavy', 900, false)
    ])
    expect(pick?.fileName).toBe('SUIT-Heavy.ttf')
  })

  it('recognises old four-style names ("SUIT Heavy" / "Regular")', () => {
    const pick = pickFontFile(HEAVY, [file('SUIT-Heavy.ttf', 'SUIT Heavy', 'Regular', 900, false)])
    expect(pick?.fileName).toBe('SUIT-Heavy.ttf')
  })

  it('accepts another style name when weight and slant match, after exact matches', () => {
    const byWeight = pickFontFile(HEAVY, [file('SUIT-Black.ttf', 'SUIT', 'Black', 900, false)])
    expect(byWeight?.fileName).toBe('SUIT-Black.ttf')

    const exactLater = pickFontFile(HEAVY, [
      file('SUIT-Black.ttf', 'SUIT', 'Black', 900, false),
      file('SUIT-Heavy.ttf', 'SUIT', 'Heavy', 900, false)
    ])
    expect(exactLater?.fileName).toBe('SUIT-Heavy.ttf')
  })

  it('never picks a different slant, even at the same weight', () => {
    const pick = pickFontFile(HEAVY, [
      file('SUIT-HeavyItalic.ttf', 'SUIT', 'Heavy Italic', 900, true)
    ])
    expect(pick).toBeUndefined()
  })

  it('matches a static file to a font named after its variable family', () => {
    const pick = pickFontFile(
      { family: 'Pretendard Variable', style: 'SemiBold', weight: 600, italic: false },
      [file('Pretendard-SemiBold.ttf', 'Pretendard', 'SemiBold', 600, false)]
    )
    expect(pick?.fileName).toBe('Pretendard-SemiBold.ttf')
  })

  it('never substitutes another family', () => {
    expect(
      pickFontFile(HEAVY, [file('Nexa-Heavy.ttf', 'Nexa', 'Heavy', 900, false)])
    ).toBeUndefined()
  })
})

describe('normalizeName: removes only the allowed spelling differences', () => {
  it('ignores only case, spaces, hyphens and underscores', () => {
    expect(normalizeName('Semi Bold')).toBe(normalizeName('SemiBold'))
    expect(normalizeName('semi-bold')).toBe(normalizeName('Semi_Bold'))
    expect(normalizeName('Nanum Gothic')).toBe(normalizeName('NanumGothic'))
  })

  it('keeps other letters, so different names do not merge', () => {
    expect(normalizeName('游ゴシック')).not.toBe(normalizeName('ヒラギノ角ゴ'))
    expect(normalizeName('游ゴシック')).not.toBe('')
    expect(normalizeName('A.B')).not.toBe(normalizeName('AB'))
    expect(normalizeName('Inter')).not.toBe(normalizeName('Inter Display'))
  })
})

describe('rankFontFiles', () => {
  const target = { family: 'Helvetica Neue', style: 'Bold', weight: 700, italic: false }

  it('exact, then old name, then weight and slant, in the given order within a tier', () => {
    const exactA = file('a.ttf', 'Helvetica Neue', 'Bold', 700)
    const legacy = file('b.ttf', 'Helvetica Neue Bold', 'Regular', 700)
    const byWeight = file('c.ttf', 'Helvetica Neue', 'Heavy', 700, false)
    const exactB = file('d.ttf', 'Helvetica Neue', 'Bold', 700)
    const other = file('e.ttf', 'Helvetica', 'Bold', 700)
    expect(
      rankFontFiles(target, [byWeight, legacy, exactA, other, exactB]).map((f) => f.fileName)
    ).toEqual(['a.ttf', 'd.ttf', 'b.ttf', 'c.ttf'])
  })

  it('empty when nothing matches', () => {
    expect(rankFontFiles(target, [file('e.ttf', 'Helvetica', 'Bold', 700)])).toEqual([])
  })
})
