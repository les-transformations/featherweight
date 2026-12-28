// Underlines, redrawn the way Figma draws them. No Figma or DOM here.
//
// Hiding a text node hides its underline too, so a layer we redraw needs its underline redrawn.
// Measured on Figma's own PDF export (Inter 3.19 at 10, 14 and 16pt, eight links, 2026-12-28):
//
//   thickness      = post.underlineThickness
//   top edge       = baseline + post.underlinePosition − thickness / 2
//   left edge      = pen position of the first letter
//   right edge     = where the next letter would start, letter spacing included; the last letter of a
//                    line has no letter spacing after it
//   skip-ink gap   = where a glyph crosses the line, plus one thickness on each side
//
// All of them matched to three decimals. The half thickness looks odd next to the OpenType spec, where
// underlinePosition already is the top edge, but it is what Figma does: Inter has −464 and 192 per
// 2816, and the line starts 560/2816 below the baseline.
//
// Inter is the only family measured so far. Other fonts follow the same formula with their own values.

import { isIgnorable } from './ignorable'
import { locateRun } from './textLinks'
import { inReadingOrder } from './readingOrder'

/** Distances below the baseline in ems, both positive downwards */
export type UnderlineBand = { top: number; thickness: number }

export type Interval = { from: number; to: number }

/** Part of a run (indices into run.text) that is underlined */
export type UnderlineSpan = { start: number; end: number; skipInk: boolean }

type UnderlinedSegment = {
  start: number
  end: number
  textDecoration: string
  underlineSkipInk?: boolean
}

type FontUnderline = {
  unitsPerEm: number
  post?: { underlinePosition?: number; underlineThickness?: number } | null
}

type PathCommand = { command: string; args: number[] }

/**
 * Figma's bundled Inter draws every weight with the Regular line (a Medium link measured 192/2816 thick,
 * not the 218/2816 its own static file asks for), presumably because it is one variable font.
 */
const INTER_BAND: UnderlineBand = { top: 560 / 2816, thickness: 192 / 2816 }

/** null when the font does not say where its underline goes */
export function underlineBand(font: FontUnderline, family: string): UnderlineBand | null {
  if (family === 'Inter') return INTER_BAND
  const position = font.post?.underlinePosition
  const thickness = font.post?.underlineThickness
  if (position === undefined || thickness === undefined) return null
  if (!(thickness > 0) || !(font.unitsPerEm > 0)) return null
  return {
    top: (thickness / 2 - position) / font.unitsPerEm,
    thickness: thickness / font.unitsPerEm
  }
}

/** Same matching as linkSpansForRun: find the run in the original characters, then cut the segments to it */
export function underlineSpansForRun(
  characters: string,
  cursor: number,
  runText: string,
  segments: readonly UnderlinedSegment[]
): { spans: UnderlineSpan[]; next: number } {
  const located = runText === '' ? null : locateRun(characters, cursor, runText)
  if (located === null) return { spans: [], next: cursor }

  // Zero-width characters are in the original but not in the run
  const toRun = (index: number): number => {
    let count = 0
    for (let i = located.start; i < index; i += 1) {
      if (!isIgnorable(characters.codePointAt(i) ?? 0)) count += 1
    }
    return count
  }

  const spans: UnderlineSpan[] = []
  for (const segment of segments) {
    if (segment.textDecoration !== 'UNDERLINE') continue
    const start = toRun(Math.max(segment.start, located.start))
    const end = toRun(Math.min(segment.end, located.end))
    if (end <= start) continue
    const skipInk = segment.underlineSkipInk === true
    const last = spans[spans.length - 1]
    if (last !== undefined && last.end === start && last.skipInk === skipInk) last.end = end
    else spans.push({ start, end, skipInk })
  }
  return { spans, next: located.end }
}

/**
 * Can every underlined letter be found in the runs? A run that does not match the original text (upper
 * case applied by Figma, for one) would lose its underline without a word, so such a layer has to stay
 * outlined.
 */
export function underlinesPlaceable(
  characters: string,
  segments: readonly UnderlinedSegment[],
  runs: ReadonlyArray<{ text: string; x: number; y: number }>
): boolean {
  const visible = (text: string): number =>
    [...text].filter((char) => !/\s/u.test(char) && !isIgnorable(char.codePointAt(0) ?? 0)).length

  let expected = 0
  for (const segment of segments) {
    if (segment.textDecoration !== 'UNDERLINE') continue
    expected += visible(characters.slice(segment.start, segment.end))
  }
  if (expected === 0) return true

  let found = 0
  let cursor = 0
  for (const run of inReadingOrder(runs)) {
    const { spans, next } = underlineSpansForRun(characters, cursor, run.text, segments)
    cursor = next
    for (const span of spans) found += visible(run.text.slice(span.start, span.end))
  }
  return found === expected
}

/** Horizontal extent of an outline inside a band, in font units (y up). null when it stays clear of it */
export function inkInBand(
  commands: readonly PathCommand[],
  bottom: number,
  top: number
): Interval | null {
  let from = Number.POSITIVE_INFINITY
  let to = Number.NEGATIVE_INFINITY
  const add = (x: number): void => {
    from = Math.min(from, x)
    to = Math.max(to, x)
  }
  const line = (x0: number, y0: number, x1: number, y1: number): void => {
    for (const [x, y] of [
      [x0, y0],
      [x1, y1]
    ]) {
      if (y > bottom && y < top) add(x)
    }
    for (const y of [bottom, top]) {
      if ((y0 - y) * (y1 - y) < 0) add(x0 + ((x1 - x0) * (y - y0)) / (y1 - y0))
    }
  }

  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  const curve = (at: (t: number) => [number, number]): void => {
    const steps = 16
    for (let step = 1; step <= steps; step += 1) {
      const [nextX, nextY] = at(step / steps)
      line(x, y, nextX, nextY)
      x = nextX
      y = nextY
    }
  }

  for (const { command, args } of commands) {
    const [x0, y0] = [x, y]
    if (command === 'moveTo') {
      ;[x, y] = args
      startX = x
      startY = y
    } else if (command === 'lineTo') {
      line(x, y, args[0], args[1])
      ;[x, y] = args
    } else if (command === 'quadraticCurveTo') {
      const [cx, cy, ex, ey] = args
      curve((t) => {
        const u = 1 - t
        return [u * u * x0 + 2 * u * t * cx + t * t * ex, u * u * y0 + 2 * u * t * cy + t * t * ey]
      })
    } else if (command === 'bezierCurveTo') {
      const [ax, ay, bx, by, ex, ey] = args
      curve((t) => {
        const u = 1 - t
        const [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
        return [p * x0 + q * ax + r * bx + s * ex, p * y0 + q * ay + r * by + s * ey]
      })
    } else if (command === 'closePath') {
      line(x, y, startX, startY)
      x = startX
      y = startY
    }
  }
  return to >= from ? { from, to } : null
}

/** The line from..to with the gaps cut out */
export function cutGaps(whole: Interval, gaps: readonly Interval[]): Interval[] {
  const bars: Interval[] = []
  let at = whole.from
  for (const gap of [...gaps].sort((a, b) => a.from - b.from)) {
    if (gap.from > at) bars.push({ from: at, to: Math.min(gap.from, whole.to) })
    at = Math.max(at, gap.to)
    if (at >= whole.to) break
  }
  if (at < whole.to) bars.push({ from: at, to: whole.to })
  return bars
}
