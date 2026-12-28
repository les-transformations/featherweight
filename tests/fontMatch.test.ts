import { formatReason } from '../src/lib/i18n'
import { describe, expect, it } from 'vitest'

import { matchFont, unmatchedRefs } from '../src/lib/fontMatch'
import { StoredFont } from '../src/lib/types'

function stored(family: string, style: string, weight: number): StoredFont {
  return {
    family,
    style,
    weight,
    italic: false,
    byteLength: 600_000,
    numGlyphs: 3555,
    codePoints: 2913,
    fileName: `${family}-${style}.ttf`
  }
}

const AVAILABLE = [
  stored('Pretendard Variable', 'Regular', 400),
  stored('Pretendard Variable', 'Bold', 700)
]

describe('matchFont', () => {
  it('passes when family and style match exactly', () => {
    const result = matchFont({ family: 'Pretendard Variable', style: 'Bold' }, AVAILABLE)
    expect(result.ok).toBe(true)
  })

  it('never approximates the weight: Bold must not be drawn as SemiBold', () => {
    const result = matchFont({ family: 'Pretendard Variable', style: 'SemiBold' }, AVAILABLE)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.kind).toBe('style-missing')
      expect(formatReason(result.reason)).toContain('Regular')
    }
  })

  it('no-file when the family is missing', () => {
    const result = matchFont({ family: 'Noto Sans KR', style: 'Regular' }, AVAILABLE)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.kind).toBe('no-file')
  })

  it('fails when no fonts are stored', () => {
    expect(matchFont({ family: 'Any', style: 'Regular' }, []).ok).toBe(false)
  })
})

describe('unmatchedRefs', () => {
  it('returns only fonts without a file, without duplicates', () => {
    const missing = unmatchedRefs(
      [
        { family: 'Pretendard Variable', style: 'Regular' },
        { family: 'Pretendard Variable', style: 'SemiBold' },
        { family: 'Pretendard Variable', style: 'SemiBold' }
      ],
      AVAILABLE
    )
    expect(missing).toEqual([{ family: 'Pretendard Variable', style: 'SemiBold' }])
  })

  it('empty when all are present', () => {
    expect(unmatchedRefs([{ family: 'Pretendard Variable', style: 'Bold' }], AVAILABLE)).toEqual([])
  })
})
