import { describe, expect, it } from 'vitest'

import {
  cutGaps,
  inkInBand,
  underlineBand,
  underlineSpansForRun,
  underlinesPlaceable
} from '../src/lib/underline'

const underlined = (start: number, end: number, underlineSkipInk = false) => ({
  start,
  end,
  textDecoration: 'UNDERLINE',
  underlineSkipInk
})
const plain = (start: number, end: number) => ({ start, end, textDecoration: 'NONE' })

describe('underlineBand', () => {
  it('starts half a thickness below underlinePosition, as measured in Figma', () => {
    const band = underlineBand(
      { unitsPerEm: 1000, post: { underlinePosition: -100, underlineThickness: 50 } },
      'Any'
    )
    expect(band).toEqual({ top: 0.125, thickness: 0.05 })
  })

  it('Inter uses the Regular line in every weight', () => {
    const medium = { unitsPerEm: 2816, post: { underlinePosition: -454, underlineThickness: 218 } }
    const band = underlineBand(medium, 'Inter')
    // Figma's PDF at 14pt: top 2.7841 below the baseline, 0.9545 thick
    expect((band?.top ?? 0) * 14).toBeCloseTo(2.7841, 3)
    expect((band?.thickness ?? 0) * 14).toBeCloseTo(0.9545, 3)
  })

  it('is null when the font does not say', () => {
    expect(underlineBand({ unitsPerEm: 1000, post: null }, 'Any')).toBeNull()
    expect(
      underlineBand(
        { unitsPerEm: 1000, post: { underlinePosition: 0, underlineThickness: 0 } },
        'Any'
      )
    ).toBeNull()
  })
})

describe('underlineSpansForRun', () => {
  it('cuts the underlined segment to the run', () => {
    const { spans, next } = underlineSpansForRun('See our site for', 0, 'our site', [
      plain(0, 8),
      underlined(8, 12, true),
      plain(12, 16)
    ])
    expect(spans).toEqual([{ start: 4, end: 8, skipInk: true }])
    expect(next).toBe(12)
  })

  it('joins neighbouring segments that differ only in weight', () => {
    const { spans } = underlineSpansForRun('ABCD', 0, 'ABCD', [underlined(0, 2), underlined(2, 4)])
    expect(spans).toEqual([{ start: 0, end: 4, skipInk: false }])
  })
})

describe('underlinesPlaceable', () => {
  // Grouped by style as Figma does: the link comes last
  const runs = [
    { text: 'Mail ', x: 0, y: 10 },
    { text: ' now', x: 40, y: 10 },
    { text: 'us', x: 28, y: 10 }
  ]

  it('finds underlined words that come out of reading order', () => {
    const segments = [plain(0, 5), underlined(5, 7), plain(7, 11)]
    expect(underlinesPlaceable('Mail us now', segments, runs)).toBe(true)
  })

  it('refuses when a run does not match the original, so no underline goes missing', () => {
    const upper = [{ text: 'MAIL US', x: 0, y: 10 }]
    expect(underlinesPlaceable('Mail us', [underlined(0, 7)], upper)).toBe(false)
  })
})

describe('skip ink', () => {
  // A stem from −200 to 500, 40 wide, starting at x = 60
  const stem = [
    { command: 'moveTo', args: [60, -200] },
    { command: 'lineTo', args: [100, -200] },
    { command: 'lineTo', args: [100, 500] },
    { command: 'lineTo', args: [60, 500] },
    { command: 'closePath', args: [] }
  ]

  it('measures where a glyph crosses the line', () => {
    expect(inkInBand(stem, -150, -100)).toEqual({ from: 60, to: 100 })
  })

  it('ignores a glyph that stays above it', () => {
    const above = stem.map(({ command, args }) => ({
      command,
      args: args.map((value, index) => (index === 1 && value < 0 ? 0 : value))
    }))
    expect(inkInBand(above, -150, -100)).toBeNull()
  })

  it('follows curves, not just their end points', () => {
    const bowl = [
      { command: 'moveTo', args: [0, 0] },
      { command: 'bezierCurveTo', args: [0, -200, 100, -200, 100, 0] },
      { command: 'closePath', args: [] }
    ]
    const ink = inkInBand(bowl, -140, -100)
    expect(ink?.from).toBeGreaterThan(5)
    expect(ink?.to).toBeLessThan(95)
  })

  it('cuts gaps out of the line, also at its ends and where they overlap', () => {
    expect(cutGaps({ from: 0, to: 100 }, [])).toEqual([{ from: 0, to: 100 }])
    expect(
      cutGaps({ from: 0, to: 100 }, [
        { from: 60, to: 70 },
        { from: -5, to: 10 },
        { from: 65, to: 80 },
        { from: 95, to: 120 }
      ])
    ).toEqual([
      { from: 10, to: 60 },
      { from: 80, to: 95 }
    ])
  })
})
