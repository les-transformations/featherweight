import { describe, expect, it } from 'vitest'

import { fontFamilies, visibleStyles } from '../src/lib/fontFamilies'
import { FontUsage, StoredFont } from '../src/lib/types'

function usage(family: string, style: string, weight = 400): FontUsage {
  return {
    family,
    style,
    weight,
    italic: false,
    nodeCount: 1,
    charCount: 10,
    nodeIds: [`${family}-${style}`]
  }
}

function stored(family: string, style: string, byteLength = 1000): StoredFont {
  return {
    family,
    style,
    weight: 400,
    italic: false,
    byteLength,
    numGlyphs: 10,
    codePoints: 10,
    fileName: `${family}-${style}.ttf`
  }
}

const CATALOG = 'Pretendard'
const OUTSIDE = 'Nexa'

describe('fontFamilies', () => {
  it('groups the styles of one family on one row', () => {
    const rows = fontFamilies(
      [usage(CATALOG, 'Regular'), usage(CATALOG, 'Bold'), usage(CATALOG, 'SemiBold')],
      []
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].family).toBe(CATALOG)
    expect(rows[0].styles).toHaveLength(3)
    expect(rows[0].allCatalog).toBe(true)
    expect(rows[0].problems).toBe(0)
  })

  it("splits by the document's own names, Variable on its own row", () => {
    const rows = fontFamilies(
      [usage(CATALOG, 'Regular'), usage(`${CATALOG} Variable`, 'Regular')],
      []
    )
    expect(rows.map((row) => row.family).sort()).toEqual([CATALOG, `${CATALOG} Variable`])
  })

  it('counts slots that could not be filled as problems', () => {
    const rows = fontFamilies([usage(OUTSIDE, 'Heavy'), usage(OUTSIDE, 'Bold')], [])
    expect(rows[0].problems).toBe(2)
    expect(rows[0].styles.every((style) => style.problem)).toBe(true)
  })

  it('a matching added file is not a problem and its bytes are counted', () => {
    const rows = fontFamilies([usage(OUTSIDE, 'Heavy')], [stored(OUTSIDE, 'Heavy', 1_600_000)])
    expect(rows[0].problems).toBe(0)
    expect(rows[0].storedBytes).toBe(1_600_000)
    expect(rows[0].allCatalog).toBe(false)
  })

  it('an added file with the wrong weight is a problem', () => {
    const bad: StoredFont = {
      ...stored(OUTSIDE, 'Heavy'),
      weight: 900,
      facts: { tables: ['glyf'], axes: [], weightClass: 400, italic: false }
    }
    const rows = fontFamilies([usage(OUTSIDE, 'Heavy', 900)], [bad])
    expect(rows[0].problems).toBe(1)
  })

  it('styles with problems come first in their row', () => {
    const rows = fontFamilies(
      [usage(OUTSIDE, 'Regular'), usage(OUTSIDE, 'Bold')],
      [stored(OUTSIDE, 'Regular')]
    )
    expect(rows[0].styles.map((style) => style.usage.style)).toEqual(['Bold', 'Regular'])
  })

  it('families that need work come first, then by name', () => {
    const rows = fontFamilies(
      [usage(CATALOG, 'Regular'), usage(OUTSIDE, 'Heavy'), usage('Arial', 'Regular')],
      []
    )
    expect(rows.map((row) => row.family)).toEqual(['Arial', OUTSIDE, CATALOG])
  })
})

describe('visibleStyles', () => {
  const many = fontFamilies(
    ['Regular', 'Medium', 'SemiBold', 'Bold', 'Black', 'Light'].map((style) =>
      usage(CATALOG, style)
    ),
    []
  )[0]

  it('shows everything within the limit', () => {
    expect(visibleStyles(many, 10)).toEqual({ shown: many.styles, rest: 0 })
  })

  it('folds from the end when over the limit', () => {
    const { shown, rest } = visibleStyles(many, 4)
    expect(shown).toHaveLength(4)
    expect(rest).toBe(2)
  })

  it('never folds a badge with a problem', () => {
    const row = fontFamilies(
      ['A', 'B', 'C', 'D', 'E'].map((style) => usage(OUTSIDE, style)),
      [stored(OUTSIDE, 'A'), stored(OUTSIDE, 'B')]
    )[0]
    expect(row.problems).toBe(3)

    const { shown, rest } = visibleStyles(row, 2)
    expect(shown.filter((style) => style.problem)).toHaveLength(3)
    expect(shown).toHaveLength(3)
    expect(rest).toBe(2)
  })
})
