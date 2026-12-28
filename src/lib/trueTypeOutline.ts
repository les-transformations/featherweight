export type Outline = {
  commands: ReadonlyArray<{ command: string; args: readonly number[] }>
}

type Point = { x: number; y: number; on: boolean }

const ON_CURVE = 1
const SHORT_X = 2
const SHORT_Y = 4
/** With a short step: it is positive. With a long one: there is no step */
const SAME_X = 16
const SAME_Y = 32

/** The contours of an outline of lines and quadratic curves. Null when it has other curves */
function contoursOf({ commands }: Outline): Point[][] | null {
  const contours: Point[][] = []
  for (const { command, args } of commands) {
    if (command === 'closePath') continue
    if (command === 'moveTo') contours.push([])
    const contour = contours[contours.length - 1]
    if (contour === undefined) return null
    if (command === 'moveTo' || command === 'lineTo') {
      contour.push({ x: args[0], y: args[1], on: true })
    } else if (command === 'quadraticCurveTo') {
      contour.push({ x: args[0], y: args[1], on: false }, { x: args[2], y: args[3], on: true })
    } else {
      return null
    }
  }
  for (const contour of contours) {
    // A contour closes by itself
    const [first, last] = [contour[0], contour[contour.length - 1]]
    if (contour.length > 1 && last.on && last.x === first.x && last.y === first.y) contour.pop()
  }
  return contours.filter((contour) => contour.length > 1)
}

/**
 * An outline in the form a TrueType font stores it, padded to whole groups of four bytes. The coordinates
 * have to be whole numbers. Empty for an outline without contours, null for one the format can't hold.
 */
export function trueTypeOutline(outline: Outline): Uint8Array | null {
  const contours = contoursOf(outline)
  if (contours === null) return null
  const points = contours.flat()
  if (points.length === 0) return new Uint8Array()

  const flags: number[] = []
  const xBytes: number[] = []
  const yBytes: number[] = []
  let [x, y] = [0, 0]
  for (const point of points) {
    const flag =
      (point.on ? ON_CURVE : 0) |
      step(point.x - x, xBytes, SHORT_X, SAME_X) |
      step(point.y - y, yBytes, SHORT_Y, SAME_Y)
    flags.push(flag)
    x = point.x
    y = point.y
  }

  let end = -1
  const ends = contours.map((contour) => (end += contour.length))
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const bytes = [
    contours.length,
    xs.reduce((a, b) => Math.min(a, b)),
    ys.reduce((a, b) => Math.min(a, b)),
    xs.reduce((a, b) => Math.max(a, b)),
    ys.reduce((a, b) => Math.max(a, b)),
    ...ends,
    0 // no hints
  ].flatMap(short)
  bytes.push(...flags, ...xBytes, ...yBytes)
  while (bytes.length % 4 !== 0) bytes.push(0)
  return new Uint8Array(bytes)
}

const short = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff]

/** Writes one step in the shortest form and returns the flags that say which form that is */
function step(value: number, bytes: number[], isShort: number, same: number): number {
  if (value === 0) return same
  if (Math.abs(value) > 255) {
    bytes.push(...short(value))
    return 0
  }
  bytes.push(Math.abs(value))
  return isShort | (value > 0 ? same : 0)
}
