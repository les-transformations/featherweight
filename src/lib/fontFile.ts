import { FontFileFacts, Reason } from './types'

export type FontFacts = FontFileFacts

export type FontVerdict = { ok: true } | { ok: false; reason: Reason }

export function screenFontFile(facts: FontFacts): FontVerdict {
  const hasGlyf = facts.tables.includes('glyf')
  const hasCff = facts.tables.some((name) => name.trim() === 'CFF' || name.trim() === 'CFF2')

  if (facts.axes.length > 0) {
    return { ok: false, reason: { code: 'fontFile.variable', params: {} } }
  }

  const forbidden = embeddingForbidden(facts)
  if (forbidden !== null) return { ok: false, reason: forbidden }

  if (!hasGlyf && !hasCff) return { ok: false, reason: { code: 'fontFile.noOutlines', params: {} } }

  return { ok: true }
}

const COLOUR_TABLES = ['COLR', 'SVG', 'CBDT', 'sbix']

export function embeddingForbidden(facts: FontFacts): Reason | null {
  if (facts.embedding === 'restricted') return { code: 'fontFile.restricted', params: {} }
  if (facts.embedding === 'bitmap-only') return { code: 'fontFile.bitmapOnly', params: {} }
  // Real text has one colour. The letters of these fonts have several
  if (facts.tables.some((name) => COLOUR_TABLES.includes(name.trim())))
    return { code: 'fontFile.colour', params: {} }
  return null
}

export function parseFontVersion(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined
  const match = /(\d+(?:\.\d+)*)/.exec(raw)
  return match === null ? undefined : match[1]
}

export function weightMismatch(
  facts: FontFacts,
  expected: { weight: number; italic: boolean }
): { differs: false } | { differs: true; fileWeight: number; fileItalic: boolean } {
  const fileWeight = facts.weightClass
  const fileItalic = facts.italic
  if (fileWeight === undefined || fileItalic === undefined) return { differs: false }

  const tolerated =
    expected.weight === 100
      ? [100, 250]
      : expected.weight === 200
        ? [200, 250, 275]
        : [expected.weight]

  if (tolerated.includes(fileWeight) && fileItalic === expected.italic) return { differs: false }
  return { differs: true, fileWeight, fileItalic }
}
