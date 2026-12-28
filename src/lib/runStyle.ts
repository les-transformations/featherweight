import { guessWeight } from './fontInventory'
import { TextRunSource } from './types'

export function styleForRun(
  source: TextRunSource,
  weight: number,
  italic: boolean,
  family = ''
): { family: string; style: string; features: Record<string, boolean> } {
  const wanted = normalizeFamily(family)
  const sameFamily =
    wanted === ''
      ? []
      : source.segments.filter((segment) => normalizeFamily(segment.fontName.family) === wanted)
  const pool = sameFamily.length > 0 ? sameFamily : source.segments

  const sameItalic = pool.filter((segment) => isItalicStyle(segment.fontName.style) === italic)
  const candidates = sameItalic.length > 0 ? sameItalic : pool

  let chosen = candidates[0]
  let closest = Number.POSITIVE_INFINITY
  for (const segment of candidates) {
    const distance = Math.abs(weightOfStyle(segment.fontName.style) - weight)
    if (distance < closest) {
      closest = distance
      chosen = segment
    }
  }
  return chosen === undefined
    ? { family: '', style: '', features: {} }
    : { family: chosen.fontName.family, style: chosen.fontName.style, features: chosen.features }
}

function normalizeFamily(value: string): string {
  return value
    .replace(/["']/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\uac00-\ud7a3]/g, '')
}

export function isItalicStyle(style: string): boolean {
  const normalized = style.toLowerCase()
  return normalized.includes('italic') || normalized.includes('oblique')
}

export function weightOfStyle(style: string): number {
  return guessWeight(style)
}
