import { FontRef, FontUsage, RawFontSegment } from './types'

export function weightName(weight: number, italic = false): string {
  const names: Record<number, string> = {
    100: 'Thin',
    200: 'ExtraLight',
    300: 'Light',
    400: 'Regular',
    500: 'Medium',
    600: 'SemiBold',
    700: 'Bold',
    800: 'ExtraBold',
    900: 'Black'
  }
  const legacy: Record<number, number> = { 250: 100, 275: 200 }
  const rounded = legacy[weight] ?? Math.min(900, Math.max(100, Math.round(weight / 100) * 100))
  return `${names[rounded]}${italic ? ' Italic' : ''}`
}

export function guessWeight(style: string): number {
  const normalized = style.toLowerCase().replace(/[\s_-]/g, '')

  const numeric = normalized.match(/\d{3}/)
  if (numeric !== null) {
    const value = Number(numeric[0])
    if (value >= 100 && value <= 900) return value
  }

  const table: Array<[string, number]> = [
    ['extrablack', 950],
    ['ultrablack', 950],
    ['extrabold', 800],
    ['ultrabold', 800],
    ['extralight', 200],
    ['ultralight', 200],
    ['semibold', 600],
    ['demibold', 600],
    ['semilight', 350],
    ['black', 900],
    ['heavy', 900],
    ['bold', 700],
    ['medium', 500],
    ['light', 300],
    ['thin', 100],
    ['book', 400],
    ['normal', 400],
    ['regular', 400]
  ]

  for (const [needle, weight] of table) {
    if (normalized.includes(needle)) return weight
  }

  return 400
}

export function fontKey(ref: FontRef): string {
  return `${ref.family}\u0000${ref.style}`
}

export function isItalic(style: string): boolean {
  const normalized = style.toLowerCase()
  return normalized.includes('italic') || normalized.includes('oblique')
}

export const FONT_CODE_POINT_CAP = 4096

export function sampleCodePoints(text: string, cap: number): number[] {
  const seen = new Set<number>()
  for (const char of text) {
    if (seen.size >= cap) break
    seen.add(char.codePointAt(0) ?? 0)
  }
  return [...seen]
}

function weightedMedian(pairs: readonly (readonly [number, number])[]): number {
  const sorted = [...pairs].sort((a, b) => a[0] - b[0])
  const half = sorted.reduce((sum, [, count]) => sum + count, 0) / 2
  let seen = 0
  for (const [value, count] of sorted) {
    seen += count
    if (seen >= half) return value
  }
  return sorted[sorted.length - 1][0]
}

export function aggregateFontUsage(segments: readonly RawFontSegment[]): FontUsage[] {
  const map = new Map<
    string,
    Omit<FontUsage, 'nodeIds' | 'codePoints' | 'size'> & {
      nodeIds: Set<string>
      codePoints: Set<number>
      sizes: Array<[number, number]>
    }
  >()

  for (const segment of segments) {
    const key = fontKey(segment)
    let found = map.get(key)
    if (found === undefined) {
      found = {
        family: segment.family,
        style: segment.style,
        weight: guessWeight(segment.style),
        italic: isItalic(segment.style),
        nodeCount: 0,
        charCount: 0,
        nodeIds: new Set(),
        codePoints: new Set(),
        sizes: []
      }
      map.set(key, found)
    }
    if (segment.fontSize !== undefined && Number.isFinite(segment.fontSize)) {
      found.sizes.push([segment.fontSize, Math.max(1, segment.charCount)])
    }
    found.nodeIds.add(segment.nodeId)
    found.nodeCount = found.nodeIds.size
    found.charCount += segment.charCount
    for (const point of segment.codePoints ?? []) {
      if (found.codePoints.size >= FONT_CODE_POINT_CAP) break
      found.codePoints.add(point)
    }
  }

  return [...map.values()]
    .map((entry) => ({
      family: entry.family,
      style: entry.style,
      weight: entry.weight,
      italic: entry.italic,
      nodeCount: entry.nodeCount,
      charCount: entry.charCount,
      nodeIds: [...entry.nodeIds],
      ...(entry.codePoints.size === 0 ? {} : { codePoints: [...entry.codePoints] }),
      ...(entry.sizes.length === 0 ? {} : { size: weightedMedian(entry.sizes) })
    }))
    .sort(byUse)
}

/** Fonts of several pages as one list */
export function mergeFontUsage(lists: readonly (readonly FontUsage[])[]): FontUsage[] {
  const map = new Map<string, FontUsage & { sizes: Array<[number, number]> }>()
  for (const font of lists.flat()) {
    const key = fontKey(font)
    const sizes: Array<[number, number]> =
      font.size === undefined ? [] : [[font.size, Math.max(1, font.charCount)]]
    const found = map.get(key)
    if (found === undefined) {
      map.set(key, { ...font, sizes })
      continue
    }
    found.nodeIds = [...new Set([...found.nodeIds, ...font.nodeIds])]
    found.nodeCount = found.nodeIds.length
    found.charCount += font.charCount
    found.sizes.push(...sizes)
    const points = new Set([...(found.codePoints ?? []), ...(font.codePoints ?? [])])
    if (points.size > 0) found.codePoints = [...points].slice(0, FONT_CODE_POINT_CAP)
  }
  return [...map.values()]
    .map(({ sizes, ...font }) =>
      sizes.length === 0 ? font : { ...font, size: weightedMedian(sizes) }
    )
    .sort(byUse)
}

function byUse(a: FontUsage, b: FontUsage): number {
  return (
    b.charCount - a.charCount ||
    a.family.localeCompare(b.family) ||
    a.weight - b.weight ||
    a.style.localeCompare(b.style)
  )
}

export function suggestFileName(ref: FontRef): string {
  const staticFamily = ref.family.replace(/\s+(variable|vf)$/i, '')
  const clean = (value: string): string => value.replace(/[^A-Za-z0-9]+/g, '')
  return `${clean(staticFamily)}-${clean(ref.style)}.ttf`
}

export function fontsJsonDraft(usages: readonly FontUsage[]): string {
  const entries = usages.map((usage) => ({
    family: usage.family,
    style: usage.style,
    weight: usage.weight,
    italic: usage.italic,
    file: suggestFileName(usage)
  }))
  return JSON.stringify(entries, null, 2)
}

export function summarizeMissing(
  names: readonly string[],
  maxChars = 22
): { first: string; rest: number } {
  const [head = '', ...tail] = names
  const first = head.length > maxChars ? `${head.slice(0, maxChars - 1).trimEnd()}…` : head
  return { first, rest: tail.length }
}
