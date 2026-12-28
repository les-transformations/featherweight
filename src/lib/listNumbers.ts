import { sameShape } from './sameShape'

/**
 * Reads list numbers from the outlines Figma draws.
 *
 * A plugin can ask Figma whether a paragraph is numbered, but not which number it shows: a list can
 * start at any number, and it starts again after plain text or a bullet. Counting paragraphs gets that
 * wrong, so the number is read from the outlined SVG of the layer (checked in Figma, 2026-12-28).
 *
 * Anything that can't be read for certain is null, and the layer keeps its outlines.
 */

export type Point = readonly [number, number]
export type Contour = readonly Point[]
type Bounds = { left: number; top: number; right: number; bottom: number }

/** Outline of a letter or a short label in em units, y pointing down, baseline at 0. Null when the font lacks it */
export type LetterShape = (letter: string) => readonly Contour[] | null

/**
 * Figma sets list numbers in figures of equal width where the font has them, so "11." is as wide as "12."
 * It leaves out the letter spacing of the text (measured on lists in Inter and DM Sans, 2026-12-28).
 */
export const NUMBER_FEATURES: Readonly<Record<string, boolean>> = { tnum: true }

export type NumberFormat = 'decimal' | 'letters' | 'roman'

const FORMATS: readonly NumberFormat[] = ['decimal', 'letters', 'roman']
const ALPHABET: Record<NumberFormat, string> = {
  decimal: '0123456789',
  letters: 'abcdefghijklmnopqrstuvwxyz',
  roman: 'ivxlcdm'
}
const ROMAN: ReadonlyArray<readonly [number, string]> = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i']
]
const LARGEST = 3999
const LONGEST = 9

/** Figma goes 1. a. i. and then starts over */
export function formatAt(level: number): NumberFormat {
  return FORMATS[(Math.max(1, level) - 1) % FORMATS.length]
}

export function formatIndex(format: NumberFormat, index: number): string {
  if (format === 'decimal') return String(index)
  let rest = index
  let out = ''
  if (format === 'letters') {
    while (rest > 0) {
      rest -= 1
      out = ALPHABET.letters[rest % 26] + out
      rest = Math.floor(rest / 26)
    }
    return out
  }
  for (const [value, letters] of ROMAN) {
    while (rest >= value) {
      out += letters
      rest -= value
    }
  }
  return out
}

/** The index behind a label, or null when the letters don't form one */
export function indexOf(format: NumberFormat, label: string): number | null {
  let index = 0
  if (format === 'decimal') {
    index = Number(label)
  } else if (format === 'letters') {
    for (const letter of label) index = index * 26 + ALPHABET.letters.indexOf(letter) + 1
  } else {
    const values = [...label].map((letter) => ROMAN.find(([, own]) => own === letter)?.[0] ?? 0)
    values.forEach((value, at) => {
      index += value < (values[at + 1] ?? 0) ? -value : value
    })
  }
  if (!Number.isInteger(index) || index < 0 || index > LARGEST) return null
  return formatIndex(format, index) === label ? index : null
}

const CURVE_STEPS = 6

function curve(points: Point[], ...controls: Point[]): void {
  const from = points[points.length - 1] ?? controls[0]
  for (let step = 1; step <= CURVE_STEPS; step += 1) {
    const at = step / CURVE_STEPS
    let line: Point[] = [from, ...controls]
    while (line.length > 1) {
      line = line
        .slice(1)
        .map((to, i): Point => [
          line[i][0] + (to[0] - line[i][0]) * at,
          line[i][1] + (to[1] - line[i][1]) * at
        ])
    }
    points.push(line[0])
  }
}

export type PathStep = { type: 'move' | 'line' | 'curve'; points: readonly Point[] }

export function flatten(steps: Iterable<PathStep>): Contour[] {
  const out: Point[][] = []
  for (const { type, points } of steps) {
    if (type === 'move') out.push([points[0]])
    else if (out.length === 0) continue
    else if (type === 'line') out[out.length - 1].push(points[0])
    else curve(out[out.length - 1], ...points)
  }
  return out.filter((contour) => contour.length > 2)
}

const ARGUMENTS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, Z: 0 }

