import { FontRef } from './types'

export type FontFileNames = {
  fileName: string
  family: string
  subfamily: string
  weightClass?: number
  italic?: boolean
}

export function normalizeName(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
}

export function staticFamily(family: string): string {
  return family.replace(/\s+(variable|vf)$/i, '')
}

export function looksLikeFamily(fileName: string, family: string): boolean {
  const token = normalizeName(staticFamily(family))
  return token.length > 0 && normalizeName(fileName).includes(token)
}

const WEIGHT_TOLERANCE: Record<number, number[]> = { 100: [100, 250], 200: [200, 250, 275] }

function weightMatches(fileWeight: number, wanted: number): boolean {
  return (WEIGHT_TOLERANCE[wanted] ?? [wanted]).includes(fileWeight)
}

export function opticalSize(family: string): { base: string; opsz?: number } {
  const match = /^(.*?)\s+(\d+(?:\.\d+)?)pt(\s+.*)?$/i.exec(family.trim())
  if (match === null) return { base: family }
  return { base: `${match[1]}${match[3] ?? ''}`.trim(), opsz: Number(match[2]) }
}

export function sameFamily(a: string, b: string): boolean {
  return (
    normalizeName(opticalSize(staticFamily(a)).base) ===
    normalizeName(opticalSize(staticFamily(b)).base)
  )
}

const WIDTH_TERMS = [
  'ultracondensed',
  'extracondensed',
  'semicondensed',
  'condensed',
  'ultraexpanded',
  'extraexpanded',
  'semiexpanded',
  'expanded',
  'semiextended',
  'extended',
  'compressed',
  'narrow',
  'wide'
]

export function widthTerm(normalizedStyle: string): string {
  return WIDTH_TERMS.find((term) => normalizedStyle.includes(term)) ?? ''
}

export type MatchTier = 0 | 1 | 2

export function matchTier(
  target: FontRef & { weight: number; italic: boolean },
  candidate: FontFileNames
): MatchTier | null {
  const family = normalizeName(staticFamily(target.family))
  const style = normalizeName(target.style)
  const candidateFamily = normalizeName(candidate.family)
  const candidateStyle = normalizeName(candidate.subfamily)

  if (candidateFamily === family && candidateStyle === style) return 0

  const baseFamily = normalizeName(opticalSize(candidate.family).base)
  const whole = (f: string, s: string): string => f + (s === 'regular' ? '' : s)
  if (whole(baseFamily, candidateStyle) === whole(family, style)) return 1

  if (
    baseFamily === family &&
    candidate.weightClass !== undefined &&
    candidate.italic !== undefined &&
    weightMatches(candidate.weightClass, target.weight) &&
    candidate.italic === target.italic &&
    widthTerm(candidateStyle) === widthTerm(style)
  ) {
    return 2
  }
  return null
}

export function rankFontFiles<T extends FontFileNames>(
  target: FontRef & { weight: number; italic: boolean },
  candidates: readonly T[]
): T[] {
  const tiers: T[][] = [[], [], []]
  for (const candidate of candidates) {
    const tier = matchTier(target, candidate)
    if (tier !== null) tiers[tier].push(candidate)
  }
  return tiers.flat()
}

export function pickFontFile<T extends FontFileNames>(
  target: FontRef & { weight: number; italic: boolean },
  candidates: readonly T[]
): T | undefined {
  return rankFontFiles(target, candidates)[0]
}
