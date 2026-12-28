import {
  PDFArray,
  PDFFont,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFOperator,
  PDFOperatorNames,
  PDFPage
} from 'pdf-lib'

import { mirrored, visualPieces } from '../lib/bidi'
import { isIgnorable } from '../lib/ignorable'
import { isRtlParagraph } from '../lib/listMarker'
import { borrowedScript, forFont, needsShaping, scriptStarts } from '../lib/shaping'
import { locateRun } from '../lib/textLinks'
import { Outline } from '../lib/trueTypeOutline'
import { FontProbe, lettersOf } from './fontkitAdapter'
import { canDrawGlyphs, encodeDrawn, encodeGlyph } from './glyphCodes'

/**
 * Text in joined scripts (Arabic, Hebrew, the scripts of India, Thai and so on).
 *
 * One letter doesn't make one glyph there: letters join, swap places, or sit above and below others, and
 * some lines run from right to left. The font's own rules say which glyph goes where, so the glyphs are
 * placed one by one instead of handing the PDF a row of letters.
 */
export type ShapedPiece = {
  /** The letters as typed, with the invisible joiners that decide how they connect */
  text: string
  /** For every UTF-16 unit of `text`: its place in the run without the invisible characters */
  places: number[]
  rtl: boolean
  /** Set when the letters around it decide the script */
  script?: string | readonly string[]
}

type Layout = ReturnType<FontProbe['layout']>

export function isShaped(text: string): boolean {
  return needsShaping(text)
}

/** The run as typed, joiners included, and the direction of its paragraph */
function original(characters: string, runText: string): { text: string; base: 'ltr' | 'rtl' } {
  const located = locateRun(characters, 0, runText)
  if (located === null) return { text: runText, base: isRtlParagraph(runText) ? 'rtl' : 'ltr' }
  const start = characters.lastIndexOf('\n', located.start - 1) + 1
  const end = characters.indexOf('\n', located.end)
  return {
    text: characters.slice(located.start, located.end),
    base: isRtlParagraph(characters.slice(start, end < 0 ? undefined : end)) ? 'rtl' : 'ltr'
  }
}

/** The pieces of a run from left to right on the page */
export function shapedPieces(characters: string, runText: string): ShapedPiece[] {
  const { text, base } = original(characters, runText)
  const places: number[] = []
  let place = 0
  for (const char of text) {
    const hidden = isIgnorable(char.codePointAt(0) ?? 0)
    for (let unit = 0; unit < char.length; unit += 1) places.push(hidden ? place : place + unit)
    if (!hidden) place += char.length
  }
  return visualPieces(text, base).flatMap(({ text: whole, at, rtl }) => {
    const starts = scriptStarts(whole)
    const parts = starts.map((from, index) => {
      const to = starts[index + 1] ?? whole.length
      const script = borrowedScript(text, at + from, at + to)
      return {
        text: whole.slice(from, to),
        places: places.slice(at + from, at + to),
        rtl,
        ...(script === undefined ? {} : { script })
      }
    })
    return rtl ? parts.reverse() : parts
  })
}

/** Cuts a piece where the font has no letter and another font steps in. Still from left to right */
export function splitPiece(
  piece: ShapedPiece,
  missing: ReadonlySet<number>
): Array<{ piece: ShapedPiece; fallback: boolean }> {
  const parts: Array<{ from: number; to: number; fallback: boolean }> = []
  let at = 0
  for (const char of piece.text) {
    const code = char.codePointAt(0) ?? 0
    const last = parts[parts.length - 1]
    const fallback = isIgnorable(code) ? (last?.fallback ?? false) : missing.has(code)
    if (last !== undefined && last.fallback === fallback) last.to += char.length
    else parts.push({ from: at, to: at + char.length, fallback })
    at += char.length
  }
  const cut = parts.map(({ from, to, fallback }) => ({
    piece: {
      ...piece,
      text: piece.text.slice(from, to),
      places: piece.places.slice(from, to)
    },
    fallback
  }))
  return piece.rtl ? cut.reverse() : cut
}

/** Glyphs and places from left to right, whatever the direction of the text */
export function layoutPiece(
  probe: FontProbe,
  piece: ShapedPiece,
  features: Readonly<Record<string, boolean>>
): Layout {
  const layout = probe.layout as unknown as (
    text: string,
    features: Record<string, boolean>,
    script: string | readonly string[] | undefined,
    language: string | undefined,
    direction: 'ltr' | 'rtl'
  ) => Layout
  const text = forFont(piece.rtl ? mirrored(piece.text) : piece.text)
  const direction = piece.rtl ? 'rtl' : 'ltr'
  return layout.call(probe, text, { ...features }, piece.script, undefined, direction)
}

