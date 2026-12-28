import { guessWeight } from './fontInventory'
import { TextRunSource, TextSegment } from './types'

export function styleForRun(
  source: TextRunSource,
  weight: number,
  italic: boolean,
  family = '',
  text = ''
): { family: string; style: string; features: Record<string, boolean> } {
  const wanted = normalizeFamily(family)
  const sameFamily =
    wanted === ''
      ? []
      : source.segments.filter((segment) => normalizeFamily(segment.fontName.family) === wanted)
  const pool = sameFamily.length > 0 ? sameFamily : source.segments

  const sameItalic = pool.filter((segment) => isItalicStyle(segment.fontName.style) === italic)
  const candidates = sameItalic.length > 0 ? sameItalic : pool

  const distanceOf = (segment: TextSegment): number =>
    Math.abs(weightOfStyle(segment.fontName.style) - weight)
  const closest = Math.min(...candidates.map(distanceOf))
  const equal = candidates.filter((segment) => distanceOf(segment) === closest)
  // Small caps next to plain text have the same font, so only the letters tell which is which
  const wantedText = text.trim().toLowerCase()
  const chosen =
    equal.find(({ start, end }) =>
      source.characters.slice(start, end).toLowerCase().includes(wantedText)
    ) ?? equal[0]
  return chosen === undefined
    ? { family: '', style: '', features: {} }
    : { family: chosen.fontName.family, style: chosen.fontName.style, features: chosen.features }
}

/** Tells settings such as small caps or old-style figures apart, whatever their order */
export function featureKey(features: Readonly<Record<string, boolean>>): string {
  return Object.entries(features)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([tag, on]) => `${tag}${on ? '+' : '-'}`)
    .join(',')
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
