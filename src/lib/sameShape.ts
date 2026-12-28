import { Contour } from './listNumbers'

/** Cells per point. A dot on a letter in 8 pt text is about a point wide */
const DENSITY = 4
/** How far a shape may be off: three quarters of a point, room for rounding the line to a whole point */
const REACH = 3
/** Cells that may be left over, for the corners of thin strokes */
const LEFTOVER = 4
const LEFTOVER_SHARE = 0.002
const MAX_CELLS = 24_000_000

type Grid = { cells: Uint8Array; width: number; height: number }

function fill(contours: readonly Contour[], left: number, top: number, grid: Grid): void {
  const { cells, width, height } = grid
  const rows = new Map<number, Array<{ x: number; turn: number }>>()
  for (const contour of contours) {
    for (let index = 0; index < contour.length; index += 1) {
      const [ax, ay] = contour[index]
      const [bx, by] = contour[(index + 1) % contour.length]
      if (ay === by) continue
      const turn = ay < by ? 1 : -1
      const [x0, y0, x1, y1] = ay < by ? [ax, ay, bx, by] : [bx, by, ax, ay]
      const from = Math.max(0, Math.ceil((y0 - top) * DENSITY - 0.5))
      const to = Math.min(height - 1, Math.ceil((y1 - top) * DENSITY - 0.5) - 1)
      for (let row = from; row <= to; row += 1) {
        const y = (row + 0.5) / DENSITY + top
        const x = x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)
        const crossings = rows.get(row)
        if (crossings === undefined) rows.set(row, [{ x, turn }])
        else crossings.push({ x, turn })
      }
    }
  }
  for (const [row, crossings] of rows) {
    crossings.sort((a, b) => a.x - b.x)
    let winding = 0
    for (let index = 0; index + 1 < crossings.length; index += 1) {
      winding += crossings[index].turn
      if (winding === 0) continue
      const from = Math.max(0, Math.ceil((crossings[index].x - left) * DENSITY - 0.5))
      const to = Math.min(width, Math.ceil((crossings[index + 1].x - left) * DENSITY - 0.5))
      if (to > from) cells.fill(1, row * width + from, row * width + to)
    }
  }
}

/** Every filled cell grown by REACH in all directions */
function grown({ cells, width, height }: Grid): Uint8Array {
  const across = new Uint8Array(cells.length)
  for (let row = 0; row < height; row += 1) {
    let last = Number.NEGATIVE_INFINITY
    const at = row * width
    for (let x = 0; x < width; x += 1) {
      if (cells[at + x] === 1) last = x
      if (x - last <= REACH) across[at + x] = 1
    }
    last = Number.POSITIVE_INFINITY
    for (let x = width - 1; x >= 0; x -= 1) {
      if (cells[at + x] === 1) last = x
      if (last - x <= REACH) across[at + x] = 1
    }
  }
  const out = new Uint8Array(cells.length)
  for (let row = 0; row < height; row += 1) {
    for (let step = -REACH; step <= REACH; step += 1) {
      const from = row + step
      if (from < 0 || from >= height) continue
      for (let x = 0; x < width; x += 1) {
        if (across[from * width + x] === 1) out[row * width + x] = 1
      }
    }
  }
  return out
}

/**
 * Whether two sets of outlines look the same on the page.
 *
 * They are filled and compared cell by cell, because the same letter can be built from other contours:
 * Figma uses variable fonts, whose strokes overlap, and the plugin fixed ones, whose strokes are merged.
 */
export function sameShape(figma: readonly Contour[], ours: readonly Contour[]): boolean {
  if (figma.length === 0 || ours.length === 0) return figma.length === ours.length
  let left = Number.POSITIVE_INFINITY
  let top = Number.POSITIVE_INFINITY
  let right = Number.NEGATIVE_INFINITY
  let bottom = Number.NEGATIVE_INFINITY
  for (const contour of [...figma, ...ours]) {
    for (const [x, y] of contour) {
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  const width = Math.ceil((right - left) * DENSITY) + 1
  const height = Math.ceil((bottom - top) * DENSITY) + 1
  if (!(width * height <= MAX_CELLS)) return false

  const grids = [figma, ours].map((contours): Grid => {
    const grid = { cells: new Uint8Array(width * height), width, height }
    fill(contours, left, top, grid)
    return grid
  })
  const covers = grids.map(grown)
  let ink = 0
  let alone = 0
  for (let at = 0; at < width * height; at += 1) {
    ink += grids[0].cells[at]
    if (grids[0].cells[at] === 1 && covers[1][at] === 0) alone += 1
    if (grids[1].cells[at] === 1 && covers[0][at] === 0) alone += 1
  }
  return ink > 0 && alone <= LEFTOVER + ink * LEFTOVER_SHARE
}
