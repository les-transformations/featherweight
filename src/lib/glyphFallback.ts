import { catalogEntry } from './fontCatalog'
import { needsShaping } from './shaping'
import { FontRef } from './types'

export const FALLBACK_CHAIN: readonly string[] = ['Inter', 'Pretendard Variable', 'Pretendard JP']

export function fallbackFontsFor(style: string): FontRef[] {
  return FALLBACK_CHAIN.map((family) => {
    const same = { family, style }
    return catalogEntry(same) !== undefined ? same : { family, style: 'Regular' }
  })
}

/** In the Thai part of Unicode, but a currency sign that many fonts have */
const BAHT = 0x0e3f

/** Emoji and joined scripts are in none of the fonts above, so there is no need to download them to find out */
export function fallbackCouldHave(codePoints: readonly number[]): boolean {
  return codePoints.every(
    (point) => point === BAHT || (point < 0x1f000 && !needsShaping(String.fromCodePoint(point)))
  )
}

export type RunChunk = { text: string; fallback: boolean }

export function splitByCoverage(text: string, missing: ReadonlySet<number>): RunChunk[] {
  const chunks: RunChunk[] = []
  for (const char of text) {
    const fallback = missing.has(char.codePointAt(0) ?? 0)
    const last = chunks[chunks.length - 1]
    if (last !== undefined && last.fallback === fallback) last.text += char
    else chunks.push({ text: char, fallback })
  }
  return chunks
}
