export type GlyphLike = { bbox: { minX: number; maxX: number } }
export type PositionLike = { xAdvance: number; xOffset: number }
export type LayoutLike = { glyphs: readonly GlyphLike[]; positions: readonly PositionLike[] }

export function inkWidthOf(
  layout: LayoutLike,
  unitsPerEm: number,
  size: number,
  letterSpacing = 0,
  gaps: readonly number[] = []
): number | null {
  const scale = size / unitsPerEm
  const useGaps = gaps.length === layout.glyphs.length + 1
  let pen = 0
  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY

  layout.glyphs.forEach((glyph, index) => {
    const position = layout.positions[index]
    if (position === undefined) return
    if (useGaps) pen += letterSpacing * (gaps[index] ?? 0)
    if (glyph.bbox.maxX > glyph.bbox.minX) {
      minX = Math.min(minX, pen + (position.xOffset + glyph.bbox.minX) * scale)
      maxX = Math.max(maxX, pen + (position.xOffset + glyph.bbox.maxX) * scale)
    }
    pen += position.xAdvance * scale + letterSpacing
  })

  return maxX > minX ? maxX - minX : null
}

export function inkOffsets(
  layout: LayoutLike,
  unitsPerEm: number,
  size: number,
  letterSpacing = 0
): { left: number; right: number } | null {
  const scale = size / unitsPerEm
  let pen = 0
  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY

  layout.glyphs.forEach((glyph, index) => {
    const position = layout.positions[index]
    if (position === undefined) return
    if (glyph.bbox.maxX > glyph.bbox.minX) {
      minX = Math.min(minX, pen + (position.xOffset + glyph.bbox.minX) * scale)
      maxX = Math.max(maxX, pen + (position.xOffset + glyph.bbox.maxX) * scale)
    }
    pen += position.xAdvance * scale + letterSpacing
  })

  return maxX > minX ? { left: minX, right: maxX } : null
}

export const WIDTH_TOLERANCE = { ratio: 0.025, absolute: 1.5 }
export const WIDTH_CHECK_MIN = 20

export function widthMismatch(figmaWidth: number, ourWidth: number): number | null {
  if (!(figmaWidth >= WIDTH_CHECK_MIN) || !(ourWidth > 0)) return null
  const diff = Math.abs(figmaWidth - ourWidth)
  const allowed = Math.max(WIDTH_TOLERANCE.absolute, figmaWidth * WIDTH_TOLERANCE.ratio)
  if (diff <= allowed) return null
  return Math.round((diff / figmaWidth) * 1000) / 10
}