export const textRise = (rise: number): PDFOperator =>
  PDFOperator.of(PDFOperatorNames.SetTextRise, [PDFNumber.of(rise)])

/** Until `endReadAs`, copied text and screen readers get these letters */
export const startReadAs = (text: string): PDFOperator =>
  PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [
    PDFName.of('Span'),
    `<</ActualText ${PDFHexString.fromText(text).toString()}>>`
  ])

export const endReadAs = (): PDFOperator => PDFOperator.of(PDFOperatorNames.EndMarkedContent)

/**
 * Shows glyphs at their own places: marks move sideways by adjusting the pen, up and down by text rise.
 *
 * The glyphs carry the letters they stand for. Without them, copied text and search get the shapes back:
 * joined forms, dots without their letter, vowels before the letter they follow.
 */
export function showGlyphs(
  page: PDFPage,
  font: PDFFont,
  layout: Layout,
  piece: ShapedPiece,
  unitsPerEm: number,
  size: number
): PDFOperator[] {
  const thousandths = 1000 / unitsPerEm
  const groups = groupsOf(layout, piece)
  if (piece.rtl && groups !== null && canDrawGlyphs(font)) {
    // The PDF standard's own name for a line that is written from its end to its beginning
    return [
      PDFOperator.of(PDFOperatorNames.BeginMarkedContent, [PDFName.of('ReversedChars')]),
      showLettersRightToLeft(page, font, layout, groups, thousandths),
      endReadAs()
    ]
  }
  const operators: PDFOperator[] = []
  let array = PDFArray.withContext(page.doc.context)
  let rise = 0

  const flush = (): void => {
    if (array.size() === 0) return
    operators.push(PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [array]))
    array = PDFArray.withContext(page.doc.context)
  }

  // Where each glyph starts, so that a letter can be drawn before the dots that belong to it
  const starts: number[] = []
  let pen = 0
  layout.positions.forEach(({ xAdvance, xOffset }) => {
    starts.push(pen + xOffset)
    pen += xAdvance
  })

  let at = 0
  const spans = groups ?? [{ from: 0, to: layout.glyphs.length, text: piece.text }]
  // When every glyph already says which letter it is, viewers read the line better without help
  const made = piece.rtl ? undefined : lettersOf(layout)
  const lettersAt = layout.glyphs.map((glyph, index) =>
    String.fromCodePoint(...(made?.[index] ?? glyph.codePoints))
  )
  const lettersIn = (from: number, to: number): string => lettersAt.slice(from, to).join('')
  const labelled = !spans.every(
    ({ from, to, text }) => (!piece.rtl || to - from === 1) && lettersIn(from, to) === text
  )
  for (const { from, to, text } of spans) {
    if (labelled) operators.push(startReadAs(text))
    const order = Array.from({ length: to - from }, (_, index) => from + index)
    if (piece.rtl) order.reverse()
    for (const index of order) {
      const glyph = layout.glyphs[index]
      const { yOffset } = layout.positions[index]
      if (yOffset !== rise) {
        flush()
        operators.push(textRise((yOffset * size) / unitsPerEm))
        rise = yOffset
      }
      const shift = starts[index] - at
      if (shift !== 0) array.push(PDFNumber.of(round(-shift * thousandths)))
      array.push(PDFHexString.of(encodeGlyph(font, glyph, lettersAt[index])))
      at = starts[index] + glyph.advanceWidth
    }
    if (labelled) {
      flush()
      operators.push(endReadAs())
    }
  }
  // Dots are drawn after their letter: go on from the end of the line, not from the last dot
  if (at !== pen) array.push(PDFNumber.of(round((at - pen) * thousandths)))
  flush()
  if (rise !== 0) operators.push(textRise(0))
  return operators
}

const isSpace = (glyph: Layout['glyphs'][number]): boolean =>
  glyph.codePoints.length === 1 && glyph.codePoints[0] === 0x20

type Group = { from: number; to: number; text: string }

const MARK = /\p{M}/u
const JOINERS = /[\u200c\u200d]/g

/**
 * Glyphs with the letters they stand for, from left to right.
 *
 * Left to right that is one word at a time: in Indian scripts vowels move in front of the letters they
 * follow. Right to left it is one letter at a time, because viewers put such a line in reading order by
 * the places of its letters.
 */
function groupsOf(layout: Layout, piece: ShapedPiece): Group[] | null {
  return piece.rtl ? lettersRightToLeft(layout, piece) : words(layout, piece)
}

/**
 * Right-to-left letters, one code for each letter and each mark, from the left of the page.
 *
 * Readers put such a line in reading order by turning it around, code by code. So every code has to be one
 * letter: a letter with its mark, or a joined lam and alef, would come out the wrong way round. The whole
 * shape goes with one of the letters, and the others get an empty one.
 */