/** Every closed shape in an outlined SVG, or null when it uses something Figma's text export doesn't */
export function contoursOf(svg: string): Contour[] | null {
  if (/\stransform=/.test(svg)) return null
  const steps: PathStep[] = []
  for (const [, d] of svg.matchAll(/<path\b[^>]*?\sd="([^"]*)"/g)) {
    let pen: Point = [0, 0]
    for (const [, command, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
      const size = ARGUMENTS[command]
      const values = (rest.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
      if (size === undefined || (size === 0 ? values.length > 0 : values.length % size !== 0)) {
        return null
      }
      for (let at = 0; at < values.length; at += size) {
        const own = values.slice(at, at + size)
        if (command === 'H') own.push(pen[1])
        if (command === 'V') own.unshift(pen[0])
        const points: Point[] = []
        for (let i = 0; i < own.length; i += 2) points.push([own[i], own[i + 1]])
        pen = points[points.length - 1]
        const type = points.length > 1 ? 'curve' : command === 'M' && at === 0 ? 'move' : 'line'
        steps.push({ type, points })
      }
    }
  }
  return flatten(steps)
}

function boundsOf(contours: readonly Contour[]): Bounds {
  const out = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const contour of contours) {
    for (const [x, y] of contour) {
      out.left = Math.min(out.left, x)
      out.right = Math.max(out.right, x)
      out.top = Math.min(out.top, y)
      out.bottom = Math.max(out.bottom, y)
    }
  }
  return out
}

// A letter as a small picture: 40 cells to the em, from 1 em above the baseline to 0.35 below
const CELLS = 40
const COLUMNS = 56
const ROWS = 54
const ABOVE = CELLS
/** Figma's version of a font can be a little wider or narrower than the file we embed */
const SLACK = 3

type Picture = { cells: Uint8Array; filled: number }

/** Fills by winding number, because variable fonts build letters from overlapping shapes */
function picture(contours: readonly Contour[], left: number): Picture {
  const cells = new Uint8Array(COLUMNS * ROWS)
  let filled = 0
  for (let row = 0; row < ROWS; row += 1) {
    const y = (row + 0.5 - ABOVE) / CELLS
    const crossings: Array<{ x: number; turn: number }> = []
    for (const contour of contours) {
      contour.forEach(([x1, y1], i) => {
        const [x2, y2] = contour[(i + 1) % contour.length]
        if (y1 <= y === y2 <= y) return
        crossings.push({
          x: (x1 + ((y - y1) / (y2 - y1)) * (x2 - x1) - left) * CELLS,
          turn: y1 < y2 ? 1 : -1
        })
      })
    }
    crossings.sort((a, b) => a.x - b.x)
    let winding = 0
    crossings.forEach(({ x, turn }, i) => {
      winding += turn
      if (winding === 0) return
      const until = Math.min(COLUMNS - SLACK, (crossings[i + 1]?.x ?? x) + SLACK - 0.5)
      for (let column = Math.max(0, Math.ceil(x + SLACK - 0.5)); column < until; column += 1) {
        if (cells[row * COLUMNS + column] === 0) filled += 1
        cells[row * COLUMNS + column] = 1
      }
    })
  }
  return { cells, filled }
}

/** How much of two pictures is the same, 0 to 1, at the best sideways fit */
function likeness(a: Picture, b: Picture): number {
  let best = 0
  for (let shift = -SLACK; shift <= SLACK; shift += 1) {
    let both = 0
    for (let i = SLACK; i < a.cells.length - SLACK; i += 1) both += a.cells[i] & b.cells[i + shift]
    best = Math.max(best, both / (a.filled + b.filled - both))
  }
  return best
}

// The same letter scored 0.93 and up in Inter and Roboto, the next best one at least 0.12 less
const LIKENESS_MIN = 0.85
const LIKENESS_LEAD = 0.1
// Some letters differ by little more than a stem, such as the round "a" and the "o" of Poppins. When the
// file is the very version Figma uses, the same letter is nearly perfect and a smaller lead is enough
const LIKENESS_SURE = 0.97
const LIKENESS_LEAD_SURE = 0.04

const known = new WeakMap<LetterShape, Map<string, Picture | null>>()

function letterPicture(shape: LetterShape, letter: string): Picture | null {
  const own = known.get(shape) ?? new Map<string, Picture | null>()
  known.set(shape, own)
  const found = own.get(letter)
  if (found !== undefined) return found
  const contours = shape(letter)
  const made =
    contours === null || contours.length === 0 ? null : picture(contours, boundsOf(contours).left)
  own.set(letter, made)
  return made
}

