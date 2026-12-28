import { describe, expect, it } from 'vitest'

import { inkOffsets, inkWidthOf, widthMismatch } from '../src/lib/textMetrics'

const glyph = (minX: number, maxX: number) => ({ bbox: { minX, maxX } })
const at = (xAdvance: number, xOffset = 0) => ({ xAdvance, xOffset })

describe('inkWidthOf', () => {
  it('from the left edge of the first glyph to the right edge of the last: ink, not advance', () => {
    const width = inkWidthOf(
      { glyphs: [glyph(50, 450), glyph(40, 560)], positions: [at(500), at(600)] },
      1000,
      10
    )
    expect(width).toBeCloseTo((500 + 560 - 50) / 100, 5)
  })

  it('glyphs without ink (spaces) only advance', () => {
    const width = inkWidthOf(
      {
        glyphs: [glyph(0, 400), glyph(0, 0), glyph(0, 400)],
        positions: [at(500), at(300), at(500)]
      },
      1000,
      10
    )
    expect(width).toBeCloseTo((500 + 300 + 400) / 100, 5)
  })

  it('letter spacing counts between glyphs, not after the last', () => {
    const plain = inkWidthOf(
      { glyphs: [glyph(0, 400), glyph(0, 400)], positions: [at(500), at(500)] },
      1000,
      10
    )
    const spaced = inkWidthOf(
      { glyphs: [glyph(0, 400), glyph(0, 400)], positions: [at(500), at(500)] },
      1000,
      10,
      2
    )
    expect((spaced ?? 0) - (plain ?? 0)).toBeCloseTo(2, 5)
  })

  it('ignored characters add spacing only when glyphs and letters match one to one', () => {
    const layout = { glyphs: [glyph(0, 400), glyph(0, 400)], positions: [at(500), at(500)] }
    const withGap = inkWidthOf(layout, 1000, 10, 2, [0, 3, 0])
    const without = inkWidthOf(layout, 1000, 10, 2)
    expect((withGap ?? 0) - (without ?? 0)).toBeCloseTo(6, 5)
    expect(inkWidthOf(layout, 1000, 10, 2, [0, 3])).toBeCloseTo(without ?? 0, 5)
  })

  it('null for spaces only', () => {
    expect(inkWidthOf({ glyphs: [glyph(0, 0)], positions: [at(300)] }, 1000, 10)).toBeNull()
  })
})

describe('widthMismatch', () => {
  it('the same version within tolerance (2.5% or 1.5pt)', () => {
    expect(widthMismatch(100, 102)).toBeNull()
    expect(widthMismatch(30, 31.4)).toBeNull()
  })

  it('Inter 4.0 against 3.19 on "1st, 2nd, 3rd" (5.0% apart) is another version', () => {
    expect(widthMismatch(65.23, 61.99)).toBe(5.0)
  })

  it('does not judge short lines', () => {
    expect(widthMismatch(10, 20)).toBeNull()
  })
})

describe('inkOffsets: moves markers to pen coordinates', () => {
  it('ink starts right of the pen by the left bearing', () => {
    const layout = {
      glyphs: [{ bbox: { minX: 100, maxX: 400 } }],
      positions: [{ xAdvance: 500, xOffset: 0 }]
    }
    expect(inkOffsets(layout, 1000, 10)).toEqual({ left: 1, right: 4 })
  })

  it('measures to the second glyph for two letters, including spacing', () => {
    const layout = {
      glyphs: [{ bbox: { minX: 0, maxX: 500 } }, { bbox: { minX: 0, maxX: 500 } }],
      positions: [
        { xAdvance: 500, xOffset: 0 },
        { xAdvance: 500, xOffset: 0 }
      ]
    }
    expect(inkOffsets(layout, 1000, 10, 2)).toEqual({ left: 0, right: 12 })
  })

  it('null without ink', () => {
    expect(
      inkOffsets(
        { glyphs: [{ bbox: { minX: 0, maxX: 0 } }], positions: [{ xAdvance: 300, xOffset: 0 }] },
        1000,
        10
      )
    ).toBeNull()
  })
})