function showLettersRightToLeft(
  page: PDFPage,
  font: PDFFont,
  layout: Layout,
  groups: readonly Group[],
  thousandths: number
): PDFOperator {
  const array = PDFArray.withContext(page.doc.context)
  for (const { from, to, text } of groups) {
    const glyphs = layout.glyphs.slice(from, to)
    const places = layout.positions.slice(from, to)
    // The bracket that is drawn, not the one that was typed: readers turn those around as well
    const letters = [...mirrored(text)].reverse()
    const [{ xAdvance, xOffset, yOffset }] = places
    if (glyphs.length === 1 && letters.length === 1 && xOffset === 0 && yOffset === 0) {
      array.push(PDFHexString.of(encodeGlyph(font, glyphs[0], letters[0])))
      const shift = round((glyphs[0].advanceWidth - xAdvance) * thousandths)
      if (shift !== 0) array.push(PDFNumber.of(shift))
      continue
    }

    let pen = 0
    const parts = glyphs.map((glyph, index) => {
      const part = { glyph, x: pen + places[index].xOffset, y: places[index].yOffset }
      pen += places[index].xAdvance
      return part
    })
    const key = parts.map(({ glyph, x, y }) => `${glyph.id}@${x},${y}`).join('+')
    const bases = letters.filter((letter) => !MARK.test(letter)).length
    const carrier = Math.max(
      0,
      letters.findIndex((letter) => !MARK.test(letter))
    )
    let left = Math.round(pen)
    let waiting = bases
    ;(letters.length === 0 ? [''] : letters).forEach((letter, index) => {
      let advance = 0
      if (index === carrier || !MARK.test(letter)) {
        advance = waiting <= 1 ? left : Math.round(left / waiting)
        waiting -= 1
        left -= advance
      }
      const code =
        index === carrier
          ? encodeDrawn(font, key, letter, advance, () => together(parts))
          : encodeDrawn(font, 'empty', letter, advance, () => together([]))
      array.push(PDFHexString.of(code))
    })
  }
  return PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [array])
}

type Part = { glyph: Layout['glyphs'][number]; x: number; y: number }

/** One outline from several glyphs, each at its own place */
function together(parts: readonly Part[]): Outline {
  const commands = parts.flatMap(({ glyph, x, y }) =>
    (glyph.path as unknown as Outline).commands.map(({ command, args }) => ({
      command,
      args: args.map((value, at) => Math.round(value + (at % 2 === 0 ? x : y)))
    }))
  )
  return { commands }
}

function words(layout: Layout, piece: ShapedPiece): Group[] | null {
  const typed = piece.text.match(/[^ ]* |[^ ]+$/g) ?? []
  const out: Group[] = []
  let from = 0
  layout.glyphs.forEach((glyph, index) => {
    if (!isSpace(glyph) && index < layout.glyphs.length - 1) return
    out.push({ from, to: index + 1, text: typed[out.length] ?? '' })
    from = index + 1
  })
  return out.length === typed.length ? out : null
}

function lettersRightToLeft(layout: Layout, piece: ShapedPiece): Group[] | null {
  const made = lettersOf(layout)
  const count = layout.glyphs.length
  if (made === undefined || made.length !== count) return null
  // One entry for each letter with the marks on it
  const typed = piece.text.match(/\P{M}\p{M}*|\p{M}+/gu) ?? []

  const out: Group[] = []
  let next = 0
  for (let index = 0; index < count; index += 1) {
    const bases = made[index].filter((point) => !MARK.test(String.fromCodePoint(point))).length
    const last = out[out.length - 1]
    if (bases === 0 && last !== undefined) {
      last.to = index + 1
      continue
    }
    const text = typed.slice(next, next + Math.max(1, bases)).join('')
    next += Math.max(1, bases)
    out.push({ from: index, to: index + 1, text: text.replace(JOINERS, '') })
  }
  if (next !== typed.length) return null
  // The glyphs are laid out from the left, the text starts on the right
  return out.map(({ from, to, text }) => ({ from: count - to, to: count - from, text })).reverse()
}

const round = (value: number): number => Math.round(value * 100) / 100

/** Notes where the letters of a piece landed */
export function placeLetters(
  cells: Array<{ from: number; to: number }>,
  piece: ShapedPiece,
  left: number,
  width: number
): void {
  const count = piece.text.length
  for (let unit = 0; unit < count; unit += 1) {
    const step = piece.rtl ? count - 1 - unit : unit
    const cell = {
      from: left + (width * step) / count,
      to: left + (width * (step + 1)) / count
    }
    const known = cells[piece.places[unit]]
    cells[piece.places[unit]] =
      known === undefined
        ? cell
        : { from: Math.min(known.from, cell.from), to: Math.max(known.to, cell.to) }
  }
}
