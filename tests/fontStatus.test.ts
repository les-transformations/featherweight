import { describe, expect, it } from 'vitest'

import {
  availabilityOf,
  fontReadiness,
  missingFonts,
  storedFileProblem,
  uploadedProblems
} from '../src/lib/fontStatus'
import { FontUsage, StoredFont } from '../src/lib/types'

function usage(family: string, style: string, nodeCount = 1): FontUsage {
  const nodeIds = Array.from({ length: nodeCount }, (_, i) => `${family}-${style}-${i}`)
  return {
    family,
    style,
    weight: 400,
    italic: false,
    nodeCount,
    charCount: nodeCount * 10,
    nodeIds
  }
}

function stored(family: string, style: string): StoredFont {
  return {
    family,
    style,
    weight: 400,
    italic: false,
    byteLength: 1000,
    numGlyphs: 10,
    codePoints: 10,
    fileName: `${family}-${style}.ttf`
  }
}

const CATALOG = usage('Pretendard Variable', 'SemiBold', 21)
const NEXA = usage('Nexa', 'Heavy', 3)

describe('availabilityOf', () => {
  it('downloads when in the catalogue, even if a file was added', () => {
    expect(availabilityOf(CATALOG, []).kind).toBe('catalog')
    expect(availabilityOf(CATALOG, [stored('Pretendard Variable', 'SemiBold')]).kind).toBe(
      'catalog'
    )
  })

  it('outside the catalogue an added file is needed', () => {
    expect(availabilityOf(NEXA, []).kind).toBe('missing')
    const state = availabilityOf(NEXA, [stored('Nexa', 'Heavy')])
    expect(state.kind).toBe('uploaded')
    if (state.kind === 'uploaded') expect(state.font.fileName).toBe('Nexa-Heavy.ttf')
  })
})

describe('missingFonts', () => {
  it('leaves only what cannot be found', () => {
    expect(missingFonts([CATALOG, NEXA], []).map((font) => font.family)).toEqual(['Nexa'])
    expect(missingFonts([CATALOG, NEXA], [stored('Nexa', 'Heavy')])).toEqual([])
  })
})

describe('fontReadiness', () => {
  it('counts the texts that use missing fonts, which will be outlined', () => {
    const readiness = fontReadiness([CATALOG, NEXA], [])
    expect(readiness.total).toBe(2)
    expect(readiness.missing.map((font) => font.style)).toEqual(['Heavy'])
    expect(readiness.missingTexts).toBe(3)
    expect(readiness.anyUploaded).toBe(false)
  })

  it('not "all automatic" once any file was added', () => {
    expect(fontReadiness([CATALOG, NEXA], [stored('Nexa', 'Heavy')]).anyUploaded).toBe(true)
  })

  it('family names in order of use, without duplicates', () => {
    const readiness = fontReadiness(
      [CATALOG, usage('Pretendard Variable', 'Bold'), NEXA],
      [stored('Nexa', 'Heavy')]
    )
    expect(readiness.families).toEqual(['Pretendard Variable', 'Nexa'])
  })

  it('all empty without fonts', () => {
    expect(fontReadiness([], [])).toEqual({
      total: 0,
      missing: [],
      missingTexts: 0,
      anyUploaded: false,
      families: []
    })
  })
})

describe('storedFileProblem', () => {
  const ttf = (weightClass: number, axes: string[] = []) => ({
    tables: ['glyf', 'OS/2', ...(axes.length > 0 ? ['fvar'] : [])],
    axes,
    weightClass,
    italic: false
  })

  it('unknown without facts (old entries)', () => {
    expect(storedFileProblem(stored('SUIT', 'Regular'))).toBeNull()
  })

  it('a variable font file is unusable, because it exports at the default weight', () => {
    const font = { ...stored('SUIT', 'Regular'), facts: ttf(100, ['wght']) }
    expect(storedFileProblem(font)).toEqual({ kind: 'variable', defaultWeight: undefined })
    expect(storedFileProblem({ ...font, facts: { ...font.facts, defaultWeight: 100 } })).toEqual({
      kind: 'variable',
      defaultWeight: 100
    })
  })

  it('weight mismatch when the slot is 400 and the file is 100', () => {
    const font = { ...stored('SUIT', 'Regular'), facts: ttf(100) }
    expect(storedFileProblem(font)).toEqual({
      kind: 'mismatch',
      fileWeight: 100,
      fileItalic: false
    })
  })

  it('null when it matches, and old GDI values (250) are fine for Thin', () => {
    expect(storedFileProblem({ ...stored('SUIT', 'Regular'), facts: ttf(400) })).toBeNull()
    expect(
      storedFileProblem({ ...stored('SUIT', 'Thin'), weight: 100, facts: ttf(250) })
    ).toBeNull()
  })
})

describe('uploadedProblems', () => {
  it('only mismatched files this document uses', () => {
    const bad = {
      ...stored('SUIT', 'Regular'),
      facts: { tables: ['glyf'], axes: ['wght'], weightClass: 100, italic: false }
    }
    const unused = {
      ...stored('SUIT', 'Bold'),
      facts: { tables: ['glyf'], axes: ['wght'], weightClass: 100, italic: false }
    }
    const good = {
      ...stored('SUIT', 'Heavy'),
      facts: { tables: ['glyf'], axes: [], weightClass: 400, italic: false }
    }
    const problems = uploadedProblems(
      [usage('SUIT', 'Regular'), usage('SUIT', 'Heavy')],
      [bad, unused, good]
    )
    expect(problems.map((p) => `${p.font.style}:${p.problem.kind}`)).toEqual(['Regular:variable'])
  })
})
