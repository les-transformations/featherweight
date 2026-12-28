import { Contour } from './listNumbers'

const ROWS = 64

/**
 * How much ink each row of a piece of text has. Letters that sit a hair to the left or right don't change it,
 * another weight, width or drawing of the font does.
 */
function inkRows(contours: readonly Contour[], top: number, bottom: number): number[] {
  const step = (bottom - top) / ROWS
  const crossings: Array<Array<{ x: number; turn: number }>> = Array.from(
    { length: ROWS },
    () => []
  )

  for (const contour of contours) {
    contour.forEach(([x0, y0], index) => {
      const [x1, y1] = contour[(index + 1) % contour.length]
      if (y0 === y1) return
      const from = Math.max(0, Math.ceil((Math.min(y0, y1) - top) / step - 0.5))
      const to = Math.min(ROWS - 1, Math.ceil((Math.max(y0, y1) - top) / step - 0.5) - 1)
      for (let row = from; row <= to; row += 1) {
        const y = top + (row + 0.5) * step
        crossings[row].push({ x: x0 + ((x1 - x0) * (y - y0)) / (y1 - y0), turn: y1 > y0 ? 1 : -1 })
      }
    })
  }

  return crossings.map((row) => {
    row.sort((a, b) => a.x - b.x)
    let ink = 0
    let winding = 0
    row.forEach(({ x, turn }, index) => {
      if (winding !== 0) ink += x - row[index - 1].x
      winding += turn
    })
    return ink
  })
}

/** 0 when both have the same letters, 1 when they have nothing in common. Null when there is nothing to compare */
export function inkDifference(theirs: readonly Contour[], ours: readonly Contour[]): number | null {
  let top = Infinity
  let bottom = -Infinity
  for (const contours of [theirs, ours]) {
    for (const contour of contours) {
      for (const [, y] of contour) {
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
  }
  if (!(bottom > top)) return null

  const a = inkRows(theirs, top, bottom)
  const b = inkRows(ours, top, bottom)
  const total = a.reduce((sum, ink, row) => sum + ink + b[row], 0)
  if (!(total > 0)) return null
  return a.reduce((sum, ink, row) => sum + Math.abs(ink - b[row]), 0) / total
}
