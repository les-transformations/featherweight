import { describe, expect, it } from 'vitest'

import { isItalicStyle, styleForRun, weightOfStyle } from '../src/lib/runStyle'
import { TextRunSource, TextSegment } from '../src/lib/types'

function segment(family: string, style: string, start: number, end: number): TextSegment {
  return {
    start,
    end,
    fontName: { family, style },
    fontSize: 14,
    fills: [{ r: 0, g: 0, b: 0, a: 1 }],
    letterSpacing: { unit: 'PIXELS', value: 0 },
    textDecoration: 'NONE',
    textCase: 'ORIGINAL',
    features: {},
    hyperlink: null,
    listType: 'NONE',
    indentation: 0
  }
}

function sourceWith(segments: TextSegment[]): TextRunSource {
  return {
    nodeId: '1:1',
    characters: '\ud14c\uc2a4\ud2b8',
    svg: '<svg/>',
    offset: { x: 0, y: 0 },
    segments
  }
}

describe('styleForRun', () => {
  it('picks the segment whose weight matches the run', () => {
    const source = sourceWith([
      segment('Pretendard', 'Bold', 0, 2),
      segment('Pretendard', 'Regular', 2, 6)
    ])

    expect(styleForRun(source, 700, false)).toMatchObject({ family: 'Pretendard', style: 'Bold' })
    expect(styleForRun(source, 400, false)).toMatchObject({
      family: 'Pretendard',
      style: 'Regular'
    })
  })

  it('prefers a segment with matching italics', () => {
    const source = sourceWith([
      segment('Inter', 'Bold Italic', 0, 2),
      segment('Inter', 'Bold', 2, 4)
    ])

    expect(styleForRun(source, 700, true)).toMatchObject({ family: 'Inter', style: 'Bold Italic' })
    expect(styleForRun(source, 700, false)).toMatchObject({ family: 'Inter', style: 'Bold' })
  })

  it('falls back to the first segment without a matching weight', () => {
    const source = sourceWith([segment('Pretendard', 'Medium', 0, 6)])

    expect(styleForRun(source, 900, false)).toMatchObject({ family: 'Pretendard', style: 'Medium' })
  })

  it('picks the nearest weight: 350 goes to Light, not to a Bold first segment', () => {
    const source = sourceWith([
      segment('Pretendard', 'Bold', 0, 2),
      segment('Pretendard', 'Light', 2, 6)
    ])

    expect(styleForRun(source, 350, false).style).toBe('Light')
    expect(styleForRun(source, 650, false).style).toBe('Bold')
  })

  it("prefers segments of the run's own font family", () => {
    const source = sourceWith([
      segment('SUIT', 'Regular', 0, 2),
      segment('Pretendard Variable', 'Regular', 2, 3)
    ])
    expect(styleForRun(source, 400, false, 'Pretendard Variable')).toMatchObject({
      family: 'Pretendard Variable',
      style: 'Regular'
    })
    expect(styleForRun(source, 400, false, "'pretendard-variable'").family).toBe(
      'Pretendard Variable'
    )
    expect(styleForRun(source, 400, false, 'Nexa').family).toBe('SUIT')
  })

  it('empty names without segments', () => {
    expect(styleForRun(sourceWith([]), 400, false)).toEqual({ family: '', style: '', features: {} })
  })
})

describe('weightOfStyle', () => {
  it('turns names into weights', () => {
    expect(weightOfStyle('Thin')).toBe(100)
    expect(weightOfStyle('ExtraLight')).toBe(200)
    expect(weightOfStyle('Regular')).toBe(400)
    expect(weightOfStyle('Medium')).toBe(500)
    expect(weightOfStyle('SemiBold')).toBe(600)
    expect(weightOfStyle('Bold')).toBe(700)
    expect(weightOfStyle('Extra Bold')).toBe(800)
    expect(weightOfStyle('Black')).toBe(900)
  })

  it('the more specific name wins: ExtraBold is not Bold', () => {
    expect(weightOfStyle('ExtraBold Italic')).toBe(800)
    expect(weightOfStyle('Semi-Bold')).toBe(600)
  })

  it('400 for an unknown name', () => {
    expect(weightOfStyle('Display')).toBe(400)
  })

  it("uses the inventory's table: SemiLight 350, ExtraBlack 950, numeric names", () => {
    expect(weightOfStyle('SemiLight')).toBe(350)
    expect(weightOfStyle('ExtraBlack')).toBe(950)
    expect(weightOfStyle('700 Italic')).toBe(700)
  })
})

describe('isItalicStyle', () => {
  it('true only for italic and oblique', () => {
    expect(isItalicStyle('Bold Italic')).toBe(true)
    expect(isItalicStyle('Oblique')).toBe(true)
    expect(isItalicStyle('Bold')).toBe(false)
  })
})

describe('styleForRun: OpenType features', () => {
  it("passes on the chosen segment's features, or other glyphs would appear", () => {
    const source = sourceWith([segment('SUIT', 'Regular', 0, 5)])
    source.segments[0].features = { ss18: true, kern: false }
    expect(styleForRun(source, 400, false).features).toEqual({ ss18: true, kern: false })
  })

  it('small caps next to plain text: the letters of the line tell which is which', () => {
    const source = {
      ...sourceWith([segment('Lora', 'Regular', 0, 11), segment('Lora', 'Regular', 11, 21)]),
      characters: 'Plain then Small Caps'
    }
    source.segments[1].features = { smcp: true }
    expect(styleForRun(source, 400, false, 'Lora', 'Plain then ').features).toEqual({})
    expect(styleForRun(source, 400, false, 'Lora', 'Small Caps').features).toEqual({ smcp: true })
  })
})
