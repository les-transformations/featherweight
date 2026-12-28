import bidiFactory from 'bidi-js'

const bidi = bidiFactory()

/** A stretch of one direction. Pieces are listed from left to right on the page, their text as it is typed */
export type VisualPiece = { text: string; at: number; rtl: boolean }

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/

export function hasRtl(text: string): boolean {
  return RTL.test(text)
}

export function visualPieces(text: string, base: 'ltr' | 'rtl' | 'auto' = 'auto'): VisualPiece[] {
  if (text === '') return []
  if (!hasRtl(text)) return [{ text, at: 0, rtl: false }]

  const embedding = bidi.getEmbeddingLevels(text, base === 'auto' ? undefined : base)
  const levels = Array.from(embedding.levels)
  const runs: Array<{ from: number; to: number; level: number }> = []
  for (let index = 0; index < text.length; index += 1) {
    const last = runs[runs.length - 1]
    if (last !== undefined && last.level === levels[index]) last.to = index + 1
    else runs.push({ from: index, to: index + 1, level: levels[index] })
  }

  // Rule L2 of the bidirectional algorithm: from the highest level down, turn each stretch around
  const highest = Math.max(...levels)
  for (let level = highest; level > 0; level -= 1) {
    let start = 0
    while (start < runs.length) {
      if (runs[start].level < level) {
        start += 1
        continue
      }
      let end = start
      while (end < runs.length && runs[end].level >= level) end += 1
      runs.splice(start, end - start, ...runs.slice(start, end).reverse())
      start = end
    }
  }

  return runs.map(({ from, to, level }) => ({
    text: text.slice(from, to),
    at: from,
    rtl: level % 2 === 1
  }))
}

/** Brackets and the like, as they look inside right-to-left text */
export function mirrored(text: string): string {
  let out = ''
  for (const char of text) out += bidi.getMirroredCharacter(char) ?? char
  return out
}
