import { catalogEntry } from './fontCatalog'
import { screenFontFile, weightMismatch } from './fontFile'
import { findStored } from './fontStore'
import { FontUsage, StoredFont, Reason } from './types'

export type FontAvailability =
  { kind: 'catalog' } | { kind: 'uploaded'; font: StoredFont } | { kind: 'missing' }

export function availabilityOf(font: FontUsage, stored: readonly StoredFont[]): FontAvailability {
  if (catalogEntry(font) !== undefined) return { kind: 'catalog' }
  const uploaded = findStored(stored, font)
  return uploaded === undefined ? { kind: 'missing' } : { kind: 'uploaded', font: uploaded }
}

export type StoredFileProblem =
  | { kind: 'variable'; defaultWeight?: number }
  | { kind: 'unusable'; reason: Reason }
  | { kind: 'mismatch'; fileWeight: number; fileItalic: boolean }

export function storedFileProblem(font: StoredFont): StoredFileProblem | null {
  if (font.facts === undefined) return null
  const verdict = screenFontFile(font.facts)
  if (!verdict.ok) {
    return verdict.reason.code === 'fontFile.variable'
      ? { kind: 'variable', defaultWeight: font.facts.defaultWeight }
      : { kind: 'unusable', reason: verdict.reason }
  }
  const mismatch = weightMismatch(font.facts, { weight: font.weight, italic: font.italic })
  if (mismatch.differs) {
    return { kind: 'mismatch', fileWeight: mismatch.fileWeight, fileItalic: mismatch.fileItalic }
  }
  return null
}

export function uploadedProblems(
  fonts: readonly FontUsage[],
  stored: readonly StoredFont[]
): Array<{ font: StoredFont; problem: StoredFileProblem }> {
  const out: Array<{ font: StoredFont; problem: StoredFileProblem }> = []
  for (const usage of fonts) {
    const availability = availabilityOf(usage, stored)
    if (availability.kind !== 'uploaded') continue
    const problem = storedFileProblem(availability.font)
    if (problem !== null) out.push({ font: availability.font, problem })
  }
  return out
}

export function missingFonts(
  fonts: readonly FontUsage[],
  stored: readonly StoredFont[]
): FontUsage[] {
  return fonts.filter((font) => availabilityOf(font, stored).kind === 'missing')
}

export type FontReadiness = {
  total: number
  missing: FontUsage[]
  missingTexts: number
  anyUploaded: boolean
  families: string[]
}

export function fontReadiness(
  fonts: readonly FontUsage[],
  stored: readonly StoredFont[]
): FontReadiness {
  const missing: FontUsage[] = []
  let anyUploaded = false
  const families: string[] = []

  for (const font of fonts) {
    const state = availabilityOf(font, stored)
    if (state.kind === 'missing') missing.push(font)
    if (state.kind === 'uploaded') anyUploaded = true
    if (!families.includes(font.family)) families.push(font.family)
  }

  return {
    total: fonts.length,
    missing,
    missingTexts: new Set(missing.flatMap((font) => font.nodeIds)).size,
    anyUploaded,
    families
  }
}
