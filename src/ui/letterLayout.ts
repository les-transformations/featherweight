import { FontProbe, lettersOf } from './fontkitAdapter'
import { contoursOfGlyph } from './letterShape'
import { Contour } from '../lib/listNumbers'
import { sameShape } from '../lib/sameShape'

type Layout = ReturnType<FontProbe['layout']>
type Features = Readonly<Record<string, boolean>>

/**
 * The glyphs of a piece of text, with the letters whole where the font can do that.
 *
 * Some fonts take a letter apart: Noto Sans draws "ụ" as a "u" and a dot. On paper that is the same, but
 * only one of the two can stand for the letter, so copied text and search would trip over the other.
 */
export function layoutLetters(probe: FontProbe, text: string, features: Features): Layout {
  const layout = probe.layout(text, { ...features })
  const made = lettersOf(layout)
  if (made === undefined || made.every((points) => points.length > 0)) return layout
  // Marks typed on their own need the rule that joins them with their letter
  if (/\p{M}/u.test(text)) return layout
  const split = new Set<string>()
  made.forEach((points, index) => {
    if (points.length === 0 && index > 0) split.add(String.fromCodePoint(...made[index - 1]))
  })
  if (![...split].every((letter) => letter !== '' && sameWhole(probe, letter))) return layout
  const whole = probe.layout(text, { ...features, ccmp: false })
  return sameStarts(layout, whole, probe.unitsPerEm) ? whole : layout
}

/** Whether every letter starts at the same place: the whole letter can have other kerning than its parts */
function sameStarts(split: Layout, whole: Layout, unitsPerEm: number): boolean {
  const [a, b] = [split, whole].map((layout) => {
    const starts: number[] = []
    let pen = 0
    lettersOf(layout)?.forEach((points, index) => {
      if (points.length > 0) starts.push(pen)
      pen += layout.positions[index].xAdvance
    })
    return [...starts, pen]
  })
  return a.length === b.length && a.every((at, index) => Math.abs(at - b[index]) < unitsPerEm / 500)
}

const compared = new WeakMap<FontProbe, Map<string, boolean>>()

/** Whether the font's own glyph for a letter looks like the parts it is taken apart into */
function sameWhole(probe: FontProbe, letter: string): boolean {
  const known = compared.get(probe) ?? new Map<string, boolean>()
  compared.set(probe, known)
  const before = known.get(letter)
  if (before !== undefined) return before
  const parts = contoursAt100(probe, probe.layout(letter))
  const whole = contoursAt100(probe, probe.layout(letter, { ccmp: false }))
  const same = parts !== null && whole !== null && sameShape(parts, whole)
  known.set(letter, same)
  return same
}

function contoursAt100(probe: FontProbe, layout: Layout): Contour[] | null {
  const out: Contour[] = []
  const scale = 100 / probe.unitsPerEm
  let pen = 0
  for (const [index, glyph] of layout.glyphs.entries()) {
    const contours = contoursOfGlyph(glyph, probe.unitsPerEm)
    if (contours === null) return null
    const { xAdvance, xOffset, yOffset } = layout.positions[index]
    const left = pen + xOffset * scale
    for (const contour of contours) {
      out.push(contour.map(([x, y]) => [left + x * 100, y * 100 - yOffset * scale]))
    }
    pen += xAdvance * scale
  }
  return out
}

/**
 * The letters each glyph stands for: two for a joined "fi", none for a dot that belongs to the letter before
 * it. Null when the font doesn't say.
 */
export function lettersPerGlyph(layout: Layout, chars: readonly string[]): string[][] | null {
  const made = lettersOf(layout)
  if (made !== undefined && made.length === layout.glyphs.length) {
    const groups = made.map((points) => points.map((point) => String.fromCodePoint(point)))
    if (groups.flat().join('') === chars.join('')) return groups
  }
  return layout.glyphs.length === chars.length ? chars.map((char) => [char]) : null
}
