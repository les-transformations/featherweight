import { describe, expect, it } from 'vitest'

import {
  weightName,
  aggregateFontUsage,
  fontsJsonDraft,
  guessWeight,
  isItalic,
  suggestFileName,
  summarizeMissing
} from '../src/lib/fontInventory'
import { RawFontSegment } from '../src/lib/types'

function seg(family: string, style: string, nodeId: string, charCount: number): RawFontSegment {
  return { family, style, nodeId, charCount }
}

describe('guessWeight', () => {
  it('turns common style names into weights', () => {
    expect(guessWeight('Regular')).toBe(400)
    expect(guessWeight('Bold')).toBe(700)
    expect(guessWeight('SemiBold')).toBe(600)
    expect(guessWeight('Medium')).toBe(500)
    expect(guessWeight('Light')).toBe(300)
    expect(guessWeight('Black')).toBe(900)
  })

  it('ignores spacing, hyphens and case', () => {
    expect(guessWeight('Extra Bold')).toBe(800)
    expect(guessWeight('extra-light')).toBe(200)
    expect(guessWeight('DemiBold Italic')).toBe(600)
  })

  it('does not read semibold as bold', () => {
    expect(guessWeight('SemiBold')).not.toBe(700)
    expect(guessWeight('ExtraBold')).toBe(800)
  })

  it('uses a numeric style as it is', () => {
    expect(guessWeight('700')).toBe(700)
    expect(guessWeight('300 Italic')).toBe(300)
  })

  it('400 for an unknown style', () => {
    expect(guessWeight('Condensed')).toBe(400)
  })
})

describe('isItalic', () => {
  it('recognises italic and oblique', () => {
    expect(isItalic('Bold Italic')).toBe(true)
    expect(isItalic('Oblique')).toBe(true)
    expect(isItalic('Bold')).toBe(false)
  })
})

describe('aggregateFontUsage', () => {
  it('merges the same family and style, counting each node once', () => {
    const out = aggregateFontUsage([
      seg('Pretendard', 'Bold', 'n1', 10),
      seg('Pretendard', 'Bold', 'n1', 5),
      seg('Pretendard', 'Bold', 'n2', 3)
    ])
    expect(out).toHaveLength(1)
    expect(out[0].nodeCount).toBe(2)
    expect(out[0].charCount).toBe(18)
  })

  it('a different style is a separate row', () => {
    const out = aggregateFontUsage([
      seg('Pretendard', 'Bold', 'n1', 1),
      seg('Pretendard', 'Regular', 'n2', 1)
    ])
    expect(out).toHaveLength(2)
  })

  it('most used fonts first', () => {
    const out = aggregateFontUsage([
      seg('Pretendard', 'Bold', 'n1', 10),
      seg('Pretendard', 'Regular', 'n2', 100)
    ])
    expect(out.map((f) => f.style)).toEqual(['Regular', 'Bold'])
  })

  it('spaces in the family do not merge different fonts', () => {
    const out = aggregateFontUsage([
      seg('Pretendard Variable', 'Bold', 'n1', 1),
      seg('Pretendard', 'Variable Bold', 'n2', 1)
    ])
    expect(out).toHaveLength(2)
  })

  it('empty for empty input', () => {
    expect(aggregateFontUsage([])).toEqual([])
  })

  it('carries node ids without duplicates', () => {
    const out = aggregateFontUsage([
      seg('Pretendard', 'Bold', 'n1', 1),
      seg('Pretendard', 'Bold', 'n1', 1),
      seg('Pretendard', 'Bold', 'n2', 1)
    ])
    expect(out[0].nodeIds).toEqual(['n1', 'n2'])
  })
})