/** The letter of the alphabet that looks most like the drawn one, if it wins clearly */
function readLetter(
  drawn: readonly Contour[],
  alphabet: string,
  shape: LetterShape
): string | null {
  const own = picture(drawn, boundsOf(drawn).left)
  const out: Array<{ letter: string; score: number }> = []
  for (const letter of alphabet) {
    const candidate = letterPicture(shape, letter)
    if (candidate !== null) out.push({ letter, score: likeness(own, candidate) })
  }
  const [first, second] = out.sort((a, b) => b.score - a.score)
  if (first === undefined || first.score < LIKENESS_MIN) return null
  const lead = first.score >= LIKENESS_SURE ? LIKENESS_LEAD_SURE : LIKENESS_LEAD
  return second !== undefined && first.score - second.score < lead ? null : first.letter
}

/** Puts the shapes of one letter together, such as the dot and stem of an "i" or the strokes of a "k" */
function lettersOf(contours: readonly Contour[]): Contour[][] {
  const pieces = contours
    .map((contour) => ({ contour, box: boundsOf([contour]) }))
    .sort((a, b) => a.box.left - b.box.left)
  const out: Array<{ contours: Contour[]; left: number; right: number }> = []
  for (const { contour, box } of pieces) {
    const last = out[out.length - 1]
    if (last !== undefined && box.left < last.right) {
      last.contours.push(contour)
      last.right = Math.max(last.right, box.right)
    } else {
      out.push({ contours: [contour], left: box.left, right: box.right })
    }
  }
  return out.map((letter) => letter.contours)
}

/** A label is compared at this size, which makes the tolerance of the comparison a twentieth of an em */
const COMPARE_SIZE = 16
/** Labels tried for the first item of a list */
const FIRST_ITEMS = 999

/**
 * Finds the label as a whole, for letters that touch or look alike in this font: an "f" that reaches over
 * the full stop, or a round "a" that looks like an "o". After another item only the next number can follow. Otherwise one label has to fit.
 */
function findLabel(
  drawn: readonly Contour[],
  format: NumberFormat,
  shape: LetterShape,
  expected: number | null
): number | null {
  const own = boundsOf(drawn)
  const place = (contours: readonly Contour[], box: Bounds): Contour[] =>
    contours.map((contour) =>
      contour.map(([x, y]): Point => [
        (x - box.right) * COMPARE_SIZE,
        (y - box.bottom) * COMPARE_SIZE
      ])
    )
  const fits = (index: number): boolean => {
    const contours = shape(`${formatIndex(format, index)}.`)
    if (contours === null || contours.length === 0) return false
    const box = boundsOf(contours)
    if (Math.abs(box.right - box.left - (own.right - own.left)) > 0.1) return false
    return sameShape(place(drawn, own), place(contours, box))
  }
  if (expected !== null) return expected <= LARGEST && fits(expected) ? expected : null

  let found: number | null = null
  for (let index = 1; index <= FIRST_ITEMS; index += 1) {
    if (!fits(index)) continue
    if (found !== null) return null
    found = index
  }
  return found
}

/**
 * The number in front of a line whose text starts at x on baseline y, such as 12 for "12."
 * `expected` is the only number that can follow the item above, if there is one.
 */
export function readIndex(
  contours: readonly Contour[],
  line: { x: number; y: number; fontSize: number },
  format: NumberFormat,
  shape: LetterShape,
  expected: number | null = null
): number | null {
  const size = line.fontSize
  if (!(size > 0)) return null
  const drawn: Contour[] = []
  for (const contour of contours) {
    const box = boundsOf([contour])
    const middle = (box.top + box.bottom) / 2 - line.y
    if (box.right > line.x - 0.2 * size || middle < -0.85 * size || middle > 0.15 * size) continue
    drawn.push(contour.map(([x, y]): Point => [(x - line.x) / size, (y - line.y) / size]))
  }

  const whole = (): number | null => findLabel(drawn, format, shape, expected)
  const letters = lettersOf(drawn)
  const stop = letters.pop()
  if (stop === undefined || letters.length > LONGEST) return null
  // The arm of an "f" can reach over the full stop
  if (letters.length === 0) return whole()
  const dot = boundsOf(stop)
  // The full stop can touch the letter before it
  if (dot.right - dot.left > 0.3 || dot.bottom - dot.top > 0.3 || dot.top < -0.35) return whole()
  const ownStop = shape('.')
  if (ownStop === null || ownStop.length === 0) return null
  // Figma draws on whole pixels, a little off the baseline the SVG names. The full stop shows how much
  const offset = dot.bottom - boundsOf(ownStop).bottom

  let label = ''
  for (const letter of letters) {
    const level = letter.map((contour) => contour.map(([x, y]): Point => [x, y - offset]))
    const read = readLetter(level, ALPHABET[format], shape)
    if (read === null) return whole()
    label += read
  }
  return indexOf(format, label) ?? whole()
}
