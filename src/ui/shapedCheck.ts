import { Contour, contoursOf } from '../lib/listNumbers'
import { hasRtlListParagraph } from '../lib/listMarker'
import { hasRtl } from '../lib/bidi'
import { sameShape } from '../lib/sameShape'
import { needsShaping } from '../lib/shaping'
import { SvgRun } from '../lib/svgText'
import { Reason, TextRunSource } from '../lib/types'
import { FontProbe } from './fontkitAdapter'
import { contoursOfGlyph } from './letterShape'
import { layoutPiece, shapedPieces, splitPiece } from './shapedText'

export type RunFont = {
  probe: FontProbe
  features: Readonly<Record<string, boolean>>
  missing: ReadonlySet<number>
  /** The font that steps in for the missing letters */
  other?: FontProbe
}

type Piece = { layout: ReturnType<FontProbe['layout']>; upem: number; spacing: number }

function piecesOf(source: TextRunSource, run: SvgRun, font: RunFont): Piece[] | null {
  const { probe, features, missing, other } = font
  if (!needsShaping(run.text)) {
    if (missing.size > 0) return null
    const layout = probe.layout(run.text, { ...features })
    return [{ layout, upem: probe.unitsPerEm, spacing: run.letterSpacing }]
  }
  const out: Piece[] = []
  for (const whole of shapedPieces(source.characters, run.text)) {
    for (const { piece, fallback } of splitPiece(whole, missing)) {
      const own = fallback ? other : probe
      if (own === undefined) return null
      const layout = layoutPiece(own, piece, fallback ? {} : features)
      out.push({ layout, upem: own.unitsPerEm, spacing: 0 })
    }
  }
  return out
}

function contoursOfRun(source: TextRunSource, run: SvgRun, font: RunFont): Contour[] | null {
  const pieces = piecesOf(source, run, font)
  if (pieces === null) return null
  // The baseline is rounded to a whole point when the text is drawn
  const y = Math.round(source.offset.y + run.y) - source.offset.y
  const out: Contour[] = []
  let x = run.x
  for (const { layout, upem, spacing } of pieces) {
    const scale = run.fontSize / upem
    for (const [index, glyph] of layout.glyphs.entries()) {
      const { xAdvance, xOffset, yOffset } = layout.positions[index]
      const contours = contoursOfGlyph(glyph, upem)
      if (contours === null) return null
      const left = x + xOffset * scale
      const base = y - yOffset * scale
      for (const contour of contours) {
        out.push(contour.map(([px, py]) => [left + px * run.fontSize, base + py * run.fontSize]))
      }
      x += xAdvance * scale + spacing
    }
  }
  return out
}

/** Underlines and list markers are drawn on their own, so they don't count when comparing the letters */
function lettersOnly(source: TextRunSource, runs: readonly SvgRun[], all: Contour[]): Contour[] {
  const underlined = source.segments.some(({ textDecoration }) => textDecoration === 'UNDERLINE')
  const listed = source.segments.some(({ listType }) => listType !== 'NONE')
  return all.filter((contour) => {
    const xs = contour.map(([x]) => x)
    const ys = contour.map(([, y]) => y)
    const [left, right] = [Math.min(...xs), Math.max(...xs)]
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
    const line = runs.reduce((best, run) =>
      Math.abs(run.y - bottom) < Math.abs(best.y - bottom) ? run : best
    )
    const flat = contour.every(
      ([x, y]) => (x === left || x === right) && (y === top || y === bottom)
    )
    if (underlined && flat && top > line.y && bottom - top < line.fontSize * 0.15) return false
    if (!listed) return true
    const starts = runs.filter(({ y }) => y === line.y).map(({ x }) => x)
    return right > Math.min(...starts)
  })
}

/**
 * Whether text in a joined script will look as it does in Figma. Null when it does, otherwise the reason
 * to leave it as Figma's own drawing. Fonts differ from version to version, and a mark in the wrong place
 * changes a word, so this is compared for every text box.
 */
export function shapedProblem(
  source: TextRunSource,
  runs: readonly SvgRun[],
  fonts: readonly RunFont[]
): Reason | null {
  if (!runs.some(({ text }) => needsShaping(text))) return null
  if (hasRtlListParagraph(source.characters, source.segments)) return { code: 'reject.list' }
  const underlined = source.segments.some(({ textDecoration }) => textDecoration === 'UNDERLINE')
  if (underlined && hasRtl(source.characters)) return { code: 'reject.decorated' }

  const differs: Reason = { code: 'reject.shapeDiffers' }
  const outline = source.outline === undefined ? null : contoursOf(source.outline)
  if (outline === null) return differs
  const ours: Contour[] = []
  for (const [index, run] of runs.entries()) {
    const contours = contoursOfRun(source, run, fonts[index])
    if (contours === null) return differs
    ours.push(...contours)
  }
  return sameShape(lettersOnly(source, runs, outline), ours) ? null : differs
}