describe('suggestFileName', () => {
  it('removes spaces and adds the extension', () => {
    expect(suggestFileName({ family: 'Pretendard', style: 'SemiBold' })).toBe(
      'Pretendard-SemiBold.ttf'
    )
    expect(suggestFileName({ family: 'Noto Sans KR', style: 'Bold Italic' })).toBe(
      'NotoSansKR-BoldItalic.ttf'
    )
  })

  it('drops Variable / VF from the family and suggests a static file name (PRD FR-7)', () => {
    expect(suggestFileName({ family: 'Pretendard Variable', style: 'SemiBold' })).toBe(
      'Pretendard-SemiBold.ttf'
    )
    expect(suggestFileName({ family: 'Noto Sans KR VF', style: 'Bold' })).toBe(
      'NotoSansKR-Bold.ttf'
    )
  })

  it('leaves Variable in the middle of a name alone', () => {
    expect(suggestFileName({ family: 'Variable Sans', style: 'Bold' })).toBe(
      'VariableSans-Bold.ttf'
    )
  })
})

describe('fontsJsonDraft', () => {
  it('matches the fonts.json schema of FR-7', () => {
    const draft = fontsJsonDraft(
      aggregateFontUsage([
        seg('Pretendard', 'Bold', 'n1', 3),
        seg('Pretendard', 'Regular', 'n2', 9)
      ])
    )
    expect(JSON.parse(draft)).toEqual([
      {
        family: 'Pretendard',
        style: 'Regular',
        weight: 400,
        italic: false,
        file: 'Pretendard-Regular.ttf'
      },
      {
        family: 'Pretendard',
        style: 'Bold',
        weight: 700,
        italic: false,
        file: 'Pretendard-Bold.ttf'
      }
    ])
  })
})

describe('summarizeMissing', () => {
  it('just the name for one', () => {
    expect(summarizeMissing(['Nexa Heavy'])).toEqual({ first: 'Nexa Heavy', rest: 0 })
  })

  it('the first name and the count of the rest for several', () => {
    expect(summarizeMissing(['Nexa Heavy', 'Suit Thin', 'Gilroy Bold'])).toEqual({
      first: 'Nexa Heavy',
      rest: 2
    })
  })

  it('cuts one very long name so the hint after it survives', () => {
    const long = 'Helvetica Neue Condensed Black Oblique'
    const result = summarizeMissing([long, 'B'])
    expect(result.first.length).toBeLessThanOrEqual(22)
    expect(result.first.endsWith('…')).toBe(true)
    expect(result.rest).toBe(1)
  })

  it('survives an empty list', () => {
    expect(summarizeMissing([])).toEqual({ first: '', rest: 0 })
  })

  it('leaves no space where it cut', () => {
    expect(summarizeMissing(['Some Very Long Name Here'], 11).first).toBe('Some Very…')
  })
})

describe('weightName', () => {
  it('weight number to name: old GDI 250/275 become Thin/ExtraLight', () => {
    expect(weightName(600)).toBe('SemiBold')
    expect(weightName(100)).toBe('Thin')
    expect(weightName(250)).toBe('Thin')
    expect(weightName(275)).toBe('ExtraLight')
    expect(weightName(350)).toBe('Regular')
    expect(weightName(700, true)).toBe('Bold Italic')
    expect(weightName(950)).toBe('Black')
  })
})

describe('aggregateFontUsage: text size', () => {
  it('median weighted by characters, so one heading does not outweigh the body', () => {
    const out = aggregateFontUsage([
      { family: 'Inter', style: 'Regular', nodeId: '1', charCount: 300, fontSize: 14 },
      { family: 'Inter', style: 'Regular', nodeId: '2', charCount: 20, fontSize: 48 },
      { family: 'Inter', style: 'Regular', nodeId: '3', charCount: 100, fontSize: 16 }
    ])
    expect(out[0].size).toBe(14)
  })

  it('no size when no segment knows its size', () => {
    const out = aggregateFontUsage([
      { family: 'Inter', style: 'Regular', nodeId: '1', charCount: 10 }
    ])
    expect(out[0].size).toBeUndefined()
  })
})
