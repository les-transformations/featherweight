import { describe, expect, it } from 'vitest'

import {
  FontFileNames,
  matchTier,
  opticalSize,
  rankFontFiles,
  widthTerm
} from '../src/lib/fontFolder'

const file = (
  family: string,
  subfamily: string,
  weightClass?: number,
  italic?: boolean
): FontFileNames => ({
  fileName: `${family}-${subfamily}.ttf`,
  family,
  subfamily,
  weightClass,
  italic
})

const target = { family: 'Example', style: 'Regular', weight: 400, italic: false }

describe('matchTier', () => {
  it('0: exact family and style, ignoring spelling only', () => {
    expect(matchTier(target, file('Example', 'Regular'))).toBe(0)
    expect(matchTier(target, file('example', 'regular'))).toBe(0)
    expect(matchTier({ ...target, family: 'Example Variable' }, file('Example', 'Regular'))).toBe(0)
  })

  it('1: old four-style names', () => {
    expect(
      matchTier({ ...target, style: 'Heavy', weight: 900 }, file('Example Heavy', 'Regular'))
    ).toBe(1)
  })

  it('2: same family, matching only weight and slant', () => {
    expect(matchTier(target, file('Example', 'Book', 400, false))).toBe(2)
    expect(matchTier(target, file('Example', 'Book', 700, false))).toBeNull()
    expect(matchTier(target, file('Example', 'Italic', 400, true))).toBeNull()
    expect(matchTier(target, file('Example', 'Book'))).toBeNull()
    expect(matchTier(target, file('Example', 'Condensed', 400, false))).toBeNull()
  })

  it('never another family', () => {
    expect(matchTier(target, file('Examples', 'Regular', 400, false))).toBeNull()
  })
})

describe('opticalSize', () => {
  it('removes "18pt" from the end of a family and returns the size', () => {
    expect(opticalSize('Inter 18pt')).toEqual({ base: 'Inter', opsz: 18 })
    expect(opticalSize('Merriweather 24pt')).toEqual({ base: 'Merriweather', opsz: 24 })
    expect(opticalSize('Inter 18pt Black')).toEqual({ base: 'Inter Black', opsz: 18 })
    expect(opticalSize('Newsreader 9pt')).toEqual({ base: 'Newsreader', opsz: 9 })
  })

  it('leaves names without an optical size alone', () => {
    expect(opticalSize('DM Sans')).toEqual({ base: 'DM Sans' })
    expect(opticalSize('Source Serif 4')).toEqual({ base: 'Source Serif 4' })
    expect(opticalSize('Font2pt')).toEqual({ base: 'Font2pt' })
  })
})

describe('widthTerm', () => {
  it('finds width names without mistaking a long one for a short one', () => {
    expect(widthTerm('condensedbold')).toBe('condensed')
    expect(widthTerm('semicondensedlightitalic')).toBe('semicondensed')
    expect(widthTerm('bold')).toBe('')
  })
})

describe('matchTier: the whole name matches (1)', () => {
  it('Google static widths: Figma "Open Sans"/"Condensed Bold" ↔ file "Open Sans Condensed"/"Bold"', () => {
    const wanted = { family: 'Open Sans', style: 'Condensed Bold', weight: 700, italic: false }
    expect(matchTier(wanted, file('Open Sans Condensed', 'Bold', 700, false))).toBe(1)
    expect(matchTier(wanted, file('Open Sans Condensed', 'Regular', 400, false))).toBeNull()
    const installed = { family: 'Open Sans Condensed', style: 'Bold', weight: 700, italic: false }
    expect(matchTier(installed, file('Open Sans Condensed', 'Bold', 700, false))).toBe(0)
    expect(matchTier(installed, file('Open Sans', 'Condensed Bold', 700, false))).toBe(1)
  })

  it('static optical size: Figma "Inter"/"SemiBold" ↔ file "Inter 18pt"/"SemiBold"', () => {
    const wanted = { family: 'Inter', style: 'SemiBold', weight: 600, italic: false }
    expect(matchTier(wanted, file('Inter 18pt', 'SemiBold', 600, false))).toBe(1)
    expect(matchTier(wanted, file('Inter 28pt', 'SemiBold', 600, false))).toBe(1)
    expect(
      matchTier(
        { ...wanted, style: 'Black', weight: 900 },
        file('Inter 18pt Black', 'Regular', 900, false)
      )
    ).toBe(1)
    expect(
      matchTier(
        { ...wanted, style: 'Regular', weight: 400 },
        file('Merriweather 24pt', 'Regular', 400, false)
      )
    ).toBeNull()
    expect(
      matchTier(
        { family: 'Merriweather', style: 'Regular', weight: 400, italic: false },
        file('Merriweather 24pt', 'Regular', 400, false)
      )
    ).toBe(1)
  })

  it('an exact match when Figma itself calls the static font "Inter 18pt"', () => {
    const installed = { family: 'Inter 18pt', style: 'SemiBold', weight: 600, italic: false }
    expect(matchTier(installed, file('Inter 18pt', 'SemiBold', 600, false))).toBe(0)
    expect(matchTier(installed, file('Inter 24pt', 'SemiBold', 600, false))).toBeNull()
  })
})

describe('matchTier: same weight only (2) needs the same width', () => {
  it('never puts the normal Bold in a "Condensed Bold" slot, nor the reverse', () => {
    const condensed = { family: 'Open Sans', style: 'Condensed Bold', weight: 700, italic: false }
    expect(matchTier(condensed, file('Open Sans', 'Bold', 700, false))).toBeNull()
    const normal = { family: 'Open Sans', style: 'Bold', weight: 700, italic: false }
    expect(matchTier(normal, file('Open Sans', 'Condensed Bold', 700, false))).toBeNull()
    expect(matchTier(normal, file('Open Sans', 'Book', 700, false))).toBe(2)
  })

  it('a width file comes before the normal Bold', () => {
    const wanted = { family: 'Roboto', style: 'Condensed Bold', weight: 700, italic: false }
    const ranked = rankFontFiles(wanted, [
      file('Roboto', 'Bold', 700, false),
      file('Roboto Condensed', 'Bold', 700, false)
    ]).map((f) => f.fileName)
    expect(ranked).toEqual(['Roboto Condensed-Bold.ttf'])
  })

  it('an unsuffixed static file comes before an optical size instance', () => {
    const wanted = { family: 'DM Sans', style: 'SemiBold', weight: 600, italic: false }
    const ranked = rankFontFiles(wanted, [
      file('DM Sans 18pt', 'SemiBold', 600, false),
      file('DM Sans', 'SemiBold', 600, false)
    ]).map((f) => f.fileName)
    expect(ranked).toEqual(['DM Sans-SemiBold.ttf', 'DM Sans 18pt-SemiBold.ttf'])
  })
})
